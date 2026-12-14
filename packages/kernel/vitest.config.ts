import { defineConfig } from "vitest/config";
import { existsSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

const drizzleDir = realpathSync(
  resolve(import.meta.dirname, "node_modules/drizzle-orm"),
);
const decimalDir = realpathSync(
  resolve(import.meta.dirname, "node_modules/decimal.js"),
);
const zodDir = realpathSync(resolve(import.meta.dirname, "node_modules/zod"));
const postgresDir = realpathSync(
  resolve(import.meta.dirname, "../db/node_modules/postgres"),
);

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

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@coridawn/db",
        replacement: resolve(import.meta.dirname, "../db/src/index.ts"),
      },
      {
        find: "@coridawn/tax",
        replacement: resolve(import.meta.dirname, "../tax/src/index.ts"),
      },
      {
        find: "@coridawn/kernel",
        replacement: resolve(import.meta.dirname, "src/index.ts"),
      },
      {
        find: /^drizzle-orm\/(.*)$/,
        replacement: `${drizzleDir}/$1`,
      },
      {
        find: "drizzle-orm",
        replacement: drizzleDir,
      },
      {
        find: "decimal.js",
        replacement: decimalDir,
      },
      {
        find: "zod",
        replacement: zodDir,
      },
      {
        find: "postgres",
        replacement: postgresDir,
      },
    ],
  },
  test: {
    include: ["src/__tests__/**/*.test.ts"],
    environment: "node",
    testTimeout: 120000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
});
