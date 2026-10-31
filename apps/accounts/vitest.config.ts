import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

// A provisioned QA checkout always tests against its own hisab_qa database, never the
// shared development one. An explicit DATABASE_URL still wins.
applyQaTestTarget();

if (!process.env.DATABASE_URL) {
  const rootEnv = resolve(import.meta.dirname, "../../.env");
  if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(rootEnv);
  }
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    "postgresql://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
    exclude: ["src/__tests__/e2e/**"],
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
});
