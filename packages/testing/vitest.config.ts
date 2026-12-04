import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@coridawn\/contracts$/,
        replacement: resolve(import.meta.dirname, "../contracts/src/index.ts"),
      },
      {
        find: /^@coridawn\/contracts\/money$/,
        replacement: resolve(import.meta.dirname, "../contracts/src/money.ts"),
      },
    ],
  },
  test: {
    environment: "node",
    testTimeout: 30_000,
  },
});
