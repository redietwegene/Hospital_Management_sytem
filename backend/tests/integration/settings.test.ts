import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

const TEMP_PASSWORD = "TempPass12345";
const OWN_PASSWORD = "MyOwnPass123";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("facilities, locations and location sign-in", () => {
  let adminToken: string;
  let facilityId: string;
  const asAdmin = (req: request.Test) => req.set("Authorization", `Bearer ${adminToken}`);

  const createLocation = async (body: Record<string, unknown>) => {
    const res = await asAdmin(request(app).post("/api/v1/locations")).send({ facilityId, ...body });
    expect(res.status).toBe(201);
    return res.body.data as { id: string; code: string };
  };

  // OPD (group) → OPD-ADULT, OPD-PEDS; LAB
  const buildTree = async () => {
    const opd = await createLocation({ code: "opd", name: "Outpatient Department" });
    const adult = await createLocation({
      code: "OPD-ADULT",
      name: "OPD Adult",
      parentId: opd.id,
      isLoginLocation: true,
      services: ["consultation", "triage"],
    });
    const peds = await createLocation({ code: "OPD-PEDS", name: "OPD Pediatrics", parentId: opd.id, isLoginLocation: true });
    const lab = await createLocation({ code: "LAB", name: "Laboratory", isLoginLocation: true, services: ["laboratory"] });
    return { opd, adult, peds, lab };
  };

  // Creates a user, completes the forced password change, returns the new session response.
  const createAndSignIn = async (username: string, body: Record<string, unknown>) => {
    const created = await asAdmin(request(app).post("/api/v1/users")).send({
      username,
      givenName: "Test",
      familyName: username,
      temporaryPassword: TEMP_PASSWORD,
      ...body,
    });
    expect(created.status).toBe(201);
    const login = await request(app).post("/api/v1/auth/login").send({ username, password: TEMP_PASSWORD });
    return request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: TEMP_PASSWORD, newPassword: OWN_PASSWORD });
  };

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
  });
  afterAll(() => prisma.$disconnect());

  describe("facilities", () => {
    it("updates localization settings and rejects unknown values", async () => {
      const ok = await asAdmin(request(app).patch(`/api/v1/facilities/${facilityId}`)).send({
        timeZone: "Africa/Addis_Ababa",
        currency: "etb",
        calendar: "ethiopic",
        locale: "am-ET",
        country: "et",
      });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ currency: "ETB", country: "ET", calendar: "ethiopic" });

      const bad = await asAdmin(request(app).patch(`/api/v1/facilities/${facilityId}`)).send({ timeZone: "Mars/Base" });
      expect(bad.status).toBe(400);
    });

    it("keeps at least one facility active", async () => {
      const res = await asAdmin(request(app).patch(`/api/v1/facilities/${facilityId}`)).send({ isActive: false });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("LAST_FACILITY");
    });
  });

  describe("locations", () => {
    it("builds a tree with upper-cased unique codes", async () => {
      const { opd } = await buildTree();
      expect(opd.code).toBe("OPD");

      const list = await asAdmin(request(app).get("/api/v1/locations")).query({ facilityId });
      expect(list.body.data).toHaveLength(4);

      const dup = await asAdmin(request(app).post("/api/v1/locations")).send({ facilityId, code: "LAB", name: "Another lab" });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe("LOCATION_CODE_TAKEN");
    });

    it("refuses to move a location inside itself", async () => {
      const { opd, adult } = await buildTree();
      const res = await asAdmin(request(app).patch(`/api/v1/locations/${opd.id}`)).send({ parentId: adult.id });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_PARENT");
    });

    it("refuses to deactivate a location with active children", async () => {
      const { opd } = await buildTree();
      const res = await asAdmin(request(app).patch(`/api/v1/locations/${opd.id}`)).send({ isActive: false });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("LOCATION_HAS_ACTIVE_CHILDREN");
    });

    it("hides inactive locations unless asked", async () => {
      const { lab } = await buildTree();
      await asAdmin(request(app).patch(`/api/v1/locations/${lab.id}`)).send({ isActive: false });
      expect((await asAdmin(request(app).get("/api/v1/locations"))).body.data).toHaveLength(3);
      expect((await asAdmin(request(app).get("/api/v1/locations")).query({ includeInactive: "true" })).body.data).toHaveLength(4);
    });
  });

  describe("sign-in location", () => {
    it("selects the only allowed location automatically", async () => {
      const { lab } = await buildTree();
      const session = await createAndSignIn("labtech", { locationIds: [lab.id] });
      expect(session.body.data.location).toMatchObject({ id: lab.id, name: "Laboratory", services: ["laboratory"] });
      expect(session.body.data.location.facility.id).toBe(facilityId);
    });

    it("asks to choose when a group gives several locations, and keeps the choice across refresh", async () => {
      const { opd, peds } = await buildTree();
      const session = await createAndSignIn("nurse.hana", { locationIds: [opd.id] });
      expect(session.body.data.location).toBeNull();
      expect(session.body.data.locations.map((l: { name: string }) => l.name)).toEqual(["OPD Adult", "OPD Pediatrics"]);

      const cookie = refreshCookie(session);
      const selected = await request(app)
        .post("/api/v1/auth/location")
        .set("Authorization", `Bearer ${session.body.data.accessToken}`)
        .set("Cookie", cookie)
        .send({ locationId: peds.id });
      expect(selected.status).toBe(200);
      expect(selected.body.data.location.id).toBe(peds.id);

      const refreshed = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);
      expect(refreshed.body.data.location.id).toBe(peds.id);

      // Actions are stamped with the location.
      const entry = await prisma.auditLog.findFirst({ where: { action: "auth.location.selected" } });
      expect(entry?.locationId).toBe(peds.id);
    });

    it("rejects a location the user is not assigned to", async () => {
      const { adult, lab } = await buildTree();
      const session = await createAndSignIn("clerk", { locationIds: [adult.id] });
      const res = await request(app)
        .post("/api/v1/auth/location")
        .set("Authorization", `Bearer ${session.body.data.accessToken}`)
        .set("Cookie", refreshCookie(session))
        .send({ locationId: lab.id });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("LOCATION_NOT_ALLOWED");
    });

    it("offers every login location to users allowed everywhere, and none to back-office users", async () => {
      await buildTree();
      const everywhere = await createAndSignIn("supervisor", { allLocations: true });
      expect(everywhere.body.data.locations).toHaveLength(3);

      const office = await createAndSignIn("accountant", {});
      expect(office.body.data.locations).toEqual([]);
      expect(office.body.data.location).toBeNull();
    });

    it("shows everyone who is on duty where, and who is assigned", async () => {
      const { lab } = await buildTree();
      const session = await createAndSignIn("labtech", { locationIds: [lab.id], profession: "lab_technologist" });
      await asAdmin(request(app).post("/api/v1/users")).send({
        username: "labtech2",
        givenName: "Second",
        familyName: "Tech",
        temporaryPassword: TEMP_PASSWORD,
        locationIds: [lab.id],
      });

      // Any signed-in user can read the board, even without privileges.
      const board = await request(app).get("/api/v1/staff-board").set("Authorization", `Bearer ${session.body.data.accessToken}`);
      expect(board.status).toBe(200);
      const labCard = board.body.data.facilities[0].locations.find((l: { id: string }) => l.id === lab.id);
      expect(labCard.onDuty).toEqual([expect.objectContaining({ familyName: "labtech", profession: "lab_technologist" })]);
      expect(labCard.assigned.map((u: { familyName: string }) => u.familyName)).toEqual(["Tech"]);

      // Signing out takes you off the board.
      await request(app).post("/api/v1/auth/logout").set("Cookie", refreshCookie(session));
      const after = await asAdmin(request(app).get("/api/v1/staff-board"));
      const labAfter = after.body.data.facilities[0].locations.find((l: { id: string }) => l.id === lab.id);
      expect(labAfter.onDuty).toEqual([]);
      expect(labAfter.assigned).toHaveLength(2);
    });

    it("returns roles and locations on staff accounts", async () => {
      const { lab } = await buildTree();
      const res = await asAdmin(request(app).post("/api/v1/users")).send({
        username: "lab2",
        givenName: "Lab",
        familyName: "Two",
        temporaryPassword: TEMP_PASSWORD,
        locationIds: [lab.id],
      });
      expect(res.body.data.locations).toEqual([expect.objectContaining({ id: lab.id, code: "LAB" })]);
      expect(res.body.data.roles).toEqual([]);
    });
  });
});
