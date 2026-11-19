#!/usr/bin/env node
/**
 * `pnpm ui:build` — builds both Next.js apps (`@indisoftpro/app` and `@indisoftpro/accounts`)
 * for production using this worktree's isolated QA database and UI ports (3400/3401).
 * Never uses `next dev`.
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyQaTestTarget,
  readQaSettings,
  DEFAULT_QA_PORT,
} from "./qa-target.mjs";

const QA_PORT = readQaSettings()?.port ?? DEFAULT_QA_PORT;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

process.env.QA_MODE = "1";
if (applyQaTestTarget() === "none") {
  throw new Error(
    'No QA database is configured. Run "pnpm qa:up" before "pnpm ui:build".',
  );
}

const appPort = process.env.UI_APP_PORT ?? "3400";
const accountsPort = process.env.UI_ACCOUNTS_PORT ?? "3401";

const env = {
  ...process.env,
  QA_MODE: "1",
  ENABLE_DEV_UI: "1",
  UI_APP_PORT: appPort,
  UI_ACCOUNTS_PORT: accountsPort,
  E2E_APP_PORT: appPort,
  E2E_ACCOUNTS_PORT: accountsPort,
  APP_URL: `http://localhost:${appPort}`,
  ACCOUNTS_URL: `http://localhost:${accountsPort}`,
  NEXT_PUBLIC_APP_URL: `http://localhost:${appPort}`,
  NEXT_PUBLIC_ACCOUNTS_URL: `http://localhost:${accountsPort}`,
  NODE_OPTIONS: "--max-old-space-size=4096",
  RAYON_NUM_THREADS: "4",
};

console.log(
  `[ui:build] Building production apps on ports ${appPort}/${accountsPort} against database localhost:${QA_PORT}/hisab_qa...`,
);

const isWin = process.platform === "win32";
const result = spawnSync(
  isWin ? "pnpm.cmd" : "pnpm",
  [
    "exec",
    "turbo",
    "run",
    "build",
    "--env-mode=loose",
    "--concurrency=1",
    "--filter=@indisoftpro/app",
    "--filter=@indisoftpro/accounts",
  ],
  {
    cwd: ROOT,
    stdio: "inherit",
    shell: isWin,
    env,
  },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(
  `[ui:build] Production build complete (app: ${appPort}, accounts: ${accountsPort}, db: ${QA_PORT}).`,
);
