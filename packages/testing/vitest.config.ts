import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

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
    exclude: [
      "node_modules/**",
      "src/__tests__/ui-surfaces-dom.test.tsx",
      "src/__tests__/item-picker-surface.test.tsx",
      "src/__tests__/map-corner.test.tsx",
      "src/__tests__/record-datagrid-provider.test.tsx",
    ],
  },
});
