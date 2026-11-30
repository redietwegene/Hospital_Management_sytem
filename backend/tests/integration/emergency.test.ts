import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe.runIf(hasTestDatabase)("emergency: whoever receives the patient registers and triages", () => {
  let adminToken: string;
  let doctorToken: string;
  let loc: Record<"er" | "opd", string>;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });

  // An ER doctor who may quick-register and triage, but has no normal registration privileges.
  const createErDoctor = async (permissions: string[]) => {
    const admin = as(adminToken);
    const role = (await admin.post("/roles", { name: `ER ${permissions.length}`, permissions })).body.data;
    await admin.post("/users", {
      username: `er.doc${permissions.length}`,
      givenName: "Er",
      familyName: "Doctor",
      temporaryPassword: "TempPass12345",
      roleIds: [role.id],
      locationIds: [loc.er],
      profession: "doctor",
    });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `er.doc${permissions.length}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "ErDoctor2026" });
    expect(changed.body.data.location.id).toBe(loc.er); // only location → signed in there
    return changed.body.data.accessToken as string;
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    const admin = as(adminToken);
    const facilityId = (await prisma.facility.findFirstOrThrow()).id;
    const create = async (code: string, services: string[]) =>
      (await admin.post("/locations", { facilityId, code, name: code, isLoginLocation: true, services })).body.data.id as string;
    loc = { er: await create("EMERGENCY", ["emergency"]), opd: await create("OPD", ["consultation"]) };

    // Even with a pay-before rule, emergencies must not be held.
    const card = (await admin.post("/billing/services", { facilityId, code: "CARD", name: "Card fee", category: "registration", priceMinor: 5000 })).body.data;
    await admin.post("/billing/charge-rules", { facilityId, service: "emergency", billableServiceId: card.id, payBefore: true });

    doctorToken = await createErDoctor([
      "emergency.register",
      "triage.record",
      "triage.read",
      "encounters.read",
      "encounters.manage",
      "patients.read",
    ]);
  });
  afterAll(() => prisma.$disconnect());

  it("admits an unknown patient straight into the doctor's care, triages, keeps them, then sends them on", async () => {
    const doctor = as(doctorToken);
    const admitted = await doctor.post("/visits/emergency", { newPatient: { sex: "male", estimatedAgeYears: 40 } });
    expect(admitted.status).toBe(201);
    expect(admitted.body.data.patient).toMatchObject({ givenName: "Unknown", familyName: "Male", isUnknown: true, ageYears: 40 });
    expect(admitted.body.data.entry).toMatchObject({ status: "in_progress", priority: "emergency", awaitingPayment: false });
    const { visit, entry } = admitted.body.data;

    // The fee is recorded to pay later, but nothing is held.
    const bill = await prisma.charge.findMany({ where: { visitId: visit.id } });
    expect(bill).toEqual([expect.objectContaining({ status: "unpaid", queueEntryId: null })]);

    // Triage while keeping the patient (no queueEntryId → the step stays open).
    const triage = await doctor.post(`/visits/${visit.id}/triage`, {
      category: "emergency",
      chiefComplaint: "Road traffic accident",
      vitals: { pulse: 130, systolic: 85, diastolic: 50, spo2: 91 },
    });
    expect(triage.status).toBe(201);
    expect((await doctor.get("/queue")).body.data[0]).toMatchObject({ id: entry.id, status: "in_progress" });

    // Stable: send on to OPD.
    const done = await doctor.post(`/queue-entries/${entry.id}/complete`, { next: { locationId: loc.opd, service: "consultation" } });
    expect(done.status).toBe(200);
    expect(done.body.data.next).toMatchObject({ locationId: loc.opd, priority: "emergency" });
  });

  it("lets reception complete the temporary record later", async () => {
    const admitted = await as(doctorToken).post("/visits/emergency", { newPatient: { sex: "female" } });
    const patientId = admitted.body.data.patient.id;
    const updated = await as(adminToken).patch(`/patients/${patientId}`, { givenName: "Almaz", familyName: "Bekele", phone: "0911 555 666" });
    expect(updated.body.data).toMatchObject({ givenName: "Almaz", isUnknown: false, phone: "0911 555 666" });
  });

  it("admits an already registered patient", async () => {
    const known = (await as(adminToken).post("/patients", { givenName: "Known", familyName: "Person", phone: "0911000777" })).body.data;
    const admitted = await as(doctorToken).post("/visits/emergency", { patientId: known.id });
    expect(admitted.body.data.patient).toMatchObject({ id: known.id, isUnknown: false });
    expect(admitted.body.data.visit.type).toBe("emergency");
  });

  it("requires the quick-register privilege", async () => {
    const withoutIt = await createErDoctor(["triage.record", "patients.read"]);
    const res = await as(withoutIt).post("/visits/emergency", { newPatient: { sex: "male" } });
    expect(res.status).toBe(403);
  });
});
