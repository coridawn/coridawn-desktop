import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Report queries run against the local test database through withTenantTx.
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
    testTimeout: 20000,
    // Lane C adds the reports consistency test; until then there is nothing to run.
    passWithNoTests: true,
  },
});
