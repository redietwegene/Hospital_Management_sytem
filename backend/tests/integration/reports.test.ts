import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

// Reports: exact figures on data built to catch the edge cases (time zone, returning patients,
// cancelled visits, removed diagnoses, other facilities), and who may see what.
describe.runIf(hasTestDatabase)("reports", () => {
  let adminToken: string;
  let facilityId: string;
  let otherFacilityId: string;
  let locationId: string;
  let adminId: string;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });
  const admin = () => as(adminToken);

  let userCount = 0;
  const signInWith = async (permissions: string[]) => {
    const n = ++userCount;
    const role = (await admin().post("/roles", { name: `Reports ${n}`, permissions })).body.data;
    await admin().post("/users", { username: `rep${n}`, givenName: "Rep", familyName: `${n}`, temporaryPassword: "TempPass12345", roleIds: [role.id], locationIds: [locationId] });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `rep${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Reports2026x" });
    return as(changed.body.data.accessToken as string);
  };

  let mrn = 0;
  const patient = async (sex: "female" | "male" | "unknown", birthDate: string | null) =>
    prisma.patient.create({
      data: { mrn: `R${++mrn}`, givenName: "P", familyName: `${mrn}`, sex, birthDate: birthDate ? new Date(birthDate) : null, phone: `09${mrn}`, phoneDigits: `09${mrn}` },
    });
  const visit = (patientId: string, startedAt: string, extra: object = {}) =>
    prisma.visit.create({ data: { patientId, facilityId, startedAt: new Date(startedAt), ...extra } });
  let receipt = 0;
  const pay = (v: { id: string; patientId: string }, amountMinor: number, method: "cash" | "mobile_money", receivedAt: string, receivedBy = adminId) =>
    prisma.payment.create({
      data: { receiptNumber: `RC${++receipt}`, visitId: v.id, patientId: v.patientId, amountMinor, currency: "ETB", method, receivedAt: new Date(receivedAt), receivedBy },
    });

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    // Addis Ababa is UTC+3: 21:00 UTC is already the next day there.
    await prisma.facility.update({ where: { id: facilityId }, data: { timeZone: "Africa/Addis_Ababa", currency: "ETB" } });
    otherFacilityId = (await prisma.facility.create({ data: { code: "OTHER", name: "Other Hospital" } })).id;
    locationId = (await admin().post("/locations", { facilityId, code: "OFFICE", name: "Office", isLoginLocation: true, services: ["registration"] })).body.data.id;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    adminId = adminUser.id;
    await admin().patch(`/users/${adminId}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data.accessToken;

    const girl = await patient("female", "2023-06-01"); // 3 years old
    const man = await patient("male", "1980-01-01");
    const unknown = await patient("unknown", null);
    // 1 March (local): the girl's first visit, triaged urgent, malaria.
    const v1 = await visit(girl.id, "2026-03-01T08:00:00Z", { triageCategory: "urgent" });
    // 1 March 23:30 local = 20:30 UTC: still 1 March. The man, emergency visit.
    const v2 = await visit(man.id, "2026-03-01T20:30:00Z", { type: "emergency", triageCategory: "emergency" });
    // 2 March 00:30 local = 1 March 21:30 UTC: counts on 2 March. The girl again: a returning patient.
    const v3 = await visit(girl.id, "2026-03-01T21:30:00Z", { triageCategory: "standard" });
    // Cancelled, other facility, and out of range: none of these count.
    await visit(unknown.id, "2026-03-01T09:00:00Z", { status: "cancelled" });
    await prisma.visit.create({ data: { patientId: unknown.id, facilityId: otherFacilityId, startedAt: new Date("2026-03-01T10:00:00Z") } });
    const v4 = await visit(unknown.id, "2026-03-05T10:00:00Z");

    const dx = (v: { id: string; patientId: string }, code: string | null, title: string, extra: object = {}) =>
      prisma.diagnosis.create({ data: { visitId: v.id, patientId: v.patientId, code, title, ...extra } });
    await prisma.diagnosisCode.upsert({ where: { code: "B54" }, create: { code: "B54", title: "Unspecified malaria" }, update: {} });
    await dx(v1, "B54", "Unspecified malaria", { certainty: "confirmed" });
    await dx(v2, "B54", "Unspecified malaria");
    await dx(v3, null, "Suspected typhoid");
    await dx(v3, null, "suspected TYPHOID ", {}).catch(() => undefined);
    await dx(v2, null, "Removed by mistake", { removedAt: new Date() });
    await dx(v4, "B54", "Unspecified malaria"); // 5 March: outside a 1–2 March report

    await pay(v1, 5000, "cash", "2026-03-01T08:30:00Z");
    await pay(v2, 10000, "mobile_money", "2026-03-01T20:45:00Z");
    await pay(v3, 2500, "cash", "2026-03-01T22:00:00Z"); // 2 March local
  });
  afterAll(() => prisma.$disconnect());

  const march = "?from=2026-03-01&to=2026-03-02";

  it("counts attendance per local day, new and returning, by type and triage", async () => {
    const res = await admin().get(`/reports/attendance${march}`);
    expect(res.status).toBe(200);
    const [d1, d2] = res.body.data.days;
    expect(d1).toMatchObject({ day: "2026-03-01", total: 2, outpatient: 1, emergency: 1, newPatients: 2, returningPatients: 0, triage: { emergency: 1, urgent: 1 } });
    expect(d2).toMatchObject({ day: "2026-03-02", total: 1, newPatients: 0, returningPatients: 1, triage: { standard: 1 } });
    expect(res.body.data.totals).toMatchObject({ total: 3, emergency: 1, newPatients: 2, triage: { emergency: 1, urgent: 1, standard: 1, notTriaged: 0 } });
  });

  it("lists diagnoses with sex and age groups, skipping removed ones and other days", async () => {
    const { rows, totalCases } = (await admin().get(`/reports/diagnoses${march}`)).body.data;
    const malaria = rows.find((r: { code: string }) => r.code === "B54");
    expect(malaria).toMatchObject({ total: 2, confirmed: 1, female: 1, male: 1, under5: 1, age15plus: 1, ageUnknown: 0 });
    expect(rows[0].code).toBe("B54"); // most frequent first
    // Free-text diagnoses that differ only in case and spaces count together.
    const typhoid = rows.filter((r: { code: string | null; title: string }) => !r.code && /typhoid/i.test(r.title));
    expect(typhoid).toHaveLength(1);
    expect(rows.some((r: { title: string }) => r.title === "Removed by mistake")).toBe(false);
    expect(totalCases).toBe(rows.reduce((s: number, r: { total: number }) => s + r.total, 0));
  });

  it("totals money per local day, method and cashier, in the facility's currency", async () => {
    const data = (await admin().get(`/reports/cashier${march}`)).body.data;
    expect(data.days).toEqual([
      { day: "2026-03-01", currency: "ETB", receipts: 2, totalMinor: 15000, byMethod: { cash: 5000, mobile_money: 10000 }, refundsMinor: 0, netMinor: 15000 },
      { day: "2026-03-02", currency: "ETB", receipts: 1, totalMinor: 2500, byMethod: { cash: 2500 }, refundsMinor: 0, netMinor: 2500 },
    ]);
    expect(data.totals).toEqual([{ currency: "ETB", receipts: 3, totalMinor: 17500, refundsMinor: 0, netMinor: 17500 }]);
    expect(data.cashiers).toEqual([{ userId: adminId, name: expect.any(String), currency: "ETB", receipts: 3, totalMinor: 17500 }]);
  });

  it("checks each report's privilege, and keeps money for billing staff", async () => {
    const director = await signInWith(["reports.operational", "reports.clinical"]);
    expect((await director.get(`/reports/attendance${march}`)).status).toBe(200);
    expect((await director.get(`/reports/diagnoses${march}`)).status).toBe(200);
    expect((await director.get(`/reports/cashier${march}`)).status).toBe(403);
    const financialOnly = await signInWith(["reports.financial"]);
    expect((await financialOnly.get(`/reports/cashier${march}`)).status).toBe(403);
    const accountant = await signInWith(["reports.financial", "billing.read"]);
    expect((await accountant.get(`/reports/cashier${march}`)).status).toBe(200);
    const nurse = await signInWith(["triage.record"]);
    expect((await nurse.get(`/reports/attendance${march}`)).status).toBe(403);
  });

  it("rejects bad ranges", async () => {
    expect((await admin().get("/reports/attendance?from=2026-03-05&to=2026-03-01")).status).toBe(400);
    expect((await admin().get("/reports/attendance?from=2025-01-01&to=2026-03-01")).status).toBe(400);
    expect((await admin().get("/reports/attendance?from=1/3/2026&to=2026-03-01")).status).toBe(400);
  });
});
