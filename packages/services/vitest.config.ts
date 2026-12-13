import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

if (process.env.QA_MODE === "1") {
  applyQaTestTarget();
}

if (!process.env.DATABASE_URL) {
  const rootEnv = resolve(import.meta.dirname, "../../.env");
  if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(rootEnv);
  }
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
}

// Guarantee unit/integration tests never bill live GCP Vertex AI unless explicitly opted in.
if (!process.env.VITEST_LIVE_AI) {
  process.env.AI_PROVIDER_KILL_SWITCH = "1";
}

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["test/audit/**"],
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 30000,
    passWithNoTests: true,
  },
});
