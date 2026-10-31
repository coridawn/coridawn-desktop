import { defineConfig, devices } from "@playwright/test";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

applyQaTestTarget();

const appPort = process.env.E2E_APP_PORT ?? "3300";
const accountsPort = process.env.E2E_ACCOUNTS_PORT ?? "3301";
process.env.E2E_APP_URL = `http://localhost:${appPort}`;
process.env.E2E_ACCOUNTS_URL = `http://localhost:${accountsPort}`;
process.env.APP_URL = process.env.E2E_APP_URL;
process.env.ACCOUNTS_URL = process.env.E2E_ACCOUNTS_URL;

export default defineConfig({
  testDir: "./src/__tests__/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: process.env.E2E_ACCOUNTS_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @indisoftpro/app exec next start --port ${appPort}`,
      url: `${process.env.E2E_APP_URL}/api/auth/get-session`,
      env: {
        ACCOUNTS_URL: process.env.E2E_ACCOUNTS_URL,
        APP_URL: process.env.E2E_APP_URL,
        ENABLE_DEV_UI: "1",
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `pnpm exec next start --port ${accountsPort}`,
      url: process.env.E2E_ACCOUNTS_URL,
      env: {
        ACCOUNTS_URL: process.env.E2E_ACCOUNTS_URL,
        APP_URL: process.env.E2E_APP_URL,
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
