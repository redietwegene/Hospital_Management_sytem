import { readFileSync } from "node:fs";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("billing: when patients pay", () => {
  let token: string;
  let cookie: string;
  let loc: Record<"reception" | "triage" | "opd" | "eye" | "cashier", string>;
  let svc: Record<"card" | "consult" | "eyeConsult", string>;
  let triageRuleId: string;

  const api = {
    get: (path: string, query: object = {}) => request(app).get(`/api/v1${path}`).query(query).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    delete: (path: string) => request(app).delete(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
  };

  const workAt = async (locationId: string) => {
    const res = await request(app).post("/api/v1/auth/location").set("Authorization", `Bearer ${token}`).set("Cookie", cookie).send({ locationId });
    expect(res.status).toBe(200);
    token = res.body.data.accessToken;
  };

  let phone = 100;
  const checkIn = async (destination: object, extra: object = {}) => {
    const patient = (await api.post("/patients", { givenName: "Pay", familyName: `P${phone}`, phone: `0922000${phone++}` })).body.data;
    const res = await api.post("/visits", { patientId: patient.id, destination, ...extra });
    expect(res.status).toBe(201);
    return { patient, visitId: res.body.data.visit.id as string, entry: res.body.data.entry };
  };

  beforeEach(async () => {
    await resetDatabase();
    token = await loginAsAdmin();
    const facilityId = (await prisma.facility.findFirstOrThrow()).id;
    const location = async (code: string, services: string[], extra: object = {}) =>
      (await api.post("/locations", { facilityId, code, name: code, isLoginLocation: true, services, ...extra })).body.data.id as string;
    loc = {
      reception: await location("RECEPTION", ["registration"]),
      triage: await location("TRIAGE", ["triage"]),
      opd: await location("OPD", ["consultation"]),
      eye: await location("EYE", ["consultation"]),
      cashier: await location("CASHIER", ["cashier"]),
    };
    const service = async (code: string, name: string, category: string, priceMinor: number) =>
      (await api.post("/billing/services", { facilityId, code, name, category, priceMinor })).body.data.id as string;
    svc = {
      card: await service("CARD", "Card fee", "registration", 5000),
      consult: await service("CONSULT", "Consultation", "consultation", 10000),
      eyeConsult: await service("EYE-CONSULT", "Eye specialist consultation", "consultation", 20000),
    };
    // Pay the card fee before triage, the consultation before the doctor; the Eye Clinic charges its own fee.
    triageRuleId = (await api.post("/billing/charge-rules", { facilityId, service: "triage", billableServiceId: svc.card })).body.data.id;
    await api.post("/billing/charge-rules", { facilityId, service: "consultation", billableServiceId: svc.consult });
    await api.post("/billing/charge-rules", { facilityId, service: "consultation", locationId: loc.eye, billableServiceId: svc.eyeConsult });

    const admin = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await api.patch(`/users/${admin.id}`, { allLocations: true });
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    token = login.body.data.accessToken;
    cookie = refreshCookie(login);
    await workAt(loc.reception);
  });
  afterAll(() => prisma.$disconnect());

  it("holds a stable patient until the card fee is paid, then releases them", async () => {
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    expect(entry.awaitingPayment).toBe(true);

    await workAt(loc.triage);
    const queue = (await api.get("/queue")).body.data;
    expect(queue[0]).toMatchObject({ id: entry.id, awaitingPayment: true });
    expect((await api.post(`/queue-entries/${entry.id}/call`)).body.error.code).toBe("PAYMENT_REQUIRED");

    await workAt(loc.cashier);
    const unpaid = (await api.get("/billing/unpaid")).body.data;
    expect(unpaid).toHaveLength(1);
    expect(unpaid[0]).toMatchObject({ totalMinor: 5000, holding: true, currency: "USD" });

    const receipt = await api.post("/billing/payments", {
      visitId,
      chargeIds: unpaid[0].charges.map((c: { id: string }) => c.id),
      method: "cash",
      tenderedMinor: 6000,
    });
    expect(receipt.status).toBe(201);
    expect(receipt.body.data).toMatchObject({ receiptNumber: "R0000001", amountMinor: 5000, changeMinor: 1000 });
    expect((await api.get("/billing/unpaid")).body.data).toEqual([]);

    await workAt(loc.triage);
    expect((await api.post(`/queue-entries/${entry.id}/call`)).status).toBe(200);
  });

  it("never holds emergencies — they are treated first and pay later", async () => {
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" }, { type: "emergency" });
    expect(entry.awaitingPayment).toBe(false);
    const bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    expect(bill.totals.unpaidMinor).toBe(5000);
  });

  it("does not hold insurance patients, and releases a held patient who switches to insurance", async () => {
    const insured = await checkIn({ locationId: loc.triage, service: "triage" }, { paymentMode: "insurance" });
    expect(insured.entry.awaitingPayment).toBe(false);

    const cash = await checkIn({ locationId: loc.triage, service: "triage" });
    await api.patch(`/visits/${cash.visitId}/payment-mode`, { paymentMode: "insurance" });
    await workAt(loc.triage);
    expect((await api.post(`/queue-entries/${cash.entry.id}/call`)).status).toBe(200);
  });

  // Triage itself is free here; the patient is sent on to the doctor, who charges a pay-first fee.
  const triageTo = async (category: string) => {
    await api.delete(`/billing/charge-rules/${triageRuleId}`);
    await workAt(loc.reception);
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    await workAt(loc.triage);
    await api.post(`/queue-entries/${entry.id}/start`);
    const res = await api.post(`/visits/${visitId}/triage`, { category, queueEntryId: entry.id, next: { locationId: loc.opd, service: "consultation" } });
    expect(res.status).toBeLessThan(300);
    return { visitId, next: res.body.data.queue.next as { id: string; awaitingPayment: boolean } };
  };

  it.each([
    ["emergency", false],
    ["urgent", false],
    ["standard", true],
    ["non_urgent", true],
  ])("after triage as %s, the doctor's step waits for payment: %s", async (category, held) => {
    const { visitId, next } = await triageTo(category);
    expect(next.awaitingPayment).toBe(held);
    await workAt(loc.opd);
    expect((await api.post(`/queue-entries/${next.id}/start`)).status).toBe(held ? 409 : 200);
    // The fee is owed either way.
    expect((await api.get(`/visits/${visitId}/bill`)).body.data.totals.unpaidMinor).toBe(10000);
  });

  it("releases a held patient re-triaged as urgent, keeps the fee payable, and audits it", async () => {
    const { visitId, next } = await triageTo("standard");
    const patientId = (await prisma.visit.findUniqueOrThrow({ where: { id: visitId } })).patientId;
    const open = async () =>
      (await api.get(`/patients/${patientId}/visits`)).body.data[0].queueEntries.find((e: { id: string }) => e.id === next.id);
    expect((await open()).awaitingPayment).toBe(true);
    await api.post(`/visits/${visitId}/triage`, { category: "urgent" });
    expect((await open()).awaitingPayment).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "visit.payment_hold.released", entityId: visitId } })).toBe(1);

    await workAt(loc.cashier);
    const [charge] = (await api.get(`/visits/${visitId}/bill`)).body.data.charges;
    expect((await api.post("/billing/payments", { visitId, chargeIds: [charge.id], method: "cash" })).status).toBe(201);
  });

  it("migration releases only emergency / urgent patients held under the old rule", async () => {
    const urgent = await triageTo("standard");
    const standard = await triageTo("standard");
    await prisma.visit.update({ where: { id: urgent.visitId }, data: { triageCategory: "urgent" } });
    const sql = readFileSync("src/database/migrations/20261130150000_release_urgent_payment_holds/migration.sql", "utf8");
    await prisma.$executeRawUnsafe(sql);
    await prisma.$executeRawUnsafe(sql); // running it again changes nothing
    const held = async (id: string) => (await prisma.queueEntry.findUniqueOrThrow({ where: { id } })).awaitingPayment;
    expect(await held(urgent.next.id)).toBe(false);
    expect(await held(standard.next.id)).toBe(true);
    expect(await prisma.charge.count({ where: { visitId: urgent.visitId, status: "unpaid", queueEntryId: null } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "visit.payment_hold.released" } })).toBe(1);
  });

  it("can be set up to pay after triage instead", async () => {
    await api.delete(`/billing/charge-rules/${triageRuleId}`);
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    expect(entry.awaitingPayment).toBe(false);

    await workAt(loc.triage);
    await api.post(`/queue-entries/${entry.id}/start`);
    const triage = await api.post(`/visits/${visitId}/triage`, {
      category: "standard",
      queueEntryId: entry.id,
      next: { locationId: loc.opd, service: "consultation" },
    });
    expect(triage.body.data.queue.next.awaitingPayment).toBe(true);
    expect((await api.get(`/visits/${visitId}/bill`)).body.data.charges.map((c: { description: string }) => c.description)).toEqual([
      "Consultation",
    ]);
  });

  it("releases patients already held when the hospital stops charging for a step", async () => {
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    expect(entry.awaitingPayment).toBe(true);

    const removed = await api.delete(`/billing/charge-rules/${triageRuleId}`);
    expect(removed.body.data.releasedPatients).toBe(1);

    const bill = (await api.get(`/visits/${visitId}/bill`)).body.data;
    expect(bill.charges[0].status).toBe("cancelled");
    expect(bill.totals.unpaidMinor).toBe(0);
    await workAt(loc.triage);
    expect((await api.post(`/queue-entries/${entry.id}/call`)).status).toBe(200);
  });

  it("uses a location's own fee instead of the general one", async () => {
    const { visitId } = await checkIn({ locationId: loc.eye, service: "consultation" });
    const charges = (await api.get(`/visits/${visitId}/bill`)).body.data.charges;
    expect(charges.map((c: { description: string; amountMinor: number }) => [c.description, c.amountMinor])).toEqual([
      ["Eye specialist consultation", 20000],
    ]);
  });

  it("waives a fee with a reason, releasing the patient", async () => {
    const { entry, visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    const [charge] = (await api.get(`/visits/${visitId}/bill`)).body.data.charges;
    const waived = await api.post(`/billing/charges/${charge.id}/waive`, { reason: "Social support case" });
    expect(waived.body.data.status).toBe("waived");
    await workAt(loc.triage);
    expect((await api.post(`/queue-entries/${entry.id}/call`)).status).toBe(200);
  });

  it("refuses to take payment twice for the same item", async () => {
    const { visitId } = await checkIn({ locationId: loc.triage, service: "triage" });
    const [charge] = (await api.get(`/visits/${visitId}/bill`)).body.data.charges;
    const pay = () => api.post("/billing/payments", { visitId, chargeIds: [charge.id], method: "mobile_money", reference: "TX123" });
    expect((await pay()).status).toBe(201);
    expect((await pay()).body.error.code).toBe("CHARGE_NOT_PAYABLE");
  });
});
