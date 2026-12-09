#!/usr/bin/env node
/**
 * Runs all test suites with CORIDAWN_REQUIRE_DB=1 against the canonical test database
 * (localhost:54330/indisoftpro_test). Any DB-gated test MUST fail if Postgres is unreachable.
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_TEST_DB_URL =
  process.env.DATABASE_URL?.trim() ||
  "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";

const env = {
  ...process.env,
  CORIDAWN_REQUIRE_DB: "1",
  DATABASE_URL: CANONICAL_TEST_DB_URL,
  QA_MODE: "0",
};
delete env.QA_PORT;

const extraArgs = process.argv.slice(2);
const cmdArgs = extraArgs.length > 0 ? extraArgs : ["test"];

const res = spawnSync("pnpm", cmdArgs, {
  cwd: ROOT,
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

process.exit(res.status ?? 1);
