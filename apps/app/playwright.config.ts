import { defineConfig, devices } from "@playwright/test";

// Runs against production builds: `pnpm build` first.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { trace: "retain-on-failure" },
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
