import { defineConfig, devices } from "@playwright/test";

// Runs against production builds: `pnpm build` first.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // One worker: two production Next servers plus several Chromium workers
  // starve each other on a laptop and every goto times out. The suite is short
  // enough to run serially in about twenty seconds.
  workers: 1,
  // A cold production server can take longer than the 30s default to serve the
  // first page; that is startup cost, not a defect.
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { trace: "retain-on-failure", navigationTimeout: 60_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm start",
      url: "http://localhost:3000",
      env: { ENABLE_DEV_UI: "1" },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm --filter @indisoftpro/accounts start",
      url: "http://localhost:3001",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
