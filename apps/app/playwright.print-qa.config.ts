import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /print-and-forms-visual\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: process.env.PRINT_QA_BASE_URL ?? "http://localhost:3000",
    headless: true,
    ...devices["Desktop Chrome"],
  },
});
