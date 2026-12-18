import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("consultation: diagnoses, lab and imaging orders", () => {
  let token: string;
  let cookie: string;
  let adminId: string;
  let loc: Record<"reception" | "opd" | "lab" | "radiology" | "cashier", string>;
  let test: Record<"cbc" | "bf" | "cxr", string>;

  const auth = (r: request.Test) => r.set("Authorization", `Bearer ${token}`);
  const api = {
    get: (path: string, query: object = {}) => auth(request(app).get(`/api/v1${path}`).query(query)),
    post: (path: string, body: object = {}) => auth(request(app).post(`/api/v1${path}`)).send(body),
    put: (path: string, body: object = {}) => auth(request(app).put(`/api/v1${path}`)).send(body),
    patch: (path: string, body: object) => auth(request(app).patch(`/api/v1${path}`)).send(body),
    delete: (path: string) => auth(request(app).delete(`/api/v1${path}`)),
  };

  const workAt = async (locationId: string) => {
    const res = await request(app).post("/api/v1/auth/location").set("Authorization", `Bearer ${token}`).set("Cookie", cookie).send({ locationId });
    expect(res.status).toBe(200);
    token = res.body.data.accessToken;
  };

  let phone = 100;
  // Checks a patient in straight to the OPD and starts the consultation there.
  const inConsultation = async (extra: object = {}) => {
    await workAt(loc.reception);
    const patient = (await api.post("/patients", { givenName: "Lab", familyName: `P${phone}`, phone: `0933000${phone++}` })).body.data;
    const checkIn = await api.post("/visits", { patientId: patient.id, destination: { locationId: loc.opd, service: "consultation" }, ...extra });
    expect(checkIn.status).toBe(201);
    await workAt(loc.opd);
    const entryId = checkIn.body.data.entry.id as string;
    expect((await api.post(`/queue-entries/${entryId}/start`)).status).toBe(200);
    return { patient, visitId: checkIn.body.data.visit.id as string, entryId };
  };

  const pay = async (visitId: string) => {
    await workAt(loc.cashier);
    const bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    const chargeIds = bill.charges.filter((c: { status: string }) => c.status === "unpaid").map((c: { id: string }) => c.id);
    expect((await api.post("/billing/payments", { visitId, chargeIds, method: "cash" })).status).toBe(201);
  };

  beforeEach(async () => {
    await resetDatabase();
    token = await loginAsAdmin();
    const facilityId = (await prisma.facility.findFirstOrThrow()).id;
    const location = async (code: string, services: string[]) =>
      (await api.post("/locations", { facilityId, code, name: code, isLoginLocation: true, services })).body.data.id as string;
    loc = {
      reception: await location("RECEPTION", ["registration"]),
      opd: await location("OPD", ["consultation"]),
      lab: await location("LAB", ["sample_collection", "laboratory"]),
      radiology: await location("RADIOLOGY", ["radiology"]),
      cashier: await location("CASHIER", ["cashier"]),
    };
    const admin = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    adminId = admin.id;
    await api.patch(`/users/${admin.id}`, { allLocations: true });
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    token = login.body.data.accessToken;
    cookie = refreshCookie(login);

    const create = async (body: object) => {
      const res = await api.post("/orderable-tests", body);
      expect(res.status).toBe(201);
      return res.body.data.id as string;
    };
    test = {
      cbc: await create({
        code: "cbc",
        name: "CBC",
        category: "laboratory",
        specimen: "Blood",
        priceMinor: 15000,
        parameters: [
          { code: "WBC", name: "White cells", unit: "×10³/µL", low: 4, high: 11 },
          { code: "HGB", name: "Haemoglobin", unit: "g/dL", low: 12, high: 17 },
        ],
      }),
      bf: await create({
        code: "BF",
        name: "Blood film",
        category: "laboratory",
        priceMinor: 5000,
        parameters: [{ code: "MAL", name: "Malaria", kind: "choice", options: ["Negative", "P. falciparum"], abnormal: ["P. falciparum"] }],
      }),
      cxr: await create({ code: "CXR", name: "Chest X-ray", category: "imaging", modality: "X-ray", priceMinor: 25000 }),
    };
  });
  afterAll(() => prisma.$disconnect());

  it("records the doctor's note and diagnoses from the ICD-10 list or free text", async () => {
    const { visitId } = await inConsultation();

    const note = await api.put(`/visits/${visitId}/notes/mine`, { subjective: "Fever and headache for 3 days", objective: "T 38.9" });
    expect(note.status).toBe(200);
    await api.put(`/visits/${visitId}/notes/mine`, { subjective: "Fever, headache and chills for 3 days", objective: "T 38.9", plan: "BF, CBC" });

    const codes = (await api.get("/diagnosis-codes", { q: "malaria" })).body.data;
    expect(codes.map((c: { code: string }) => c.code)).toContain("B54");
    expect((await api.get("/diagnosis-codes", { q: "B50" })).body.data[0].code).toBe("B50.9");

    const first = await api.post(`/visits/${visitId}/diagnoses`, { code: "B54" });
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ code: "B54", title: "Unspecified malaria", isPrimary: true, certainty: "provisional" });
    const second = await api.post(`/visits/${visitId}/diagnoses`, { title: "Suspected typhoid", isPrimary: true });
    expect(second.body.data).toMatchObject({ code: null, isPrimary: true });
    expect((await api.post(`/visits/${visitId}/diagnoses`, { code: "B54" })).body.error.code).toBe("DIAGNOSIS_EXISTS");
    await api.patch(`/diagnoses/${first.body.data.id}`, { certainty: "confirmed", isPrimary: true });
    await api.delete(`/diagnoses/${second.body.data.id}`);

    const chart = (await api.get(`/visits/${visitId}/chart`)).body.data;
    expect(chart.notes).toHaveLength(1);
    expect(chart.notes[0]).toMatchObject({ subjective: "Fever, headache and chills for 3 days", plan: "BF, CBC" });
    expect(chart.diagnoses).toHaveLength(1);
    expect(chart.diagnoses[0]).toMatchObject({ code: "B54", certainty: "confirmed", isPrimary: true });
  });

  it("sends the patient to lab and radiology, holds them until paid, and returns them with the results", async () => {
    const { visitId, entryId } = await inConsultation();
    const order = await api.post(`/visits/${visitId}/orders`, {
      testIds: [test.cbc, test.bf, test.cxr],
      clinicalNote: "Fever, ?malaria ?pneumonia",
      completeEntryId: entryId,
    });
    expect(order.status).toBe(201);
    expect(order.body.data.items).toHaveLength(3);
    expect(order.body.data.sentTo.sort()).toEqual(["LAB", "RADIOLOGY"]);

    // Each test is on the bill at its own price.
    const bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    expect(bill.charges.map((c: { description: string; amountMinor: number }) => [c.description, c.amountMinor])).toEqual(
      expect.arrayContaining([["CBC", 15000], ["Blood film", 5000], ["Chest X-ray", 25000]]),
    );

    // The patient waits in the lab queue until they pay.
    await workAt(loc.lab);
    const labQueue = (await api.get("/queue")).body.data;
    expect(labQueue).toHaveLength(1);
    expect(labQueue[0]).toMatchObject({ service: "sample_collection", awaitingPayment: true, note: "CBC, Blood film" });
    const worklist = (await api.get("/diagnostics/worklist", { category: "laboratory" })).body.data;
    expect(worklist).toHaveLength(2);
    expect(worklist[0].awaitingPayment).toBe(true);
    const cbc = worklist.find((i: { test: { code: string } }) => i.test.code === "CBC").id;
    const bf = worklist.find((i: { test: { code: string } }) => i.test.code === "BF").id;
    expect((await api.post(`/order-items/${cbc}/collect`)).body.error.code).toBe("PAYMENT_REQUIRED");

    await pay(visitId);

    await workAt(loc.lab);
    expect((await api.post(`/order-items/${cbc}/collect`)).body.data.status).toBe("collected");
    const bad = await api.put(`/order-items/${cbc}/results`, { results: { WBC: "abc" } });
    expect(bad.body.error.code).toBe("INVALID_RESULT");
    const cbcResult = await api.put(`/order-items/${cbc}/results`, { results: { WBC: "15.2", HGB: "10.1" } });
    expect(cbcResult.body.data).toMatchObject({ status: "resulted", flags: { WBC: "high", HGB: "low" } });
    const bfResult = await api.put(`/order-items/${bf}/results`, { results: { MAL: "P. falciparum" }, verify: true });
    expect(bfResult.body.data).toMatchObject({ status: "verified", flags: { MAL: "abnormal" } });
    // Nothing left to collect: the patient's lab step is done.
    expect((await api.get("/queue")).body.data).toEqual([]);

    // Unverified results are not shown to the doctor yet.
    let chart = (await api.get(`/visits/${visitId}/chart`)).body.data;
    const items = chart.orders[0].items;
    expect(items.find((i: { test: { code: string } }) => i.test.code === "CBC")).toMatchObject({ status: "resulted", results: null });
    expect(items.find((i: { test: { code: string } }) => i.test.code === "BF")).toMatchObject({ results: { MAL: "P. falciparum" } });
    expect((await api.post(`/order-items/${cbc}/verify`)).body.data.status).toBe("verified");

    // Radiology report; once verified, the whole order is back with the doctor.
    await workAt(loc.radiology);
    const [cxr] = (await api.get("/diagnostics/worklist", { category: "imaging" })).body.data;
    await api.post(`/order-items/${cxr.id}/collect`);
    const report = await api.put(`/order-items/${cxr.id}/results`, {
      findings: "Right lower zone consolidation",
      impression: "Right lower lobe pneumonia",
      verify: true,
    });
    expect(report.body.data.status).toBe("verified");

    await workAt(loc.opd);
    const opdQueue = (await api.get("/queue")).body.data;
    expect(opdQueue).toHaveLength(1);
    expect(opdQueue[0]).toMatchObject({ note: "Results ready", awaitingPayment: false, assignedTo: { id: adminId } });
    // Coming back with results is not a new consultation: no new fees.
    expect((await api.get(`/visits/${visitId}/bill`)).body.data.charges).toHaveLength(3);

    chart = (await api.get(`/visits/${visitId}/chart`)).body.data;
    expect(chart.orders[0].returnedAt).not.toBeNull();
    expect(chart.orders[0].items.every((i: { status: string }) => i.status === "verified")).toBe(true);
  });

  it("never holds emergency or insurance patients, and can be set to pay after tests", async () => {
    const insured = await inConsultation({ paymentMode: "insurance" });
    await api.post(`/visits/${insured.visitId}/orders`, { testIds: [test.cbc] });
    await workAt(loc.lab);
    expect((await api.get("/queue")).body.data[0].awaitingPayment).toBe(false);

    await api.put("/billing/order-payment", { laboratory: false, imaging: true });
    const cash = await inConsultation();
    await api.post(`/visits/${cash.visitId}/orders`, { testIds: [test.cbc, test.cxr], priority: "urgent" });
    await workAt(loc.lab);
    const lab = (await api.get("/queue")).body.data.find((e: { visitId: string }) => e.visitId === cash.visitId);
    expect(lab).toMatchObject({ awaitingPayment: false, priority: "urgent" });
    await workAt(loc.radiology);
    expect((await api.get("/queue")).body.data[0].awaitingPayment).toBe(true);
  });

  it.each(["emergency", "urgent"])("does not hold tests of a patient triaged %s", async (category) => {
    const { visitId } = await inConsultation();
    await api.post(`/visits/${visitId}/triage`, { category });
    await api.post(`/visits/${visitId}/orders`, { testIds: [test.cbc, test.cxr] });
    for (const [place, kind] of [[loc.lab, "laboratory"], [loc.radiology, "imaging"]] as const) {
      await workAt(place);
      expect((await api.get("/queue")).body.data[0].awaitingPayment).toBe(false);
      expect((await api.get("/diagnostics/worklist", { category: kind })).body.data[0].awaitingPayment).toBe(false);
    }
    expect(await prisma.charge.count({ where: { visitId, status: "unpaid" } })).toBe(2);
  });

  it.each(["urgent", "insurance"])("lets tests already held for payment go ahead when the patient becomes %s", async (change) => {
    const { visitId } = await inConsultation();
    await api.post(`/visits/${visitId}/orders`, { testIds: [test.cbc] });
    await workAt(loc.lab);
    const item = async () => (await api.get("/diagnostics/worklist", { category: "laboratory" })).body.data[0];
    expect((await item()).awaitingPayment).toBe(true);
    if (change === "urgent") await api.post(`/visits/${visitId}/triage`, { category: "urgent" });
    else await api.patch(`/visits/${visitId}/payment-mode`, { paymentMode: "insurance" });
    expect((await item()).awaitingPayment).toBe(false);
  });

  it("cancelling unpaid tests removes their fees and frees the patient", async () => {
    const { visitId } = await inConsultation();
    const order = (await api.post(`/visits/${visitId}/orders`, { testIds: [test.cbc, test.bf] })).body.data;
    const [cbc, bf] = order.items.map((i: { id: string }) => i.id);

    await api.post(`/order-items/${cbc}/cancel`, { reason: "Ordered by mistake" });
    let bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    expect(bill.totals.unpaidMinor).toBe(5000);

    await api.post(`/order-items/${bf}/cancel`, { reason: "Patient declined" });
    bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    expect(bill.totals.unpaidMinor).toBe(0);
    await workAt(loc.lab);
    expect((await api.get("/queue")).body.data).toEqual([]);
  });

  it("shows amounts only to staff with a billing privilege", async () => {
    const { visitId } = await inConsultation();
    await api.post(`/visits/${visitId}/orders`, { testIds: [test.cbc] });

    // A doctor who can also manage the lab test list, but has no billing privilege.
    const role = await api.post("/roles", {
      name: "Doctor (no billing)",
      permissions: ["patients.read", "encounters.manage", "clinical.read", "clinical.orders.create", "lab.catalog.manage"],
    });
    expect(role.status).toBe(201);
    await api.post("/users", {
      username: "dr.nomoney",
      givenName: "No",
      familyName: "Money",
      temporaryPassword: "TempPass12345",
      profession: "doctor",
      roleIds: [role.body.data.id],
      locationIds: [loc.opd],
    });
    const first = await request(app).post("/api/v1/auth/login").send({ username: "dr.nomoney", password: "TempPass12345" });
    await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${first.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "NoMoney2026!x" });
    const login = await request(app).post("/api/v1/auth/login").send({ username: "dr.nomoney", password: "NoMoney2026!x" });
    const selected = await request(app)
      .post("/api/v1/auth/location")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .set("Cookie", refreshCookie(login))
      .send({ locationId: loc.opd });
    const doctor = (r: request.Test) => r.set("Authorization", `Bearer ${selected.body.data.accessToken}`);

    const chart = (await doctor(request(app).get(`/api/v1/visits/${visitId}/chart`))).body.data;
    expect(chart.orders[0].items[0].charge).toEqual({ status: "unpaid" });
    const catalog = (await doctor(request(app).get("/api/v1/orderable-tests"))).body.data;
    expect(catalog.tests.every((t: { billableService: unknown }) => t.billableService === null)).toBe(true);
    expect((await doctor(request(app).get(`/api/v1/visits/${visitId}/bill`))).status).toBe(403);

    // They can add a test, but only billing staff set its price.
    const priced = await doctor(request(app).post("/api/v1/orderable-tests")).send({ code: "ESR", name: "ESR", category: "laboratory", priceMinor: 4000 });
    expect(priced.body.error.code).toBe("PRICE_NOT_ALLOWED");
    const unpriced = await doctor(request(app).post("/api/v1/orderable-tests")).send({ code: "ESR", name: "ESR", category: "laboratory" });
    expect(unpriced.status).toBe(201);

    // Billing staff (the admin here) still see everything.
    expect((await api.get(`/visits/${visitId}/chart`)).body.data.orders[0].items[0].charge).toMatchObject({ amountMinor: 15000 });
    const esr = (await api.get("/orderable-tests")).body.data.tests.find((t: { code: string }) => t.code === "ESR");
    expect(esr.billableService.priceMinor).toBe(0);
  });

  it("keeps the test catalog and its prices together", async () => {
    const listed = (await api.get("/orderable-tests")).body.data;
    expect(listed.tests).toHaveLength(3);
    expect(listed.payBefore).toEqual({ laboratory: true, imaging: true });
    expect(listed.performLocations.laboratory.map((l: { name: string }) => l.name)).toEqual(["LAB"]);
    expect((await api.post("/orderable-tests", { code: "CBC", name: "x", category: "laboratory", priceMinor: 1 })).body.error.code).toBe(
      "TEST_CODE_TAKEN",
    );

    const updated = await api.patch(`/orderable-tests/${test.cbc}`, { priceMinor: 20000 });
    expect(updated.body.data.billableService.priceMinor).toBe(20000);
    const services = (await api.get("/billing/services")).body.data.services;
    expect(services.find((s: { code: string }) => s.code === "LAB-CBC").priceMinor).toBe(20000);
  });
});
