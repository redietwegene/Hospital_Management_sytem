import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  ADMIN_NEW_PASSWORD,
  ADMIN_PASSWORD,
  ADMIN_USERNAME,
  app,
  hasTestDatabase,
  loginAsAdmin,
  prisma,
  resetDatabase,
} from "../helpers/db.js";

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];

describe.runIf(hasTestDatabase)("auth", () => {
  beforeEach(resetDatabase);
  afterAll(() => prisma.$disconnect());

  it("rejects a wrong password with a generic error", async () => {
    const res = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: "nope" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("forces a password change before other routes can be used", async () => {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "ADMIN", password: ADMIN_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const token = login.body.data.accessToken;

    const blocked = await request(app).get("/api/v1/users").set("Authorization", `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");

    const me = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toContain("users.create");

    const changed = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: ADMIN_NEW_PASSWORD });
    expect(changed.status).toBe(200);

    const allowed = await request(app).get("/api/v1/users").set("Authorization", `Bearer ${changed.body.data.accessToken}`);
    expect(allowed.status).toBe(200);
  });

  it("locks the account after repeated failures", async () => {
    for (let i = 0; i < 5; i++) {
      await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: "wrong-password" });
    }
    const res = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("ACCOUNT_LOCKED");
  });

  it("rotates refresh tokens and revokes the session when an old one is reused", async () => {
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    const first = refreshCookie(login);

    const refreshed = await request(app).post("/api/v1/auth/refresh").set("Cookie", first);
    expect(refreshed.status).toBe(200);
    const second = refreshCookie(refreshed);
    expect(second).not.toBe(first);

    const reused = await request(app).post("/api/v1/auth/refresh").set("Cookie", first);
    expect(reused.status).toBe(401);

    // The whole family is revoked, including the newest token.
    const afterReuse = await request(app).post("/api/v1/auth/refresh").set("Cookie", second);
    expect(afterReuse.status).toBe(401);

    // Every attempt with a revoked token is recorded: the stolen one and the one presented after revocation.
    const events = await prisma.auditLog.findMany({ where: { action: "auth.refresh.reuse_detected" } });
    expect(events).toHaveLength(2);
  });

  it("logout revokes the refresh token", async () => {
    const token = await loginAsAdmin();
    expect(token).toBeTruthy();
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    const cookie = refreshCookie(login);

    expect((await request(app).post("/api/v1/auth/logout").set("Cookie", cookie)).status).toBe(204);
    expect((await request(app).post("/api/v1/auth/refresh").set("Cookie", cookie)).status).toBe(401);
  });

  it("keeps the audit log append-only at the database level", async () => {
    await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: "wrong" });
    await expect(prisma.auditLog.updateMany({ data: { action: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);
  });

  it("returns the standard error format for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: "ROUTE_NOT_FOUND" });
    expect(res.body.error.requestId).toBeTruthy();
  });
});
