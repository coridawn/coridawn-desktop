import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@indisoftpro/contracts",
        replacement: resolve(import.meta.dirname, "../contracts/src/index.ts"),
      },
    ],
  },
  test: {
    environment: "node",
    testTimeout: 30_000,
  },
});
