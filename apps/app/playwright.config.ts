import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

process.env.QA_MODE = "1";
applyQaTestTarget();

const jobRunnerSecret =
  process.env.E2E_JOB_RUNNER_SECRET ?? randomBytes(32).toString("hex");
process.env.E2E_JOB_RUNNER_SECRET = jobRunnerSecret;

// Keep browser tests on the isolated production-build ports, away from developer servers.
const appPort = process.env.E2E_APP_PORT ?? "3300";
const accountsPort = process.env.E2E_ACCOUNTS_PORT ?? "3301";
process.env.E2E_APP_URL = `http://localhost:${appPort}`;
process.env.E2E_ACCOUNTS_URL = `http://localhost:${accountsPort}`;
process.env.APP_URL = process.env.E2E_APP_URL;
process.env.ACCOUNTS_URL = process.env.E2E_ACCOUNTS_URL;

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
  reporter: "line",
  use: {
    trace: "retain-on-failure",
    navigationTimeout: 60_000,
    baseURL: process.env.E2E_APP_URL,
  },
  projects: process.env.CI
    ? [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }]
    : [
        { name: "chromium", use: { ...devices["Desktop Chrome"] } },
        { name: "firefox", use: { ...devices["Desktop Firefox"] } },
        { name: "webkit", use: { ...devices["Desktop Safari"] } },
      ],
  webServer: [
    {
      command: `pnpm exec next start --port ${appPort}`,
      url: `${process.env.E2E_APP_URL}/api/auth/get-session`,
      env: {
        ACCOUNTS_URL: process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301",
        APP_URL: process.env.E2E_APP_URL ?? "http://localhost:3300",
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        JOB_RUNNER_SECRET: jobRunnerSecret,
        QA_MODE: "1",
        AI_PROVIDER_KILL_SWITCH: process.env.E2E_LIVE_AI
          ? (process.env.AI_PROVIDER_KILL_SWITCH ?? "")
          : "1",
        QA_PORT: process.env.QA_PORT ?? "54340",
        QA_SESSION_SECRET: process.env.QA_SESSION_SECRET ?? "",
        ...(process.env.NEXT_DIST_DIR
          ? { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR }
          : {}),
        ...(process.platform === "win32"
          ? { NODE_OPTIONS: "--use-system-ca" }
          : {}),
        ...(process.env.GEMINI_API_KEY
          ? { GEMINI_API_KEY: process.env.GEMINI_API_KEY }
          : {}),
        ...(process.env.GEMINI_MODEL
          ? { GEMINI_MODEL: process.env.GEMINI_MODEL }
          : {}),
        ...(process.env.NVIDIA_API_KEY
          ? { NVIDIA_API_KEY: process.env.NVIDIA_API_KEY }
          : {}),
        ...(process.env.OPENROUTER_API_KEY
          ? { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY }
          : {}),
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @coridawn/accounts exec next start --port ${accountsPort}`,
      url: process.env.E2E_ACCOUNTS_URL,
      env: {
        ACCOUNTS_URL: process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301",
        APP_URL: process.env.E2E_APP_URL ?? "http://localhost:3300",
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        QA_MODE: "1",
        AI_PROVIDER_KILL_SWITCH: process.env.E2E_LIVE_AI
          ? (process.env.AI_PROVIDER_KILL_SWITCH ?? "")
          : "1",
        QA_PORT: process.env.QA_PORT ?? "54340",
        QA_SESSION_SECRET: process.env.QA_SESSION_SECRET ?? "",
        ...(process.env.NEXT_DIST_DIR
          ? { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR }
          : {}),
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
