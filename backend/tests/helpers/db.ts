import request from "supertest";
import app from "../../src/app.js";
import { prisma } from "../../src/config/database.js";
import { seedDatabase } from "../../src/database/seeds/seed-database.js";

export const hasTestDatabase = process.env.HAS_TEST_DATABASE === "true";

export const ADMIN_USERNAME = "admin";
export const ADMIN_PASSWORD = "InitialPass123";
export const ADMIN_NEW_PASSWORD = "ChangedPass456";

export const resetDatabase = async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
    );
  }
  await seedDatabase(prisma, {
    adminUsername: ADMIN_USERNAME,
    adminPassword: ADMIN_PASSWORD,
    facilityCode: "MAIN",
    facilityName: "Test Hospital",
  });
};

// Signs in as the seeded administrator and completes the forced password change.
export const loginAsAdmin = async () => {
  const login = await request(app)
    .post("/api/v1/auth/login")
    .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
  const changed = await request(app)
    .post("/api/v1/auth/change-password")
    .set("Authorization", `Bearer ${login.body.data.accessToken}`)
    .send({ currentPassword: ADMIN_PASSWORD, newPassword: ADMIN_NEW_PASSWORD });
  return changed.body.data.accessToken as string;
};

export { app, prisma };
