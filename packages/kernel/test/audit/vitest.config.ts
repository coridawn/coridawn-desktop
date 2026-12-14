import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const decimalDir = realpathSync(
  resolve(import.meta.dirname, "../../node_modules/decimal.js"),
);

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
        replacement: resolve(import.meta.dirname, "../../src/index.ts"),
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
