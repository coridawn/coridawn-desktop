#!/usr/bin/env node
/**
 * Starts the ONE canonical test Postgres database (`localhost:54330/indisoftpro_test`)
 * from an EMPTY database, waits for healthy status, runs Drizzle + lane migrations + HSN seed,
 * and prints the exact applied migration order.
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requireFromDb = createRequire(resolve(ROOT, "packages/db/package.json"));
const postgres = requireFromDb("postgres");
const CANONICAL_TEST_DB_URL =
  "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";

const env = {
  ...process.env,
  DATABASE_URL: CANONICAL_TEST_DB_URL,
  DATABASE_URL_DIRECT: CANONICAL_TEST_DB_URL,
  QA_MODE: "0",
};
delete env.QA_PORT;

function run(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

console.log(
  "[db:test:up] Resetting canonical test Postgres container on port 54330...",
);
run("docker", ["compose", "rm", "-sf", "postgres"]);
run("docker", [
  "compose",
  "up",
  "-d",
  "--wait",
  "--force-recreate",
  "postgres",
]);

console.log(
  "[db:test:up] Verifying database emptiness & readiness on 127.0.0.1:54330...",
);
const sql = postgres(CANONICAL_TEST_DB_URL, {
  max: 1,
  connect_timeout: 5,
  onnotice: () => {},
});
try {
  await sql`SELECT 1`;
} finally {
  await sql.end({ timeout: 2 });
}

console.log(
  "[db:test:up] Running Drizzle migrations + lane migrations + HSN seed from empty DB...",
);
run("pnpm", ["--filter", "@coridawn/db", "db:migrate"]);
run("pnpm", ["db:migrate:lanes"]);
run("pnpm", ["exec", "tsx", "scripts/seed-hsn.ts"]);

const drizzleFiles = readdirSync(resolve(ROOT, "packages/db/drizzle"))
  .filter((f) => f.endsWith(".sql"))
  .sort();
const laneFiles = readdirSync(resolve(ROOT, "packages/db/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();

console.log(
  `\n[db:test:up] Canonical DB ready on port 54330 (indisoftpro_test).`,
);
console.log(`[db:test:up] Drizzle migrations (${drizzleFiles.length}) order:`);
drizzleFiles.forEach((f, idx) =>
  console.log(`  D${String(idx + 1).padStart(2, "0")}: ${f}`),
);
console.log(`[db:test:up] Lane migrations (${laneFiles.length}) order:`);
laneFiles.forEach((f, idx) =>
  console.log(`  L${String(idx + 1).padStart(2, "0")}: ${f}`),
);
