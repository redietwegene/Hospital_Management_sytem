import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("sending patients to OPD rooms, shared queues and doctors", () => {
  let token: string;
  let cookie: string;
  let loc: Record<"triage" | "opd" | "room1" | "room2" | "eye", string>;
  let ophthalmology: string;

  const api = {
    get: (path: string, query: object = {}) =>
      request(app).get(`/api/v1${path}`).query(query).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) =>
      request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  };

  const workAt = async (locationId: string) => {
    const res = await request(app)
      .post("/api/v1/auth/location")
      .set("Authorization", `Bearer ${token}`)
      .set("Cookie", cookie)
      .send({ locationId });
    expect(res.status).toBe(200);
    token = res.body.data.accessToken;
  };

  let phone = 100;
  // Registers a patient and checks them in (from the triage desk) straight to a destination.
  const sendPatient = async (destination: object, age = 40) => {
    const patient = (
      await api.post("/patients", { givenName: "P", familyName: `N${phone}`, phone: `0911000${phone++}`, estimatedAge: { years: age } })
    ).body.data;
    const res = await api.post("/visits", { patientId: patient.id, destination });
    expect(res.status).toBe(201);
    return { patient, entry: res.body.data.entry };
  };

  // Creates an ophthalmologist who works in Room 2 and signs them in there (so they're "on duty").
  const createOnDutyEyeDoctor = async () => {
    const created = await api.post("/users", {
      username: "dr.eye",
      givenName: "Eye",
      familyName: "Doctor",
      temporaryPassword: "TempPass12345",
      profession: "doctor",
      specialtyId: ophthalmology,
      locationIds: [loc.room2],
    });
    const login = await request(app).post("/api/v1/auth/login").send({ username: "dr.eye", password: "TempPass12345" });
    await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "EyeDoctor2026" });
    return created.body.data.id as string;
  };

  beforeEach(async () => {
    await resetDatabase();
    token = await loginAsAdmin();
    const facilityId = (await prisma.facility.findFirstOrThrow()).id;
    ophthalmology = (await prisma.specialty.findUniqueOrThrow({ where: { code: "OPH" } })).id;
    const create = async (body: object) =>
      (await api.post("/locations", { facilityId, isLoginLocation: true, ...body })).body.data.id as string;

    const triage = await create({ code: "TRIAGE", name: "Triage", services: ["triage"] });
    // "OPD" is a group with a shared consultation queue; staff sign in to the rooms inside it.
    const opd = await create({ code: "OPD", name: "OPD", services: ["consultation"], isLoginLocation: false });
    const room1 = await create({ code: "ROOM1", name: "OPD Room 1", services: ["consultation"], parentId: opd });
    const room2 = await create({ code: "ROOM2", name: "OPD Room 2", services: ["consultation"], parentId: opd });
    const eye = await create({ code: "EYE", name: "Eye Clinic", services: ["consultation"], specialtyId: ophthalmology });
    loc = { triage, opd, room1, room2, eye };

    await request(app)
      .put(`/api/v1/locations/${triage}/routes`)
      .set("Authorization", `Bearer ${token}`)
      .send({ routes: [{ toLocationId: room1, service: "consultation" }, { toLocationId: room2, service: "consultation" }] });

    const admin = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await request(app).patch(`/api/v1/users/${admin.id}`).set("Authorization", `Bearer ${token}`).send({ allLocations: true });
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    token = login.body.data.accessToken;
    cookie = refreshCookie(login);
    await workAt(loc.triage);
  });
  afterAll(() => prisma.$disconnect());

  it("suggests the least busy room and reports queue sizes", async () => {
    await sendPatient({ locationId: loc.room1, service: "consultation" });
    await sendPatient({ locationId: loc.room1, service: "consultation" });

    const res = await api.get("/visits/destinations");
    expect(res.body.data.suggestions.map((s: { locationId: string; waiting: number }) => [s.locationId, s.waiting])).toEqual([
      [loc.room2, 0],
      [loc.room1, 2],
    ]);
    const room1 = res.body.data.locations.find((l: { id: string }) => l.id === loc.room1);
    expect(room1.waiting.consultation).toBe(2);
  });

  it("suggests places for a needed specialty, including rooms where such a specialist is on duty", async () => {
    expect((await api.get("/visits/destinations", { specialtyId: ophthalmology })).body.data.suggestions.map(
      (s: { locationId: string }) => s.locationId,
    )).toEqual([loc.eye]);

    const doctorId = await createOnDutyEyeDoctor();
    const res = await api.get("/visits/destinations", { specialtyId: ophthalmology });
    expect(res.body.data.suggestions.map((s: { locationId: string }) => s.locationId).sort()).toEqual([loc.eye, loc.room2].sort());

    const room2 = res.body.data.locations.find((l: { id: string }) => l.id === loc.room2);
    expect(room2.clinicians).toEqual([expect.objectContaining({ id: doctorId, onDuty: true, specialty: expect.objectContaining({ name: "Ophthalmology" }) })]);
    // The shared OPD queue is served by the doctors in its rooms.
    const opd = res.body.data.locations.find((l: { id: string }) => l.id === loc.opd);
    expect(opd.clinicians.map((c: { id: string }) => c.id)).toContain(doctorId);
  });

  it("lets any room take a patient from the shared OPD queue, then keeps them in that room", async () => {
    const { entry } = await sendPatient({ locationId: loc.opd, service: "consultation" });

    await workAt(loc.room1);
    const room1Queue = (await api.get("/queue")).body.data;
    expect(room1Queue).toEqual([expect.objectContaining({ id: entry.id, shared: true, sharedQueueName: "OPD" })]);

    await workAt(loc.room2);
    expect((await api.get("/queue")).body.data.map((e: { id: string }) => e.id)).toEqual([entry.id]);

    // Room 1 calls the patient first: they move to Room 1 and disappear from Room 2's list.
    await workAt(loc.room1);
    expect((await api.post(`/queue-entries/${entry.id}/call`)).status).toBe(200);
    expect((await api.get("/queue")).body.data[0]).toMatchObject({ id: entry.id, shared: false, status: "called" });
    await workAt(loc.room2);
    expect((await api.get("/queue")).body.data).toEqual([]);
  });

  it("assigns a patient to a specific doctor who works there", async () => {
    const doctorId = await createOnDutyEyeDoctor();
    const { entry } = await sendPatient({
      locationId: loc.room2,
      service: "consultation",
      specialtyId: ophthalmology,
      assignedToId: doctorId,
    });
    expect(entry).toMatchObject({ assignedTo: { id: doctorId }, specialty: { name: "Ophthalmology" } });

    const wrongRoom = await api.post("/visits", {
      patientId: (await api.post("/patients", { givenName: "Q", familyName: "Q", phone: "0911999888" })).body.data.id,
      destination: { locationId: loc.room1, service: "consultation", assignedToId: doctorId },
    });
    expect(wrongRoom.body.error.code).toBe("INVALID_ASSIGNEE");
  });
});
