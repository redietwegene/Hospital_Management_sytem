import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe.runIf(hasTestDatabase)("surgery and appointments", () => {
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
    const role = (await admin().post("/roles", { name: `Team ${n}`, permissions })).body.data;
    await admin().post("/users", { username: `team${n}`, givenName: "Team", familyName: `${n}`, temporaryPassword: "TempPass12345", roleIds: [role.id], locationIds: [locationId] });
    const login = await request(app).post("/api/v1/auth/login").send({ username: `team${n}`, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "Theatre2026x" });
    return as(changed.body.data.accessToken as string);
  };

  let phone = 100;
  const newVisit = async (facility = facilityId, status: "active" | "completed" = "active") => {
    const patient = (await admin().post("/patients", { givenName: "Op", familyName: `Patient${phone}`, phone: `0922000${phone++}` })).body.data;
    return prisma.visit.create({ data: { patientId: patient.id, facilityId: facility, status } });
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    otherFacilityId = (await prisma.facility.create({ data: { code: "OTHER", name: "Other Hospital" } })).id;
    locationId = (await admin().post("/locations", { facilityId, code: "THEATRE", name: "Theatre", isLoginLocation: true, services: ["consultation"] })).body.data.id;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    adminId = adminUser.id;
    await admin().patch(`/users/${adminId}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data.accessToken;
  });
  afterAll(() => prisma.$disconnect());

  describe("surgery", () => {
    const theatre = async () => (await admin().post("/surgery/theatres", { name: "OR-1" })).body.data as { id: string };
    const schedule = async (extra: object = {}) => {
      const visit = await newVisit();
      const t = await theatre();
      const res = await admin().post("/surgery/records", {
        visitId: visit.id,
        theatreId: t.id,
        primarySurgeonId: adminId,
        scheduledTime: "2026-03-02T08:00:00Z",
        operationPerformed: "Appendectomy",
        ...extra,
      });
      return res;
    };

    it("schedules an operation with names only (no password hashes) and lists it", async () => {
      const res = await schedule();
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: "scheduled", primarySurgeon: { id: adminId } });
      const list = await admin().get("/surgery/records");
      expect(list.body.data).toHaveLength(1);
      expect(JSON.stringify(list.body)).not.toMatch(/passwordHash|\$argon2/);
    });

    it("refuses closed visits, other facilities' visits and theatres, and inactive staff", async () => {
      const t = await theatre();
      const closed = await newVisit(facilityId, "completed");
      expect((await admin().post("/surgery/records", { visitId: closed.id, theatreId: t.id, scheduledTime: "2026-03-02T08:00:00Z" })).body.error.code).toBe("VISIT_NOT_ACTIVE");
      const elsewhere = await newVisit(otherFacilityId);
      expect((await admin().post("/surgery/records", { visitId: elsewhere.id, theatreId: t.id, scheduledTime: "2026-03-02T08:00:00Z" })).status).toBe(404);
      const foreignTheatre = await prisma.operatingTheatre.create({ data: { facilityId: otherFacilityId, name: "Far" } });
      const visit = await newVisit();
      expect((await admin().post("/surgery/records", { visitId: visit.id, theatreId: foreignTheatre.id, scheduledTime: "2026-03-02T08:00:00Z" })).body.error.code).toBe("INVALID_THEATRE");
      const gone = await signInWith(["surgery.read"]);
      const goneUser = await prisma.user.findFirstOrThrow({ where: { username: `team${userCount}` } });
      void gone;
      await prisma.user.update({ where: { id: goneUser.id }, data: { status: "inactive" } });
      expect((await admin().post("/surgery/records", { visitId: visit.id, theatreId: t.id, scheduledTime: "2026-03-02T08:00:00Z", anesthesiologistId: goneUser.id })).body.error.code).toBe("INVALID_STAFF");
    });

    it("moves through the steps in order and records start and end times once", async () => {
      const id = (await schedule()).body.data.id;
      const move = (status: string, extra: object = {}) => admin().patch(`/surgery/records/${id}/status`, { status, ...extra });
      expect((await move("completed")).body.error.code).toBe("INVALID_STATUS_CHANGE");
      const started = (await move("in_progress")).body.data;
      expect(started.startTime).not.toBeNull();
      // Staying in progress to add notes keeps the original start time.
      expect((await move("in_progress", { surgeonNotes: "Inflamed appendix" })).body.data.startTime).toBe(started.startTime);
      const recovery = (await move("recovery")).body.data;
      expect(recovery.endTime).not.toBeNull();
      expect((await move("completed")).body.data.endTime).toBe(recovery.endTime);
      expect((await move("cancelled")).body.error.code).toBe("INVALID_STATUS_CHANGE");
      expect(await prisma.auditLog.count({ where: { entityType: "surgery_record", entityId: id } })).toBe(5);
    });

    it("lets each member of the team write only their own part", async () => {
      const id = (await schedule()).body.data.id;
      const anesthetist = await signInWith(["surgery.read", "surgery.anesthesia.write"]);
      expect((await anesthetist.patch(`/surgery/records/${id}/status`, { status: "in_progress", anesthesiaNotes: "Spinal" })).status).toBe(200);
      expect((await anesthetist.patch(`/surgery/records/${id}/status`, { status: "in_progress", surgeonNotes: "x" })).status).toBe(403);
      expect((await anesthetist.patch(`/surgery/records/${id}/status`, { status: "cancelled" })).status).toBe(403);
      const surgeon = await signInWith(["surgery.read", "surgery.notes.write"]);
      expect((await surgeon.patch(`/surgery/records/${id}/status`, { status: "in_progress", anesthesiaNotes: "x" })).status).toBe(403);
      expect((await surgeon.patch(`/surgery/records/${id}/status`, { status: "recovery", postOpDiagnosis: "Acute appendicitis" })).status).toBe(200);
      const viewer = await signInWith(["surgery.read"]);
      expect((await viewer.get("/surgery/records")).status).toBe(200);
      expect((await viewer.post("/surgery/theatres", { name: "OR-2" })).status).toBe(403);
      expect((await viewer.patch(`/surgery/records/${id}/status`, { status: "completed" })).status).toBe(403);
    });
  });

  describe("appointments", () => {
    const at = (hours: number) => new Date(Date.UTC(2026, 2, 2, hours)).toISOString();
    const book = (extra: object = {}) =>
      admin().post("/appointments", { patientName: "Booked", patientPhone: "0911000000", startTime: at(9), endTime: at(10), ...extra });

    it("validates bookings", async () => {
      expect((await book({ patientName: undefined })).status).toBe(400);
      expect((await book({ endTime: at(8) })).status).toBe(400);
      expect((await book({ patientId: "00000000-0000-7000-8000-000000000000", patientName: undefined })).status).toBe(404);
      expect((await book()).status).toBe(201);
    });

    it("lists one facility's bookings for the dates asked, with no password hashes", async () => {
      await book({ providerId: adminId });
      await book({ startTime: at(30), endTime: at(31) }); // next day
      await prisma.appointment.create({ data: { facilityId: otherFacilityId, patientName: "Elsewhere", startTime: new Date(at(9)), endTime: new Date(at(10)) } });
      const day = await admin().get(`/appointments?startDate=${at(0)}&endDate=${at(23)}`);
      expect(day.body.data).toHaveLength(1);
      expect(day.body.data[0].provider.id).toBe(adminId);
      expect(JSON.stringify(day.body)).not.toMatch(/passwordHash|\$argon2/);
      expect((await admin().get(`/appointments?startDate=${at(0)}&endDate=2026-12-01T00:00:00Z`)).status).toBe(400);
    });

    it("allows cancelled or missed bookings to be put back, and nothing else", async () => {
      const id = (await book()).body.data.id;
      const to = (status: string) => admin().patch(`/appointments/${id}/status`, { status });
      expect((await to("cancelled")).status).toBe(200);
      expect((await to("no_show")).body.error.code).toBe("INVALID_STATUS_CHANGE");
      expect((await to("scheduled")).status).toBe(200);
      expect((await to("no_show")).status).toBe(200);
      expect((await to("scheduled")).status).toBe(200);
      expect(await prisma.auditLog.count({ where: { entityType: "appointment", entityId: id } })).toBe(5);
    });

    it("needs the appointment privileges", async () => {
      const nurse = await signInWith(["triage.record"]);
      expect((await nurse.get(`/appointments?startDate=${at(0)}&endDate=${at(23)}`)).status).toBe(403);
      const reader = await signInWith(["appointments.read"]);
      expect((await reader.get(`/appointments?startDate=${at(0)}&endDate=${at(23)}`)).status).toBe(200);
      expect((await reader.post("/appointments", { patientName: "X", startTime: at(9), endTime: at(10) })).status).toBe(403);
    });
  });
});
