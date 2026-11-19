import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

// A provisioned QA checkout always tests against its own hisab_qa database, never the
// shared development one. An explicit DATABASE_URL still wins.
applyQaTestTarget();

if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) {
  const rootEnv = resolve(import.meta.dirname, "../../.env");
  if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(rootEnv);
  }
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    "postgresql://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
}

// Test-only fallback so `vitest` stays hermetic without weakening src/config.ts in production.
if (!process.env.BETTER_AUTH_SECRET) {
  process.env.BETTER_AUTH_SECRET =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
}

export default defineConfig({
  test: {
    environment: "node",
  },
});
