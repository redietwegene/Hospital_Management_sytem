import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

// Formulary, ward & bed setup, and checking in an appointment.
describe.runIf(hasTestDatabase)("setup screens and appointment check-in", () => {
  let adminToken: string;
  let facilityId: string;
  let loc: Record<"reception" | "opd", string>;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });
  const admin = () => as(adminToken);

  let userCount = 0;
  const signInWith = async (permissions: string[]) => {
    const n = ++userCount;
    const role = (await admin().post("/roles", { name: `Limited ${n}`, permissions })).body.data;
    await admin().post("/users", {
      username: `limited${n}`,
      givenName: "Limited",
      familyName: `User${n}`,
      temporaryPassword: "TempPass12345",
      roleIds: [role.id],
      locationIds: [loc.reception],
    });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `limited${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Limited2026x" });
    return as(changed.body.data.accessToken as string);
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    const location = async (code: string, services: string[], isLoginLocation: boolean) =>
      (await admin().post("/locations", { facilityId, code, name: code, isLoginLocation, services })).body.data.id as string;
    loc = { reception: await location("RECEPTION", ["registration"], true), opd: await location("OPD", ["consultation"], false) };
    // One login location, so the administrator is signed in at Reception.
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await admin().patch(`/users/${adminUser.id}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data
      .accessToken;
  });
  afterAll(() => prisma.$disconnect());

  describe("formulary", () => {
    it("adds a medicine with an upper-cased unique code, edits it, and hides it from prescribing when inactive", async () => {
      const created = await admin().post("/pharmacy/medications", { code: "pcm-500", name: "Paracetamol", form: "Tablet", strength: "500mg" });
      expect(created.status).toBe(201);
      expect(created.body.data.code).toBe("PCM-500");

      const dup = await admin().post("/pharmacy/medications", { code: "PCM-500", name: "Other", form: "Syrup", strength: "1" });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe("MEDICATION_CODE_TAKEN");

      const id = created.body.data.id;
      expect((await admin().patch(`/pharmacy/medications/${id}`, { strength: "1g", isActive: false })).body.data).toMatchObject({ strength: "1g", isActive: false });
      expect((await admin().get("/pharmacy/medications")).body.data).toHaveLength(0);
      expect((await admin().get("/pharmacy/medications?includeInactive=true")).body.data).toHaveLength(1);
      expect(await prisma.auditLog.count({ where: { entityType: "medication", entityId: id } })).toBe(2);
    });

    it("needs the formulary privilege to change medicines, but anyone signed in can list them", async () => {
      const doctor = await signInWith(["clinical.prescriptions.create"]);
      expect((await doctor.post("/pharmacy/medications", { code: "X", name: "X", form: "Tablet", strength: "1" })).status).toBe(403);
      expect((await doctor.get("/pharmacy/medications")).status).toBe(200);
    });
  });

  describe("wards and beds", () => {
    it("creates a ward, adds beds in bulk, and refuses duplicate names and codes", async () => {
      const ward = await admin().post("/inpatient/wards", { name: "Surgical", description: "Adults" });
      expect(ward.status).toBe(201);
      expect((await admin().post("/inpatient/wards", { name: "surgical" })).body.error.code).toBe("WARD_NAME_TAKEN");

      const id = ward.body.data.id;
      expect((await admin().post(`/inpatient/wards/${id}/beds`, { codes: ["S1", "S2", "S3"] })).body.data).toEqual({ added: 3 });
      const again = await admin().post(`/inpatient/wards/${id}/beds`, { codes: ["S4", "s2"] });
      expect(again.body.error.code).toBe("BED_CODE_TAKEN");
      expect(again.body.error.message).toContain("S2");
      expect((await admin().post(`/inpatient/wards/${id}/beds`, { codes: ["S5", "s5"] })).status).toBe(400);

      const [setup] = (await admin().get("/inpatient/setup/wards")).body.data;
      expect(setup.beds.map((b: { code: string }) => b.code)).toEqual(["S1", "S2", "S3"]);
      // New beds are ready for patients on the bed board.
      const board = (await admin().get("/inpatient/wards")).body.data[0];
      expect(board.beds.every((b: { status: string }) => b.status === "available")).toBe(true);
    });

    it("won't deactivate a bed or ward with a patient in it, but will once they leave", async () => {
      const ward = (await admin().post("/inpatient/wards", { name: "Medical" })).body.data;
      await admin().post(`/inpatient/wards/${ward.id}/beds`, { codes: ["M1"] });
      const bed = await prisma.bed.findFirstOrThrow({ where: { wardId: ward.id } });
      const patient = (await admin().post("/patients", { givenName: "In", familyName: "Patient", phone: "0911555666" })).body.data;
      const visit = await prisma.visit.create({ data: { patientId: patient.id, facilityId } });
      const admission = (await admin().post("/inpatient/admit", { visitId: visit.id, bedId: bed.id })).body.data;

      expect((await admin().patch(`/inpatient/beds/${bed.id}`, { isActive: false })).body.error.code).toBe("BED_OCCUPIED");
      expect((await admin().patch(`/inpatient/wards/${ward.id}`, { isActive: false })).body.error.code).toBe("WARD_IN_USE");

      await admin().post(`/inpatient/admissions/${admission.id}/discharge`, {});
      expect((await admin().patch(`/inpatient/beds/${bed.id}`, { code: "M-01", isActive: false })).body.data).toMatchObject({ code: "M-01", isActive: false });
      expect((await admin().patch(`/inpatient/wards/${ward.id}`, { isActive: false })).status).toBe(200);
      // Inactive wards leave the bed board but stay on the setup screen.
      expect((await admin().get("/inpatient/wards")).body.data).toHaveLength(0);
      expect((await admin().get("/inpatient/setup/wards")).body.data).toHaveLength(1);
    });

    it("needs the bed-setup privilege", async () => {
      const nurse = await signInWith(["inpatient.read", "inpatient.transfer"]);
      expect((await nurse.post("/inpatient/wards", { name: "Mine" })).status).toBe(403);
      expect((await nurse.get("/inpatient/setup/wards")).status).toBe(403);
    });
  });

  describe("appointment check-in", () => {
    const book = async (extra: object = {}) =>
      (
        await admin().post("/appointments", {
          patientName: "Booked By Phone",
          patientPhone: "0911777888",
          startTime: new Date(Date.now() + 3600_000).toISOString(),
          endTime: new Date(Date.now() + 5400_000).toISOString(),
          ...extra,
        })
      ).body.data as { id: string };
    const register = async () => (await admin().post("/patients", { givenName: "Booked", familyName: "Patient", phone: "0911777888" })).body.data as { id: string };
    const toOpd = { get destination() { return { locationId: loc.opd, service: "consultation" }; } };

    it("links a name-only booking to the registered patient, opens the visit and queues them, in one step", async () => {
      const appt = await book();
      const patient = await register();
      const res = await admin().post(`/appointments/${appt.id}/check-in`, { patientId: patient.id, destination: toOpd.destination });
      expect(res.status).toBe(201);
      expect(res.body.data.appointment).toMatchObject({ status: "checked_in", patientId: patient.id, visitId: res.body.data.visit.id });
      expect(res.body.data.entry).toMatchObject({ locationId: loc.opd, service: "consultation", status: "waiting" });
      expect(await prisma.visit.count({ where: { patientId: patient.id, status: "active" } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: "appointment.checked_in", entityId: appt.id } })).toBe(1);
    });

    it("checks in only once, even when two clerks click at the same moment", async () => {
      const appt = await book();
      const patient = await register();
      const results = await Promise.all([1, 2].map(() => admin().post(`/appointments/${appt.id}/check-in`, { patientId: patient.id, destination: toOpd.destination })));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.visit.count({ where: { patientId: patient.id } })).toBe(1);
      expect(await prisma.queueEntry.count({ where: { patientId: patient.id } })).toBe(1);
    });

    it("changes nothing when the check-in fails (e.g. the patient already has an open visit)", async () => {
      const appt = await book();
      const patient = await register();
      await prisma.visit.create({ data: { patientId: patient.id, facilityId } });
      const res = await admin().post(`/appointments/${appt.id}/check-in`, { patientId: patient.id, destination: toOpd.destination });
      expect(res.body.error.code).toBe("ACTIVE_VISIT_EXISTS");
      expect(await prisma.appointment.findUniqueOrThrow({ where: { id: appt.id } })).toMatchObject({ status: "scheduled", patientId: null, visitId: null });
    });

    it("refuses another patient than the one booked, and cancelled bookings", async () => {
      const booked = await register();
      const other = (await admin().post("/patients", { givenName: "Some", familyName: "One", phone: "0911000999" })).body.data;
      const appt = await book({ patientId: booked.id, patientName: undefined });
      expect((await admin().post(`/appointments/${appt.id}/check-in`, { patientId: other.id, destination: toOpd.destination })).body.error.code).toBe("PATIENT_MISMATCH");

      const cancelled = await book();
      await admin().patch(`/appointments/${cancelled.id}/status`, { status: "cancelled" });
      expect((await admin().post(`/appointments/${cancelled.id}/check-in`, { patientId: booked.id, destination: toOpd.destination })).status).toBe(409);
    });

    it("no longer marks a booking checked in without opening a visit", async () => {
      const appt = await book();
      expect((await admin().patch(`/appointments/${appt.id}/status`, { status: "checked_in" })).status).toBe(400);
      expect((await admin().patch(`/appointments/${appt.id}/status`, { status: "no_show" })).body.data.status).toBe("no_show");
    });

    it("needs both the appointment and the check-in privilege", async () => {
      const appt = await book();
      const patient = await register();
      const booker = await signInWith(["appointments.read", "appointments.manage"]);
      expect((await booker.post(`/appointments/${appt.id}/check-in`, { patientId: patient.id, destination: toOpd.destination })).status).toBe(403);
    });
  });
});
