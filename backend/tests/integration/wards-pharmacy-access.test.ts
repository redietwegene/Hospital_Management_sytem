import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

// Inpatient, pharmacy, surgery, HR, ambulance and dashboard: privileges, money and data safety.
describe.runIf(hasTestDatabase)("ward, pharmacy and support modules", () => {
  let adminToken: string;
  let facilityId: string;
  let locationId: string;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });

  // A staff member with only the given privileges, signed in at the test location.
  let userCount = 0;
  const signInWith = async (permissions: string[]) => {
    const n = ++userCount;
    const admin = as(adminToken);
    const role = (await admin.post("/roles", { name: `Limited ${n}`, permissions })).body.data;
    await admin.post("/users", {
      username: `limited${n}`,
      givenName: "Limited",
      familyName: `User${n}`,
      temporaryPassword: "TempPass12345",
      roleIds: [role.id],
      locationIds: [locationId],
    });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `limited${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Limited2026x" });
    expect(changed.body.data.location.id).toBe(locationId);
    return changed.body.data.accessToken as string;
  };

  let phone = 100;
  const newVisit = async () => {
    const created = await as(adminToken).post("/patients", { givenName: "Test", familyName: `Patient${phone}`, phone: `0911000${phone++}` });
    expect(created.status).toBe(201);
    const patient = created.body.data as { id: string };
    const visit = await prisma.visit.create({ data: { patientId: patient.id, facilityId } });
    return { patient, visit };
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    locationId = (
      await as(adminToken).post("/locations", { facilityId, code: "WARD", name: "Ward", isLoginLocation: true, services: ["consultation"] })
    ).body.data.id;
    // The administrator works everywhere; with one login location they are signed in there.
    const admin = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await as(adminToken).patch(`/users/${admin.id}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data
      .accessToken;
  });
  afterAll(() => prisma.$disconnect());

  describe("privileges", () => {
    it("refuses every module to a user without its privileges", async () => {
      const clerk = as(await signInWith(["patients.read"]));
      const refused = await Promise.all([
        clerk.get("/hr/payroll"),
        clerk.get("/hr/shifts"),
        clerk.post("/pharmacy/dispenses", {}),
        clerk.post("/pharmacy/inventory", {}),
        clerk.get("/ambulance/vehicles"),
        clerk.get("/surgery/records"),
        clerk.get("/appointments?startDate=2026-01-01&endDate=2026-01-02"),
        clerk.get("/inpatient/wards"),
      ]);
      for (const res of refused) expect(res.status).toBe(403);
    });

    it("shows revenue on the dashboard only to billing staff", async () => {
      const nurse = await signInWith(["inpatient.read"]);
      const nurseStats = (await as(nurse).get("/dashboard/stats")).body.data;
      expect(nurseStats.revenueToday).toBeNull();
      expect(nurseStats.totalBeds).toBe(0);
      expect(nurseStats.activeVisits).toBeNull();

      const cashier = await signInWith(["billing.read"]);
      const cashierStats = (await as(cashier).get("/dashboard/stats")).body.data;
      expect(cashierStats.revenueToday).toEqual({ amountMinor: 0, currency: "USD" });
      expect(cashierStats.totalBeds).toBeNull();
    });

    it("hides the stock's unit cost from pharmacy staff without a billing privilege", async () => {
      const med = await prisma.medication.create({ data: { code: "PCM", name: "Paracetamol", form: "Tablet", strength: "500mg" } });
      await as(adminToken).post("/pharmacy/inventory", {
        medicationId: med.id,
        batchNumber: "B1",
        expiryDate: "2099-01-01",
        quantity: 10,
        unitCostMinor: 250,
      });
      const pharmacist = await signInWith(["pharmacy.dispense"]);
      const [item] = (await as(pharmacist).get("/pharmacy/inventory")).body.data;
      expect(item.quantity).toBe(10);
      expect(item.unitCostMinor).toBeNull();
    });
  });

  it("never sends password hashes with staff names", async () => {
    const admin = as(adminToken);
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await admin.post("/hr/shifts", {
      userId: adminUser.id,
      shiftType: "day",
      startTime: "2026-03-10T06:00:00Z",
      endTime: "2026-03-10T14:00:00Z",
    });
    await admin.post("/hr/payroll", { userId: adminUser.id, periodStart: "2026-03-01", periodEnd: "2026-03-31", baseSalaryMinor: 100000 });
    const ambulance = (await admin.post("/ambulance/vehicles", { vehicleNumber: "AMB-1" })).body.data;
    await admin.post("/ambulance/dispatches", { ambulanceId: ambulance.id, driverId: adminUser.id, pickupLocation: "Main road" });

    const responses = await Promise.all([admin.get("/hr/shifts"), admin.get("/hr/payroll"), admin.get("/ambulance/dispatches")]);
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$argon2/);
    }
  });

  describe("pharmacy dispensing", () => {
    let medicationId: string;

    beforeEach(async () => {
      medicationId = (await prisma.medication.create({ data: { code: "AMX", name: "Amoxicillin", form: "Capsule", strength: "500mg" } })).id;
      const admin = as(adminToken);
      // An expired batch, one expiring soon and one expiring later.
      for (const [batchNumber, expiryDate, quantity] of [
        ["OLD", "2020-01-01", 50],
        ["SOON", "2098-01-01", 5],
        ["LATER", "2099-01-01", 20],
      ] as const) {
        expect((await admin.post("/pharmacy/inventory", { medicationId, batchNumber, expiryDate, quantity })).status).toBe(201);
      }
    });

    const stock = async () =>
      Object.fromEntries(
        (await prisma.medicationInventory.findMany({ where: { medicationId } })).map((i) => [i.batchNumber, i.quantity]),
      );

    it("takes the batch that expires first and never an expired one", async () => {
      const { patient } = await newVisit();
      const res = await as(adminToken).post("/pharmacy/dispenses", { patientId: patient.id, medicationId, quantity: 8 });
      expect(res.status).toBe(201);
      expect(await stock()).toEqual({ OLD: 50, SOON: 0, LATER: 17 });
    });

    it("refuses more than the unexpired stock and leaves the stock untouched", async () => {
      const { patient } = await newVisit();
      const res = await as(adminToken).post("/pharmacy/dispenses", { patientId: patient.id, medicationId, quantity: 26 });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
      expect(await stock()).toEqual({ OLD: 50, SOON: 5, LATER: 20 });
    });

    it("never hands out the same units twice when two pharmacists dispense at once", async () => {
      const { patient } = await newVisit();
      const admin = as(adminToken);
      const results = await Promise.all(
        Array.from({ length: 3 }, () => admin.post("/pharmacy/dispenses", { patientId: patient.id, medicationId, quantity: 10 })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 201, 400]);
      const left = await stock();
      expect(left.SOON + left.LATER).toBe(5);
    });

    it("lists prescriptions waiting until they are fully supplied", async () => {
      const admin = as(adminToken);
      const { patient, visit } = await newVisit();
      const order = (
        await admin.post("/pharmacy/orders", { visitId: visit.id, medicationId, dosage: "500mg", route: "PO", frequency: "TID", durationDays: 5 })
      ).body.data;

      const waiting = (await admin.get("/pharmacy/orders/pending")).body.data;
      expect(waiting).toHaveLength(1);
      expect(waiting[0]).toMatchObject({
        id: order.id,
        dispensedQuantity: 0,
        patient: { id: patient.id },
        prescriber: { givenName: expect.any(String) },
      });
      expect(JSON.stringify(waiting)).not.toMatch(/passwordHash/);

      // A partial supply keeps it in the list…
      await admin.post("/pharmacy/dispenses", { patientId: patient.id, medicationId, orderId: order.id, quantity: 6, completeOrder: false });
      expect((await admin.get("/pharmacy/orders/pending")).body.data[0].dispensedQuantity).toBe(6);

      // …the rest closes it.
      await admin.post("/pharmacy/dispenses", { patientId: patient.id, medicationId, orderId: order.id, quantity: 9 });
      expect((await admin.get("/pharmacy/orders/pending")).body.data).toHaveLength(0);

      const clerk = as(await signInWith(["patients.read"]));
      expect((await clerk.get("/pharmacy/orders/pending")).status).toBe(403);
    });

    it("topping up a batch already on the shelf adds to it", async () => {
      await as(adminToken).post("/pharmacy/inventory", { medicationId, batchNumber: "LATER", expiryDate: "2099-01-01", quantity: 5 });
      expect((await stock()).LATER).toBe(25);
    });
  });

  describe("beds", () => {
    let bedId: string;

    beforeEach(async () => {
      const ward = await prisma.ward.create({ data: { facilityId, name: "Medical ward" } });
      bedId = (await prisma.bed.create({ data: { wardId: ward.id, code: "B1" } })).id;
    });

    it("puts one patient per bed and needs cleaning before the next", async () => {
      const admin = as(adminToken);
      const first = await newVisit();
      const admitted = await admin.post("/inpatient/admit", { visitId: first.visit.id, bedId });
      expect(admitted.status).toBe(201);

      const second = await newVisit();
      const refused = await admin.post("/inpatient/admit", { visitId: second.visit.id, bedId });
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe("BED_NOT_AVAILABLE");

      // An occupied bed can't be freed by hand.
      expect((await admin.patch(`/inpatient/beds/${bedId}/status`, { status: "available" })).body.error.code).toBe("BED_OCCUPIED");

      expect((await admin.post(`/inpatient/admissions/${admitted.body.data.id}/discharge`, {})).status).toBe(200);
      expect((await prisma.bed.findUniqueOrThrow({ where: { id: bedId } })).status).toBe("cleaning");
      expect((await admin.post("/inpatient/admit", { visitId: second.visit.id, bedId })).body.error.code).toBe("BED_NOT_AVAILABLE");

      expect((await admin.patch(`/inpatient/beds/${bedId}/status`, { status: "available" })).status).toBe(200);
      expect((await admin.post("/inpatient/admit", { visitId: second.visit.id, bedId })).status).toBe(201);
    });

    it("doesn't let anyone mark a bed occupied by hand", async () => {
      const res = await as(adminToken).patch(`/inpatient/beds/${bedId}/status`, { status: "occupied" });
      expect(res.status).toBe(400);
    });
  });

  it("follows the order of an ambulance trip", async () => {
    const admin = as(adminToken);
    const ambulance = (await admin.post("/ambulance/vehicles", { vehicleNumber: "AMB-2" })).body.data;
    const trip = (await admin.post("/ambulance/dispatches", { ambulanceId: ambulance.id, pickupLocation: "Market" })).body.data;

    const again = await admin.post("/ambulance/dispatches", { ambulanceId: ambulance.id, pickupLocation: "School" });
    expect(again.body.error.code).toBe("AMBULANCE_UNAVAILABLE");

    expect((await admin.patch(`/ambulance/dispatches/${trip.id}/status`, { status: "completed" })).body.error.code).toBe(
      "INVALID_STATUS_CHANGE",
    );
    expect((await admin.patch(`/ambulance/dispatches/${trip.id}/status`, { status: "arrived" })).status).toBe(200);
    expect((await admin.patch(`/ambulance/dispatches/${trip.id}/status`, { status: "completed" })).status).toBe(200);
    expect((await prisma.ambulance.findUniqueOrThrow({ where: { id: ambulance.id } })).status).toBe("available");
  });
});
