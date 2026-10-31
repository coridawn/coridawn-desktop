import { defineConfig, devices } from "@playwright/test";

// Own ports, so a `next dev` left running from another checkout on 3000/3001
// cannot be mistaken for the build under test.
const appPort = process.env.E2E_APP_PORT ?? "3200";
const accountsPort = process.env.E2E_ACCOUNTS_PORT ?? "3231";
process.env.E2E_APP_URL = `http://localhost:${appPort}`;
process.env.E2E_ACCOUNTS_URL = `http://localhost:${accountsPort}`;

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
  use: {
    trace: "retain-on-failure",
    navigationTimeout: 60_000,
    baseURL: process.env.E2E_APP_URL,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `pnpm exec next start --port ${appPort}`,
      url: process.env.E2E_APP_URL,
      env: { ENABLE_DEV_UI: "1" },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @indisoftpro/accounts exec next start --port ${accountsPort}`,
      url: process.env.E2E_ACCOUNTS_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
