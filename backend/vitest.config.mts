import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { defineConfig } from "vitest/config";

// Integration tests run against the database in .env.test. Without that file only unit tests run.
const testEnv = existsSync(".env.test") ? parse(readFileSync(".env.test")) : {};
const hasTestDatabase = Boolean(testEnv.DATABASE_URL);

export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://unused:unused@localhost:5432/unused",
      JWT_ACCESS_SECRET: "unit-test-secret-unit-test-secret-1234",
      ...testEnv,
      HAS_TEST_DATABASE: hasTestDatabase ? "true" : "false",
    },
    globalSetup: hasTestDatabase ? ["tests/setup/global-setup.ts"] : [],
    include: ["tests/**/*.test.ts"],
    // Integration test files share one database.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
