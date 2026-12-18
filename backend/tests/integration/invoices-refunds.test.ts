import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { invoicesRepository } from "../../src/modules/billing/invoices.repository.js";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe.runIf(hasTestDatabase)("invoices and refunds", () => {
  let adminToken: string;
  let facilityId: string;
  let locationId: string;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });
  const admin = () => as(adminToken);

  let userCount = 0;
  const signInWith = async (permissions: string[]) => {
    const n = ++userCount;
    const role = (await request(app).post("/api/v1/roles").set("Authorization", `Bearer ${adminToken}`).send({ name: `Billing ${n}`, permissions })).body.data;
    await admin().post("/users", { username: `bill${n}`, givenName: "Bill", familyName: `${n}`, temporaryPassword: "TempPass12345", roleIds: [role.id], locationIds: [locationId] });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `bill${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Billing2026x" });
    return as(changed.body.data.accessToken as string);
  };

  // A visit with three charges: consultation 100.00, CBC 150.00, X-ray 250.00 (in minor units).
  let phone = 100;
  const visitWithCharges = async (paymentMode: "cash" | "insurance" = "cash") => {
    const patient = (await admin().post("/patients", { givenName: "Bill", familyName: `Patient${phone}`, phone: `0944000${phone++}` })).body.data;
    const visit = await prisma.visit.create({ data: { patientId: patient.id, facilityId, paymentMode } });
    const charge = (description: string, amountMinor: number) =>
      prisma.charge.create({ data: { visitId: visit.id, patientId: patient.id, description, unitPriceMinor: amountMinor, amountMinor, currency: "USD" } });
    const charges = { consult: await charge("Consultation", 10000), cbc: await charge("CBC", 15000), xray: await charge("X-ray", 25000) };
    return { visit, patient, charges };
  };
  const pay = async (visitId: string, chargeIds: string[]) => {
    const res = await admin().post("/billing/payments", { visitId, chargeIds, method: "cash" });
    expect(res.status).toBe(201);
    return res.body.data as { id: string; receiptNumber: string };
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    locationId = (await admin().post("/locations", { facilityId, code: "CASHIER", name: "Cashier", isLoginLocation: true, services: ["cashier"] })).body.data.id;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await request(app).patch(`/api/v1/users/${adminUser.id}`).set("Authorization", `Bearer ${adminToken}`).send({ allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data.accessToken;
  });
  afterAll(() => prisma.$disconnect());

  describe("refunds", () => {
    it("gives back money for some items of a payment, with a numbered slip, keeping the payment as it was", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.consult.id, charges.cbc.id]);
      const res = await admin().post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "Test cancelled" });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ refundNumber: "RF000001", amountMinor: 15000, receiptNumber: payment.receiptNumber, reason: "Test cancelled" });
      expect(res.body.data.charges.map((c: { description: string }) => c.description)).toEqual(["CBC"]);

      expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).amountMinor).toBe(25000);
      const bill = (await admin().get(`/visits/${visit.id}/bill`)).body.data;
      expect(bill.totals).toMatchObject({ paidMinor: 10000, refundedMinor: 15000, unpaidMinor: 25000 });
      expect(bill.refunds).toHaveLength(1);
      expect(await prisma.auditLog.count({ where: { action: "billing.refund.made" } })).toBe(1);
    });

    it("refuses items already refunded, unpaid, or paid on another receipt", async () => {
      const { visit, charges } = await visitWithCharges();
      const first = await pay(visit.id, [charges.consult.id]);
      const second = await pay(visit.id, [charges.cbc.id]);
      const refund = (paymentId: string, ids: string[]) => admin().post(`/billing/payments/${paymentId}/refund`, { chargeIds: ids, method: "cash", reason: "Mistake" });
      expect((await refund(first.id, [charges.cbc.id])).status).toBe(400);
      expect((await refund(first.id, [charges.xray.id])).status).toBe(400);
      expect((await refund(first.id, [charges.consult.id])).status).toBe(201);
      expect((await refund(first.id, [charges.consult.id])).body.error.code).toBe("NOT_REFUNDABLE");
      expect((await refund(second.id, [charges.cbc.id])).body.data.refundNumber).toBe("RF000002");
    });

    it("never refunds the same item twice, even when two cashiers click at once", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.cbc.id]);
      const results = await Promise.all(
        [1, 2].map(() => admin().post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "Twice?" })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.refund.count()).toBe(1);
    });

    it("the final step only refunds items still paid, so a late duplicate changes nothing", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.cbc.id]);
      const first = (await admin().post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "First" })).body.data;
      // What a second request would do if it had read the item as paid just before the first one finished.
      const changed = await prisma.$transaction((tx) => invoicesRepository.markRefunded([charges.cbc.id], payment.id, first.id, tx));
      expect(changed).toBe(0);
    });

    it("needs the refund privilege", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.cbc.id]);
      const cashier = await signInWith(["billing.read", "billing.payments.collect"]);
      expect((await cashier.post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "x y z" })).status).toBe(403);
    });

    it("shows refunds and net cash in the cashier report", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.consult.id, charges.cbc.id]);
      await admin().post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "Cancelled" });
      const today = new Date().toISOString().slice(0, 10);
      const report = (await admin().get(`/reports/cashier?from=${today}&to=${today}`)).body.data;
      expect(report.totals).toEqual([{ currency: "USD", receipts: 1, totalMinor: 25000, refundsMinor: 15000, netMinor: 10000 }]);
    });
  });

  describe("invoices", () => {
    it("bills every charged item of the visit, paid or not, leaving out waived ones", async () => {
      const { visit, charges } = await visitWithCharges();
      await pay(visit.id, [charges.consult.id]);
      await admin().post(`/billing/charges/${charges.xray.id}/waive`, { reason: "Poor patient" });
      const res = await admin().post(`/visits/${visit.id}/invoices`);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ invoiceNumber: "INV000001", payer: "cash", status: "issued", totalMinor: 25000, paidMinor: 10000, now: { paidMinor: 10000, balanceMinor: 15000 } });
      expect(res.body.data.items.map((i: { description: string }) => i.description)).toEqual(["Consultation", "CBC"]);
      expect(res.body.data.items[0].receiptNumber).toMatch(/^R\d+/);
      expect((await admin().post(`/visits/${visit.id}/invoices`)).body.error.code).toBe("NOTHING_TO_INVOICE");
    });

    it("shows later payments as paid, while keeping the totals it was issued with", async () => {
      const { visit, charges } = await visitWithCharges();
      const invoice = (await admin().post(`/visits/${visit.id}/invoices`)).body.data;
      await pay(visit.id, [charges.cbc.id]);
      const now = (await admin().get(`/billing/invoices/${invoice.id}`)).body.data;
      expect(now).toMatchObject({ paidMinor: 0, totalMinor: 50000, now: { paidMinor: 15000, balanceMinor: 35000 } });
    });

    it("voids an invoice with a reason so its items can be invoiced again", async () => {
      const { visit } = await visitWithCharges();
      const invoice = (await admin().post(`/visits/${visit.id}/invoices`)).body.data;
      const cashier = await signInWith(["billing.read", "billing.payments.collect"]);
      expect((await cashier.post(`/billing/invoices/${invoice.id}/void`, { reason: "Wrong payer" })).status).toBe(403);
      const voided = await admin().post(`/billing/invoices/${invoice.id}/void`, { reason: "Wrong payer" });
      expect(voided.body.data).toMatchObject({ status: "void", voidReason: "Wrong payer" });
      expect((await admin().post(`/billing/invoices/${invoice.id}/void`, { reason: "Again" })).body.error.code).toBe("INVOICE_ALREADY_VOID");
      expect((await admin().post(`/visits/${visit.id}/invoices`)).body.data).toMatchObject({ invoiceNumber: "INV000002", totalMinor: 50000 });
    });

    it("won't refund an item on an issued invoice until the invoice is voided", async () => {
      const { visit, charges } = await visitWithCharges();
      const payment = await pay(visit.id, [charges.cbc.id]);
      const invoice = (await admin().post(`/visits/${visit.id}/invoices`)).body.data;
      const refund = () => admin().post(`/billing/payments/${payment.id}/refund`, { chargeIds: [charges.cbc.id], method: "cash", reason: "Cancelled" });
      expect((await refund()).body.error.code).toBe("ITEM_INVOICED");
      await admin().post(`/billing/invoices/${invoice.id}/void`, { reason: "Refund needed" });
      expect((await refund()).status).toBe(201);
    });

    it("lists what insurers still owe, and only to billing staff", async () => {
      const insured = await visitWithCharges("insurance");
      const cash = await visitWithCharges();
      await admin().post(`/visits/${insured.visit.id}/invoices`);
      await pay(cash.visit.id, Object.values(cash.charges).map((c) => c.id));
      await admin().post(`/visits/${cash.visit.id}/invoices`);
      const owed = (await admin().get("/billing/invoices?outstanding=true")).body.data;
      expect(owed).toHaveLength(1);
      expect(owed[0]).toMatchObject({ payer: "insurance", balanceMinor: 50000 });
      expect((await admin().get("/billing/invoices?payer=cash")).body.data).toHaveLength(1);

      const nurse = await signInWith(["triage.record"]);
      expect((await nurse.get("/billing/invoices")).status).toBe(403);
      expect((await nurse.post(`/visits/${cash.visit.id}/invoices`)).status).toBe(403);
    });
  });
});
