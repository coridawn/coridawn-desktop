import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Contracts are interfaces plus no-op implementations; a lane adds its tests
    // when it replaces a no-op, and an empty package must not fail the gate.
    passWithNoTests: true,
  },
});
