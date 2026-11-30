import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { applyQaTestTarget } from "../../scripts/qa-target.mjs";

process.env.QA_MODE = "1";
applyQaTestTarget();

const appPort = process.env.E2E_CROSS_APP_PORT ?? "3302";
const accountsPort = process.env.E2E_CROSS_ACCOUNTS_PORT ?? "3303";
const appUrl = `http://app.localtest.me:${appPort}`;
const accountsUrl = `http://accounts.localtest.me:${accountsPort}`;
const secret =
  process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.length >= 32
    ? process.env.BETTER_AUTH_SECRET
    : randomBytes(32).toString("hex");

process.env.E2E_CROSS_APP_URL = appUrl;
process.env.E2E_CROSS_ACCOUNTS_URL = accountsUrl;
process.env.APP_URL = appUrl;
process.env.ACCOUNTS_URL = accountsUrl;

export default defineConfig({
  testDir: "./e2e-cross-subdomain",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  reporter: "line",
  use: {
    trace: "retain-on-failure",
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: [
            "--host-resolver-rules=MAP *.localtest.me 127.0.0.1,MAP localtest.me 127.0.0.1",
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: `pnpm exec next start --port ${appPort}`,
      url: `http://127.0.0.1:${appPort}/api/health`,
      env: {
        ROOT_DOMAIN: "localtest.me",
        COOKIE_DOMAIN: "localtest.me",
        URL_SCHEME: "http",
        ACCOUNTS_URL: accountsUrl,
        APP_URL: appUrl,
        ACCOUNTS_ORIGIN: accountsUrl,
        APP_ORIGIN: appUrl,
        BETTER_AUTH_SECRET: secret,
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        QA_MODE: "1",
        QA_PORT: process.env.QA_PORT ?? "54340",
        QA_SESSION_SECRET: process.env.QA_SESSION_SECRET ?? "",
        SIGNUP_MODE: "open",
        ...(process.env.NEXT_DIST_DIR
          ? { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR }
          : {}),
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @indisoftpro/accounts exec next start --port ${accountsPort}`,
      url: `http://127.0.0.1:${accountsPort}/api/health`,
      env: {
        ROOT_DOMAIN: "localtest.me",
        COOKIE_DOMAIN: "localtest.me",
        URL_SCHEME: "http",
        ACCOUNTS_URL: accountsUrl,
        APP_URL: appUrl,
        ACCOUNTS_ORIGIN: accountsUrl,
        APP_ORIGIN: appUrl,
        BETTER_AUTH_SECRET: secret,
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        QA_MODE: "1",
        QA_PORT: process.env.QA_PORT ?? "54340",
        QA_SESSION_SECRET: process.env.QA_SESSION_SECRET ?? "",
        SIGNUP_MODE: "open",
        ...(process.env.NEXT_DIST_DIR
          ? { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR }
          : {}),
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
