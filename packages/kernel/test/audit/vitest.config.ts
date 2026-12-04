import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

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
        replacement: resolve(
          import.meta.dirname,
          "../../../../node_modules/.pnpm/decimal.js@10.6.0/node_modules/decimal.js",
        ),
      },
    ],
  },
  test: {
    include: ["test/audit/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
