import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe.runIf(hasTestDatabase)("inventory: suppliers, purchase orders, stock ledger", () => {
  let adminToken: string;
  let facilityId: string;
  let locationId: string;
  let amx: string; // Amoxicillin
  let pcm: string; // Paracetamol
  let supplierId: string;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });
  const admin = () => as(adminToken);

  let userCount = 0;
  const signInWith = async (permissions: string[]) => {
    const n = ++userCount;
    const role = (await admin().post("/roles", { name: `Store ${n}`, permissions })).body.data;
    await admin().post("/users", { username: `store${n}`, givenName: "Store", familyName: `${n}`, temporaryPassword: "TempPass12345", roleIds: [role.id], locationIds: [locationId] });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `store${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Stores2026xx" });
    return as(changed.body.data.accessToken as string);
  };

  const nextYear = `${new Date().getUTCFullYear() + 1}-06-30`;
  const shelf = async (medicationId: string) =>
    (await prisma.medicationInventory.findMany({ where: { medicationId, facilityId } })).reduce((s, b) => s + b.quantity, 0);

  // Draft → ordered, with Amoxicillin ×10 and Paracetamol ×20.
  const orderedPo = async () => {
    const po = (await admin().post("/inventory/purchase-orders", { supplierId, lines: [{ medicationId: amx, quantityOrdered: 10, unitCostMinor: 300 }, { medicationId: pcm, quantityOrdered: 20 }] })).body.data;
    expect((await admin().post(`/inventory/purchase-orders/${po.id}/order`)).status).toBe(200);
    const line = (m: string) => po.lines.find((l: { medicationId: string }) => l.medicationId === m).id as string;
    return { id: po.id as string, amxLine: line(amx), pcmLine: line(pcm) };
  };
  const receive = (id: string, lines: object[], who = admin()) => who.post(`/inventory/purchase-orders/${id}/receive`, { lines });

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    locationId = (await admin().post("/locations", { facilityId, code: "STORE", name: "Main store", isLoginLocation: true, services: ["pharmacy"] })).body.data.id;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await admin().patch(`/users/${adminUser.id}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data.accessToken;
    amx = (await admin().post("/pharmacy/medications", { code: "AMX", name: "Amoxicillin", form: "Capsule", strength: "500mg", reorderLevel: 50 })).body.data.id;
    pcm = (await admin().post("/pharmacy/medications", { code: "PCM", name: "Paracetamol", form: "Tablet", strength: "500mg" })).body.data.id;
    supplierId = (await admin().post("/inventory/suppliers", { name: "Pharma Wholesale", phone: "0115" })).body.data.id;
  });
  afterAll(() => prisma.$disconnect());

  it("keeps supplier names unique and needs the privilege to change them", async () => {
    expect((await admin().post("/inventory/suppliers", { name: "pharma wholesale" })).body.error.code).toBe("SUPPLIER_EXISTS");
    const keeper = await signInWith(["inventory.read"]);
    expect((await keeper.get("/inventory/suppliers")).body.data).toHaveLength(1);
    expect((await keeper.post("/inventory/suppliers", { name: "Other" })).status).toBe(403);
  });

  it("orders, receives in two deliveries onto the shelf, and records each in the ledger", async () => {
    const po = await orderedPo();
    const first = await receive(po.id, [{ lineId: po.amxLine, quantity: 6, batchNumber: "A1", expiryDate: nextYear }]);
    expect(first.body.data.status).toBe("partially_received");
    expect(await shelf(amx)).toBe(6);

    const second = await receive(po.id, [
      { lineId: po.amxLine, quantity: 4, batchNumber: "A1", expiryDate: nextYear },
      { lineId: po.pcmLine, quantity: 20, batchNumber: "P1", expiryDate: nextYear },
    ]);
    expect(second.body.data.status).toBe("received");
    expect(await shelf(amx)).toBe(10);
    expect(await shelf(pcm)).toBe(20);

    const ledger = (await admin().get(`/inventory/movements?medicationId=${amx}`)).body.data;
    expect(ledger.map((m: { quantity: number; balanceAfter: number; type: string }) => [m.type, m.quantity, m.balanceAfter])).toEqual([
      ["received", 4, 10],
      ["received", 6, 6],
    ]);
    expect(ledger[0].purchaseOrder.poNumber).toBe("PO000001");
  });

  it("refuses more than ordered, expired batches, a batch with another expiry, and drafts", async () => {
    const draft = (await admin().post("/inventory/purchase-orders", { supplierId, lines: [{ medicationId: amx, quantityOrdered: 5 }] })).body.data;
    expect((await receive(draft.id, [{ lineId: draft.lines[0].id, quantity: 1, batchNumber: "X", expiryDate: nextYear }])).body.error.code).toBe("INVALID_STATUS_CHANGE");

    const po = await orderedPo();
    expect((await receive(po.id, [{ lineId: po.amxLine, quantity: 11, batchNumber: "A1", expiryDate: nextYear }])).body.error.code).toBe("TOO_MANY");
    expect(
      (await receive(po.id, [
        { lineId: po.amxLine, quantity: 6, batchNumber: "A1", expiryDate: nextYear },
        { lineId: po.amxLine, quantity: 6, batchNumber: "A2", expiryDate: nextYear },
      ])).body.error.code,
    ).toBe("TOO_MANY");
    expect((await receive(po.id, [{ lineId: po.amxLine, quantity: 1, batchNumber: "OLD", expiryDate: "2020-01-01" }])).body.error.code).toBe("EXPIRED_BATCH");
    await receive(po.id, [{ lineId: po.amxLine, quantity: 2, batchNumber: "A1", expiryDate: nextYear }]);
    expect((await receive(po.id, [{ lineId: po.amxLine, quantity: 2, batchNumber: "A1", expiryDate: `${new Date().getUTCFullYear() + 2}-01-01` }])).body.error.code).toBe("BATCH_EXPIRY_MISMATCH");
    // Nothing from the refused deliveries reached the shelf.
    expect(await shelf(amx)).toBe(2);
  });

  it("never receives the same remaining units twice when two deliveries are booked at once", async () => {
    const po = await orderedPo();
    const results = await Promise.all(
      ["B1", "B2"].map((batchNumber) => receive(po.id, [{ lineId: po.amxLine, quantity: 6, batchNumber, expiryDate: nextYear }])),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await shelf(amx)).toBe(6);
  });

  it("follows the order of a purchase order: drafts only are edited; cancel before receiving, close after", async () => {
    const po = await orderedPo();
    expect((await admin().patch(`/inventory/purchase-orders/${po.id}`, { notes: "x" })).body.error.code).toBe("NOT_DRAFT");
    expect((await admin().post(`/inventory/purchase-orders/${po.id}/close`, { reason: "Short delivery" })).body.error.code).toBe("INVALID_STATUS_CHANGE");
    await receive(po.id, [{ lineId: po.amxLine, quantity: 3, batchNumber: "A1", expiryDate: nextYear }]);
    expect((await admin().post(`/inventory/purchase-orders/${po.id}/cancel`, { reason: "Too late" })).body.error.code).toBe("INVALID_STATUS_CHANGE");
    const closed = await admin().post(`/inventory/purchase-orders/${po.id}/close`, { reason: "Supplier out of stock" });
    expect(closed.body.data).toMatchObject({ status: "closed", closeReason: "Supplier out of stock" });
    expect((await receive(po.id, [{ lineId: po.amxLine, quantity: 1, batchNumber: "A1", expiryDate: nextYear }])).status).toBe(409);

    const draft = (await admin().post("/inventory/purchase-orders", { supplierId, lines: [{ medicationId: pcm, quantityOrdered: 5 }] })).body.data;
    const edited = await admin().patch(`/inventory/purchase-orders/${draft.id}`, { lines: [{ medicationId: pcm, quantityOrdered: 8 }, { medicationId: amx, quantityOrdered: 2 }] });
    expect(edited.body.data.lines).toHaveLength(2);
    expect((await admin().post(`/inventory/purchase-orders/${draft.id}/cancel`, { reason: "Not needed" })).body.data.status).toBe("cancelled");
  });

  it("keeps purchase prices for billing staff: store keepers can't see or enter them, and don't wipe them", async () => {
    const keeper = await signInWith(["inventory.read", "inventory.purchase_orders.manage", "inventory.receive"]);
    expect((await keeper.post("/inventory/purchase-orders", { supplierId, lines: [{ medicationId: amx, quantityOrdered: 5, unitCostMinor: 100 }] })).body.error.code).toBe("COST_NOT_ALLOWED");
    const draft = (await admin().post("/inventory/purchase-orders", { supplierId, lines: [{ medicationId: amx, quantityOrdered: 5, unitCostMinor: 250 }] })).body.data;
    expect(draft.totalCostMinor).toBe(1250);
    const seen = (await keeper.get(`/inventory/purchase-orders/${draft.id}`)).body.data;
    expect(seen.lines[0].unitCostMinor).toBeNull();
    expect(seen.totalCostMinor).toBeNull();
    await keeper.patch(`/inventory/purchase-orders/${draft.id}`, { lines: [{ medicationId: amx, quantityOrdered: 7 }] });
    expect((await prisma.purchaseOrderLine.findFirstOrThrow({ where: { purchaseOrderId: draft.id } })).unitCostMinor).toBe(250);
  });

  it("adjusts a batch to what is on the shelf, with a reason, and ledgers it", async () => {
    const po = await orderedPo();
    await receive(po.id, [{ lineId: po.pcmLine, quantity: 20, batchNumber: "P1", expiryDate: nextYear }]);
    const batch = await prisma.medicationInventory.findFirstOrThrow({ where: { medicationId: pcm } });
    const res = await admin().post(`/inventory/stock/${batch.id}/adjust`, { newQuantity: 18, reason: "damaged", note: "2 strips wet" });
    expect(res.body.data).toMatchObject({ type: "adjusted", quantity: -2, balanceAfter: 18, reason: "damaged" });
    expect((await admin().post(`/inventory/stock/${batch.id}/adjust`, { newQuantity: 18, reason: "count_correction" })).body.error.code).toBe("NO_CHANGE");
    const keeper = await signInWith(["inventory.read"]);
    expect((await keeper.post(`/inventory/stock/${batch.id}/adjust`, { newQuantity: 1, reason: "lost" })).status).toBe(403);
    expect(await shelf(pcm)).toBe(18);
  });

  it("ledgers manual receipts and dispensing, and shows low, out-of-stock and on-order", async () => {
    await admin().post("/pharmacy/inventory", { medicationId: amx, batchNumber: "M1", expiryDate: nextYear, quantity: 30 });
    const patient = (await admin().post("/patients", { givenName: "Stock", familyName: "Patient", phone: "0911999888" })).body.data;
    await admin().post("/pharmacy/dispenses", { patientId: patient.id, medicationId: amx, quantity: 5 });
    const ledger = (await admin().get(`/inventory/movements?medicationId=${amx}`)).body.data;
    expect(ledger.map((m: { type: string; quantity: number; balanceAfter: number }) => [m.type, m.quantity, m.balanceAfter])).toEqual([
      ["dispensed", -5, 25],
      ["received", 30, 30],
    ]);

    await orderedPo();
    const stock = (await admin().get("/inventory/stock")).body.data;
    const byCode = (code: string) => stock.find((s: { code: string }) => s.code === code);
    expect(byCode("AMX")).toMatchObject({ usable: 25, level: "low", reorderLevel: 50, onOrder: 10 });
    expect(byCode("PCM")).toMatchObject({ usable: 0, level: "out", onOrder: 20 });
    expect(stock[0].code).toBe("PCM"); // out of stock first
  });
});
