import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const decimalDir = realpathSync(
  resolve(import.meta.dirname, "../../node_modules/decimal.js"),
);

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    "postgresql://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
}

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@coridawn/db",
        replacement: resolve(import.meta.dirname, "../../../db/src/index.ts"),
      },
      {
        find: "@coridawn/tax",
        replacement: resolve(import.meta.dirname, "../../../tax/src/index.ts"),
      },
      {
        find: "@coridawn/kernel",
        replacement: resolve(
          import.meta.dirname,
          "../../../kernel/src/index.ts",
        ),
      },
      {
        find: /^@coridawn\/contracts$/,
        replacement: resolve(
          import.meta.dirname,
          "../../../contracts/src/index.ts",
        ),
      },
      {
        find: /^@coridawn\/contracts\/money$/,
        replacement: resolve(
          import.meta.dirname,
          "../../../contracts/src/money.ts",
        ),
      },
      {
        find: "@coridawn/i18n",
        replacement: resolve(import.meta.dirname, "../../../i18n/src/index.ts"),
      },
      {
        find: "@coridawn/importers",
        replacement: resolve(
          import.meta.dirname,
          "../../../importers/src/index.ts",
        ),
      },
      {
        find: "@coridawn/validation",
        replacement: resolve(
          import.meta.dirname,
          "../../../validation/src/index.ts",
        ),
      },
      {
        find: "decimal.js",
        replacement: decimalDir,
      },
    ],
  },
  test: {
    include: ["test/audit/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
