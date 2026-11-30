import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("reception, queues and triage", () => {
  let token: string;
  let cookie: string;
  let loc: Record<"reception" | "triageAdult" | "triageChild" | "frontDesk" | "opd", string>;

  const api = {
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) =>
      request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  };

  // Signs the admin in at a location (the admin is allowed everywhere in these tests).
  const workAt = async (locationId: string) => {
    const res = await request(app)
      .post("/api/v1/auth/location")
      .set("Authorization", `Bearer ${token}`)
      .set("Cookie", cookie)
      .send({ locationId });
    expect(res.status).toBe(200);
    token = res.body.data.accessToken;
  };

  const register = async (body: object) => {
    const res = await api.post("/patients", body);
    expect(res.status).toBe(201);
    return res.body.data as { id: string; mrn: string };
  };

  beforeEach(async () => {
    await resetDatabase();
    token = await loginAsAdmin();
    const facilityId = (await prisma.facility.findFirstOrThrow()).id;
    const create = async (code: string, services: string[]) =>
      (await api.post("/locations", { facilityId, code, name: code, isLoginLocation: true, services })).body.data.id as string;
    loc = {
      reception: await create("RECEPTION", ["registration"]),
      triageAdult: await create("TRIAGE-ADULT", ["triage"]),
      triageChild: await create("TRIAGE-CHILD", ["triage"]),
      frontDesk: await create("FRONT-DESK", ["registration", "triage"]),
      opd: await create("OPD", ["consultation"]),
    };
    await request(app)
      .put(`/api/v1/locations/${loc.reception}/routes`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        routes: [
          { toLocationId: loc.triageChild, service: "triage", maxAgeYears: 15 },
          { toLocationId: loc.triageAdult, service: "triage", minAgeYears: 15 },
        ],
      });

    const admin = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await request(app).patch(`/api/v1/users/${admin.id}`).set("Authorization", `Bearer ${token}`).send({ allLocations: true });
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    token = login.body.data.accessToken;
    cookie = refreshCookie(login);
  });
  afterAll(() => prisma.$disconnect());

  describe("registration", () => {
    it("needs only name and phone, and assigns an MRN", async () => {
      const patient = await register({ givenName: "Abebe", familyName: "Kebede", phone: "0911 22 33 44" });
      expect(patient.mrn).toBe("000001");
      expect(patient).toMatchObject({ sex: "unknown", birthDate: null });

      const missing = await api.post("/patients", { givenName: "No", familyName: "Phone" });
      expect(missing.status).toBe(400);
      expect(missing.body.error.details.map((d: { field: string }) => d.field)).toContain("phone");
    });

    it("accepts an estimated age", async () => {
      const res = await api.post("/patients", {
        givenName: "Almaz",
        familyName: "Tesfaye",
        phone: "0922000000",
        estimatedAge: { years: 40 },
      });
      expect(res.body.data).toMatchObject({ birthDateEstimated: true, ageYears: 40 });
    });

    it("finds likely duplicates by phone and similar name", async () => {
      await register({ givenName: "Abebe", familyName: "Kebede", phone: "0911223344" });
      const res = await api.get("/patients/duplicates").query({ givenName: "Abebe", familyName: "Kebeda", phone: "+251 911 223 344" });
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].reasons).toEqual(expect.arrayContaining(["Same phone number", "Similar name"]));
    });

    it("searches by name words, phone and MRN", async () => {
      const p = await register({ givenName: "Hana", middleName: "Girma", familyName: "Bekele", phone: "0933445566" });
      await register({ givenName: "Hanna", familyName: "Alemu", phone: "0944000000" });
      expect((await api.get("/patients").query({ q: "hana bekele" })).body.data.map((x: { id: string }) => x.id)).toEqual([p.id]);
      expect((await api.get("/patients").query({ q: "445566" })).body.data[0].id).toBe(p.id);
      expect((await api.get("/patients").query({ q: p.mrn })).body.data[0].id).toBe(p.id);
    });

    it("rejects an ID number already used by another patient", async () => {
      const types = (await api.get("/patient-identifier-types")).body.data;
      const nationalId = types.find((t: { code: string }) => t.code === "NATIONAL_ID").id;
      await register({ givenName: "A", familyName: "B", phone: "0911000001", identifiers: [{ typeId: nationalId, value: "ET123" }] });
      const res = await api.post("/patients", {
        givenName: "C",
        familyName: "D",
        phone: "0911000002",
        identifiers: [{ typeId: nationalId, value: "et123" }],
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("IDENTIFIER_IN_USE");
    });

    it("audits opening a patient record", async () => {
      const p = await register({ givenName: "View", familyName: "Me", phone: "0911999999" });
      await api.get(`/patients/${p.id}`);
      expect(await prisma.auditLog.count({ where: { action: "patient.viewed", patientId: p.id } })).toBe(1);
    });
  });

  describe("separate reception and triage", () => {
    it("routes a child to child triage, triages, and sends on to OPD by urgency", async () => {
      const child = await register({ givenName: "Kid", familyName: "Test", phone: "0911111111", estimatedAge: { years: 8 } });
      await workAt(loc.reception);

      const destinations = await api.get("/visits/destinations").query({ patientId: child.id });
      expect(destinations.body.data.suggestions).toEqual([
        expect.objectContaining({ locationId: loc.triageChild, service: "triage" }),
      ]);

      const checkIn = await api.post("/visits", { patientId: child.id, destination: { locationId: loc.triageChild, service: "triage" } });
      expect(checkIn.status).toBe(201);
      const visitId = checkIn.body.data.visit.id;

      const again = await api.post("/visits", { patientId: child.id, destination: { locationId: loc.triageChild, service: "triage" } });
      expect(again.body.error.code).toBe("ACTIVE_VISIT_EXISTS");

      // Can't serve a patient queued somewhere else.
      const entryId = checkIn.body.data.entry.id;
      expect((await api.post(`/queue-entries/${entryId}/call`)).body.error.code).toBe("WRONG_LOCATION");

      await workAt(loc.triageChild);
      const queue = await api.get("/queue");
      expect(queue.body.data.map((e: { id: string }) => e.id)).toEqual([entryId]);
      expect(queue.body.data[0].fromLocation.name).toBe("RECEPTION");

      expect((await api.post(`/queue-entries/${entryId}/call`)).status).toBe(200);
      expect((await api.post(`/queue-entries/${entryId}/start`)).status).toBe(200);
      // Already in progress: calling again is refused rather than silently changing state.
      expect((await api.post(`/queue-entries/${entryId}/call`)).body.error.code).toBe("QUEUE_STATE_CHANGED");

      const triage = await api.post(`/visits/${visitId}/triage`, {
        category: "urgent",
        chiefComplaint: "Fever for 3 days",
        vitals: { temperatureC: 39.2, pulse: 130, weightKg: 25, heightCm: 125 },
        queueEntryId: entryId,
        next: { locationId: loc.opd, service: "consultation" },
      });
      expect(triage.status).toBe(201);
      expect(triage.body.data.assessment.vitalSigns.bmi).toBe(16);
      expect((await api.get("/queue")).body.data).toEqual([]);

      await workAt(loc.opd);
      const opd = await api.get("/queue");
      expect(opd.body.data).toHaveLength(1);
      expect(opd.body.data[0]).toMatchObject({ priority: "urgent", service: "consultation" });

      const visit = await api.get(`/visits/${visitId}`);
      expect(visit.body.data.triageCategory).toBe("urgent");
      expect(visit.body.data.queueEntries.map((e: { status: string }) => e.status)).toEqual(["completed", "waiting"]);
    });

    it("rejects implausible vital signs", async () => {
      const p = await register({ givenName: "V", familyName: "S", phone: "0911222333" });
      await workAt(loc.frontDesk);
      const visit = (await api.post("/visits", { patientId: p.id, destination: { locationId: loc.frontDesk, service: "triage" } })).body.data.visit;
      const res = await api.post(`/visits/${visit.id}/triage`, { category: "standard", vitals: { temperatureC: 370 } });
      expect(res.status).toBe(400);
    });
  });

  describe("combined registration and triage desk", () => {
    it("checks in to its own triage queue, triages immediately and sends on", async () => {
      const p = await register({ givenName: "Desk", familyName: "Patient", phone: "0911333444" });
      await workAt(loc.frontDesk);
      const checkIn = await api.post("/visits", { patientId: p.id, destination: { locationId: loc.frontDesk, service: "triage" } });
      const entryId = checkIn.body.data.entry.id;

      await api.post(`/queue-entries/${entryId}/start`);
      const triage = await api.post(`/visits/${checkIn.body.data.visit.id}/triage`, {
        category: "standard",
        queueEntryId: entryId,
        next: { locationId: loc.opd, service: "consultation" },
      });
      expect(triage.body.data.queue.next.locationId).toBe(loc.opd);
    });
  });

  describe("queue order", () => {
    it("puts emergencies first, then the longest waiting", async () => {
      await workAt(loc.frontDesk);
      const ids: string[] = [];
      for (const [name, type] of [["First", "outpatient"], ["Second", "outpatient"], ["Third", "emergency"]] as const) {
        const p = await register({ givenName: name, familyName: "Queue", phone: `09110000${ids.length}0` });
        const res = await api.post("/visits", { patientId: p.id, type, destination: { locationId: loc.opd, service: "consultation" } });
        ids.push(res.body.data.entry.id);
      }
      await workAt(loc.opd);
      expect((await api.get("/queue")).body.data.map((e: { id: string }) => e.id)).toEqual([ids[2], ids[0], ids[1]]);
    });

    it("refuses to send a patient where the service isn't offered", async () => {
      const p = await register({ givenName: "Wrong", familyName: "Place", phone: "0911444555" });
      await workAt(loc.reception);
      const res = await api.post("/visits", { patientId: p.id, destination: { locationId: loc.opd, service: "triage" } });
      expect(res.body.error.code).toBe("INVALID_DESTINATION");
    });
  });
});
