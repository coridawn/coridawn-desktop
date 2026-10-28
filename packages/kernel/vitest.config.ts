import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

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

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 120000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
});
