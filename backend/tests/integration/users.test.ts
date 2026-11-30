import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe.runIf(hasTestDatabase)("users and roles", () => {
  let adminToken: string;
  const asAdmin = (req: request.Test) => req.set("Authorization", `Bearer ${adminToken}`);

  beforeEach(async () => {
    await resetDatabase();
    adminToken = await loginAsAdmin();
  });
  afterAll(() => prisma.$disconnect());

  const createRole = async (name: string, permissions: string[]) =>
    (await asAdmin(request(app).post("/api/v1/roles")).send({ name, permissions })).body.data;

  const createUser = async (username: string, roleIds: string[] = []) =>
    asAdmin(request(app).post("/api/v1/users")).send({
      username,
      givenName: "Test",
      familyName: username,
      temporaryPassword: "TempPass12345",
      roleIds,
    });

  // Signs in a newly created user and completes the forced password change.
  const loginAs = async (username: string) => {
    const login = await request(app).post("/api/v1/auth/login").send({ username, password: "TempPass12345" });
    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: "TempPass12345", newPassword: "MyOwnPass123" });
    return changed.body.data.accessToken as string;
  };

  it("creates a user without exposing the password hash, and audits it", async () => {
    const res = await createUser("nurse.hana");
    expect(res.status).toBe(201);
    expect(res.body.data.username).toBe("nurse.hana");
    expect(res.body.data.passwordHash).toBeUndefined();
    expect(res.body.data.mustChangePassword).toBe(true);

    const audit = await asAdmin(request(app).get("/api/v1/audit-logs")).query({ action: "user.created" });
    expect(audit.body.data).toHaveLength(1);
    expect(audit.body.data[0].after.passwordHash).toBeUndefined();
  });

  it("rejects duplicate usernames", async () => {
    await createUser("dup");
    const res = await createUser("dup");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("USERNAME_TAKEN");
  });

  it("enforces permissions on routes", async () => {
    const readOnly = await createRole("Viewer", ["users.read"]);
    await createUser("viewer", [readOnly.id]);
    const token = await loginAs("viewer");

    expect((await request(app).get("/api/v1/users").set("Authorization", `Bearer ${token}`)).status).toBe(200);
    const denied = await request(app).get("/api/v1/audit-logs").set("Authorization", `Bearer ${token}`);
    expect(denied.status).toBe(403);
  });

  it("prevents granting permissions the actor does not have", async () => {
    const manager = await createRole("User manager", ["users.read", "users.create", "users.update"]);
    await createUser("manager", [manager.id]);
    const token = await loginAs("manager");

    const adminRole = (await asAdmin(request(app).get("/api/v1/roles"))).body.data.find(
      (r: { name: string }) => r.name === "Administrator",
    );
    const res = await request(app)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${token}`)
      .send({
        username: "sneaky",
        givenName: "S",
        familyName: "S",
        temporaryPassword: "TempPass12345",
        roleIds: [adminRole.id],
      });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("PRIVILEGE_ESCALATION");
  });

  it("never removes the last active administrator", async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { username: "admin" } });
    const res = await asAdmin(request(app).patch(`/api/v1/users/${admin.id}`)).send({ roleIds: [] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("LAST_ADMINISTRATOR");
  });

  it("deactivating a user ends their sessions immediately", async () => {
    const role = await createRole("Viewer", ["users.read"]);
    const created = await createUser("leaver", [role.id]);
    const token = await loginAs("leaver");

    await asAdmin(request(app).patch(`/api/v1/users/${created.body.data.id}`)).send({ status: "inactive" });

    const res = await request(app).get("/api/v1/users").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("protects built-in roles and roles in use", async () => {
    const roles = (await asAdmin(request(app).get("/api/v1/roles"))).body.data;
    const adminRole = roles.find((r: { name: string }) => r.name === "Administrator");
    expect((await asAdmin(request(app).delete(`/api/v1/roles/${adminRole.id}`))).status).toBe(403);

    const used = await createRole("Clerk", ["users.read"]);
    await createUser("clerk", [used.id]);
    const res = await asAdmin(request(app).delete(`/api/v1/roles/${used.id}`));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("ROLE_IN_USE");
  });

  it("lists privileges grouped by module and the role templates", async () => {
    const permissions = await asAdmin(request(app).get("/api/v1/permissions"));
    expect(permissions.status).toBe(200);
    const laboratory = permissions.body.data.find((m: { key: string }) => m.key === "laboratory");
    expect(laboratory.label).toBe("Laboratory");
    expect(laboratory.permissions).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: "lab.results.verify", sensitive: true })]),
    );

    const templates = await asAdmin(request(app).get("/api/v1/role-templates"));
    expect(templates.body.data.map((t: { key: string }) => t.key)).toEqual(
      expect.arrayContaining(["doctor", "nurse", "lab_technologist", "pharmacist", "receptionist", "cashier"]),
    );
  });

  it("creates a role from a template with privileges unchecked", async () => {
    const templates = (await asAdmin(request(app).get("/api/v1/role-templates"))).body.data;
    const nurse = templates.find((t: { key: string }) => t.key === "nurse");
    const permissions = nurse.permissions.filter((key: string) => key !== "emergency.register");

    const res = await asAdmin(request(app).post("/api/v1/roles")).send({
      name: "Ward Nurse",
      description: nurse.description,
      permissions,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.permissions).toEqual([...permissions].sort());
    expect(res.body.data.permissions).not.toContain("emergency.register");
  });

  it("rejects unknown privileges", async () => {
    const res = await asAdmin(request(app).post("/api/v1/roles")).send({ name: "Bad", permissions: ["does.not_exist"] });
    expect(res.status).toBe(400);
  });

  describe("extra privileges", () => {
    it("adds privileges for one person on top of their roles", async () => {
      const viewer = await createRole("Viewer", ["users.read"]);
      const created = await asAdmin(request(app).post("/api/v1/users")).send({
        username: "senior.doc",
        givenName: "Senior",
        familyName: "Doc",
        temporaryPassword: "TempPass12345",
        roleIds: [viewer.id],
        extraPermissions: ["audit.read"],
      });
      expect(created.body.data.extraPermissions).toEqual(["audit.read"]);
      expect(created.body.data.effectivePermissions).toEqual(["audit.read", "users.read"]);

      const token = await loginAs("senior.doc");
      expect((await request(app).get("/api/v1/audit-logs").set("Authorization", `Bearer ${token}`)).status).toBe(200);

      // Taking it away applies immediately.
      await asAdmin(request(app).patch(`/api/v1/users/${created.body.data.id}`)).send({ extraPermissions: [] });
      expect((await request(app).get("/api/v1/audit-logs").set("Authorization", `Bearer ${token}`)).status).toBe(403);
    });

    it("cannot be used to grant privileges the actor lacks", async () => {
      const manager = await createRole("User manager", ["users.read", "users.create", "users.update"]);
      await createUser("manager", [manager.id]);
      const token = await loginAs("manager");
      const res = await request(app)
        .post("/api/v1/users")
        .set("Authorization", `Bearer ${token}`)
        .send({ username: "sneaky2", givenName: "X", familyName: "Y", temporaryPassword: "TempPass12345", extraPermissions: ["audit.read"] });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("PRIVILEGE_ESCALATION");
    });
  });

  describe("clinician profile", () => {
    it("records profession, specialty and license, and filters staff by them", async () => {
      const specialties = (await asAdmin(request(app).get("/api/v1/specialties"))).body.data;
      const pediatrics = specialties.find((s: { code: string }) => s.code === "PED");
      const res = await asAdmin(request(app).post("/api/v1/users")).send({
        username: "dr.hana",
        givenName: "Hana",
        familyName: "Girma",
        title: "Dr.",
        temporaryPassword: "TempPass12345",
        profession: "doctor",
        specialtyId: pediatrics.id,
        licenseNumber: "MD-12345",
        qualification: "MD",
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ profession: "doctor", licenseNumber: "MD-12345", specialty: { name: "Pediatrics" } });
      await createUser("clerk1");

      const doctors = await asAdmin(request(app).get("/api/v1/users")).query({ profession: "doctor" });
      expect(doctors.body.data.map((u: { username: string }) => u.username)).toEqual(["dr.hana"]);
      const peds = await asAdmin(request(app).get("/api/v1/users")).query({ specialtyId: pediatrics.id });
      expect(peds.body.meta.total).toBe(1);
    });

    it("manages the specialty list and refuses inactive specialties", async () => {
      const created = await asAdmin(request(app).post("/api/v1/specialties")).send({ code: "neuro", name: "Neurology" });
      expect(created.body.data.code).toBe("NEURO");
      await asAdmin(request(app).patch(`/api/v1/specialties/${created.body.data.id}`)).send({ isActive: false });

      const res = await asAdmin(request(app).post("/api/v1/users")).send({
        username: "dr.neuro",
        givenName: "N",
        familyName: "N",
        temporaryPassword: "TempPass12345",
        profession: "doctor",
        specialtyId: created.body.data.id,
      });
      expect(res.body.error.code).toBe("INVALID_SPECIALTY");
    });
  });

  it("validates input with field-level details", async () => {
    const res = await asAdmin(request(app).post("/api/v1/users")).send({ username: "x" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["username", "givenName", "temporaryPassword"]));
  });
});
