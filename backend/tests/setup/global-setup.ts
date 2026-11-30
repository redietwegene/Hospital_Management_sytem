import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

// Applies all migrations to the test database once before the test run.
export default function setup() {
  const testEnv = existsSync(".env.test") ? parse(readFileSync(".env.test")) : {};
  if (!testEnv.DATABASE_URL?.includes("test")) {
    throw new Error("Refusing to run: the .env.test DATABASE_URL must point at a database whose name contains 'test'");
  }
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: testEnv.DATABASE_URL } });
}
