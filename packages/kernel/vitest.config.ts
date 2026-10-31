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
    "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
}

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@indisoftpro/db",
        replacement: resolve(import.meta.dirname, "../db/src/index.ts"),
      },
      {
        find: "@indisoftpro/tax",
        replacement: resolve(import.meta.dirname, "../tax/src/index.ts"),
      },
      {
        find: "@indisoftpro/kernel",
        replacement: resolve(import.meta.dirname, "src/index.ts"),
      },
      {
        find: /^drizzle-orm\/(.*)$/,
        replacement: `${resolve(
          import.meta.dirname,
          "../../node_modules/.pnpm/drizzle-orm@0.45.4_gel@2.2.1_kysely@0.29.7_postgres@3.4.9/node_modules/drizzle-orm",
        )}/$1`,
      },
      {
        find: "drizzle-orm",
        replacement: resolve(
          import.meta.dirname,
          "../../node_modules/.pnpm/drizzle-orm@0.45.4_gel@2.2.1_kysely@0.29.7_postgres@3.4.9/node_modules/drizzle-orm",
        ),
      },
      {
        find: "decimal.js",
        replacement: resolve(
          import.meta.dirname,
          "../../node_modules/.pnpm/decimal.js@10.6.0/node_modules/decimal.js",
        ),
      },
      {
        find: "zod",
        replacement: resolve(
          import.meta.dirname,
          "../../node_modules/.pnpm/zod@3.25.76/node_modules/zod",
        ),
      },
      {
        find: "postgres",
        replacement: resolve(
          import.meta.dirname,
          "../../node_modules/.pnpm/postgres@3.4.9/node_modules/postgres",
        ),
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
