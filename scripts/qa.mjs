import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  appendFileSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import net from "node:net";
import {
  QA_DATABASE,
  QA_ENV_FILE,
  assertQaDatabaseUrl,
  qaCheckoutId,
  readQaSettings,
} from "./qa-target.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const QA_DIR = dirname(QA_ENV_FILE);
const COMPOSE_FILE = resolve(ROOT, "docker-compose.qa.yml");
const CHECKOUT_ID = qaCheckoutId();
const PROJECT = `hisab_qa_${CHECKOUT_ID}`;
const EXPECTED_QA_LABEL = "com.indisoftpro.qa.checkout";
const WORKTREE_PORT_START = 54400;
const WORKTREE_PORT_END = 54999;
const command = process.argv[2];

async function findWorktreePort() {
  const count = WORKTREE_PORT_END - WORKTREE_PORT_START + 1;
  const offset =
    Number.parseInt(
      createHash("sha256").update(CHECKOUT_ID).digest("hex").slice(0, 8),
      16,
    ) % count;
  for (let index = 0; index < count; index += 1) {
    const port = WORKTREE_PORT_START + ((offset + index) % count);
    if (await probePort(port)) return String(port);
  }
  throw new Error(
    `No free QA port is available in ${WORKTREE_PORT_START}-${WORKTREE_PORT_END}. Set QA_PORT in .qa/qa.env to an unused local port.`,
  );
}

async function provisionQaEnv() {
  mkdirSync(QA_DIR, { recursive: true });
  if (existsSync(QA_ENV_FILE)) {
    const settings = readQaSettings();
    if (!settings) {
      throw new Error(
        "The local QA settings do not belong to this checkout or are invalid.",
      );
    }
    if (!/^QA_PORT=/m.test(readFileSync(QA_ENV_FILE, "utf8"))) {
      process.env.QA_PORT = settings.port;
      const currentContainer = ownedContainerId();
      const port = currentContainer ? settings.port : await findWorktreePort();
      appendFileSync(QA_ENV_FILE, `QA_PORT=${port}\n`, { mode: 0o600 });
      process.env.QA_PORT = port;
    }
    if (!settings.sessionSecret) {
      appendFileSync(
        QA_ENV_FILE,
        `QA_SESSION_SECRET=${randomBytes(32).toString("hex")}\n`,
        { mode: 0o600 },
      );
    }
    return;
  }

  const port = await findWorktreePort();
  writeFileSync(
    QA_ENV_FILE,
    `QA_CHECKOUT_ID=${CHECKOUT_ID}\nQA_PORT=${port}\nQA_POSTGRES_PASSWORD=${randomBytes(32).toString("hex")}\nQA_SESSION_SECRET=${randomBytes(32).toString("hex")}\n`,
    { mode: 0o600, flag: "wx" },
  );
}

/**
 * Loads the gitignored local QA settings into this process and switches on QA_MODE, so
 * every guard in packages/db and scripts/env.mjs applies from here on.
 */
async function loadQaEnv({ create = false } = {}) {
  if (create) await provisionQaEnv();
  const settings = readQaSettings();
  if (!settings) {
    throw new Error("Local QA settings are missing; run pnpm qa:up first.");
  }
  process.env.QA_CHECKOUT_ID = settings.checkoutId;
  process.env.QA_PORT = settings.port;
  process.env.QA_POSTGRES_PASSWORD = settings.password;
  if (!settings.sessionSecret) {
    throw new Error(
      "The local QA session secret is missing; run pnpm qa:up again.",
    );
  }
  process.env.QA_SESSION_SECRET = settings.sessionSecret;
  process.env.BETTER_AUTH_SECRET = settings.sessionSecret;
  process.env.QA_MODE = "1";
  process.env.DATABASE_URL = settings.databaseUrl;
  return settings;
}

function run(program, args, { capture = false } = {}) {
  const isPnpm = program === "pnpm";
  const isWindowsPnpm = isPnpm && process.platform === "win32";
  const executable = isWindowsPnpm ? process.env.npm_execpath : program;
  if (isWindowsPnpm && !executable) {
    throw new Error(
      "Run QA commands through pnpm so its executable path is available.",
    );
  }
  const result = spawnSync(executable, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    env: process.env,
  });
  if (result.error) {
    throw new Error(`Could not run ${program}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = capture ? (result.stderr || result.stdout || "").trim() : "";
    throw new Error(
      `${program} exited with status ${result.status}${detail ? `: ${detail}` : ""}`,
    );
  }
  return capture ? result.stdout.trim() : "";
}

function compose(args, { capture = false } = {}) {
  const envFile = QA_ENV_FILE.slice(ROOT.length + 1).replaceAll("\\", "/");
  return run(
    "docker",
    [
      "compose",
      "-p",
      PROJECT,
      "--env-file",
      envFile,
      "-f",
      "docker-compose.qa.yml",
      ...args,
    ],
    { capture },
  );
}

function normalizePath(value) {
  return resolve(value).replaceAll("\\", "/").toLowerCase();
}

function ownedContainerId() {
  const ids = compose(["ps", "--all", "--quiet", "postgres"], {
    capture: true,
  })
    .split(/\r?\n/)
    .filter(Boolean);
  if (ids.length > 1) {
    throw new Error("Multiple QA PostgreSQL containers use the same project.");
  }
  if (ids.length === 0) return null;

  const rawLabels = run(
    "docker",
    ["inspect", "--format", "{{json .Config.Labels}}", ids[0]],
    { capture: true },
  );
  const labels = JSON.parse(rawLabels);
  const workdir = labels["com.docker.compose.project.working_dir"];
  const configFiles = labels["com.docker.compose.project.config_files"] ?? "";
  if (
    labels["com.docker.compose.project"] !== PROJECT ||
    labels[EXPECTED_QA_LABEL] !== CHECKOUT_ID ||
    !workdir ||
    normalizePath(workdir) !== normalizePath(ROOT) ||
    !configFiles
      .split(",")
      .some((file) => normalizePath(file) === normalizePath(COMPOSE_FILE))
  ) {
    throw new Error(
      "Refusing to reuse or stop a QA container created by another checkout.",
    );
  }
  return ids[0];
}

function assertOwnedStorage() {
  const suffix = `${CHECKOUT_ID}`;
  for (const [kind, name, args] of [
    [
      "volume",
      `hisab_qa_${suffix}_postgres_data`,
      ["volume", "inspect", "--format", "{{json .Labels}}"],
    ],
    [
      "network",
      `hisab_qa_${suffix}_network`,
      ["network", "inspect", "--format", "{{json .Labels}}"],
    ],
  ]) {
    const result = spawnSync("docker", [...args, name], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: "pipe",
      env: process.env,
    });
    if (result.status === 0) {
      const labels = JSON.parse(result.stdout.trim());
      if (labels?.[EXPECTED_QA_LABEL] !== CHECKOUT_ID) {
        throw new Error(
          `Refusing to reuse ${kind} "${name}" owned by another checkout.`,
        );
      }
    } else if (result.error) {
      throw new Error(`Could not inspect QA ${kind}: ${result.error.message}`);
    } else if (
      result.stderr &&
      !/(no such (volume|network)|not found)/i.test(result.stderr)
    ) {
      throw new Error(`Could not inspect QA ${kind}: ${result.stderr.trim()}`);
    }
  }
}

async function qaUp() {
  const settings = await loadQaEnv({ create: true });
  const existingContainer = ownedContainerId();
  if (!existingContainer && !(await probePort(Number(settings.port)))) {
    throw new Error(
      `QA port ${settings.port} is already in use. Set QA_PORT in .qa/qa.env to an unused local port, then run pnpm qa:up again.`,
    );
  }
  assertOwnedStorage();
  compose(["up", "--detach", "--wait", "postgres"]);
  if (!ownedContainerId()) {
    throw new Error("QA PostgreSQL did not create its expected container.");
  }
  assertOwnedStorage();
  // The RLS migration grants the app role to this local test role.
  compose([
    "exec",
    "--no-TTY",
    "postgres",
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "hisab_qa",
    "-d",
    "postgres",
    "-c",
    "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'indisoftpro') THEN CREATE ROLE indisoftpro; END IF; END $$",
  ]);
  console.log(
    `QA PostgreSQL is healthy at localhost:${settings.port} (database hisab_qa).`,
  );
}

/**
 * Drops and recreates ONLY this checkout's `hisab_qa` database, inside the container this
 * checkout owns. Safety is proven, not assumed: `loadQaEnv` refuses foreign settings,
 * `assertQaDatabaseUrl` refuses any target outside this checkout's configured QA port, and both
 * `ownedContainerId` and `assertOwnedStorage` (through `qaUp`) refuse a container, volume or
 * network labelled to another checkout. The psql commands run inside that container and name
 * the database literally, so no other database can be reached from here.
 */
async function qaReset() {
  if (process.env.QA_ALLOW_DATABASE_RESET !== "1") {
    throw new Error(
      "Database reset is destructive and was not authorized. Set QA_ALLOW_DATABASE_RESET=1 only after confirming the isolated hisab_qa database may be dropped and recreated.",
    );
  }
  await loadQaEnv();
  assertQaDatabaseUrl(process.env.DATABASE_URL);
  await qaUp();
  console.log(
    `Resetting the QA database "${QA_DATABASE}" in container hisab_qa_${CHECKOUT_ID}_postgres.`,
  );
  compose([
    "exec",
    "--no-TTY",
    "postgres",
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "hisab_qa",
    "-d",
    "postgres",
    "-c",
    "DROP DATABASE IF EXISTS hisab_qa WITH (FORCE)",
  ]);
  compose([
    "exec",
    "--no-TTY",
    "postgres",
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "hisab_qa",
    "-d",
    "postgres",
    "-c",
    "CREATE DATABASE hisab_qa OWNER hisab_qa",
  ]);
  await loadQaEnv();
  run("pnpm", ["--filter", "@indisoftpro/db", "db:migrate"]);
  run(process.execPath, ["packages/db/scripts/migrate-lanes.mjs"]);
  run("pnpm", ["exec", "tsx", "scripts/qa-seed.ts"]);
  console.log("QA database reset, migrated, and global reference data seeded.");
}

async function qaDown() {
  await loadQaEnv();
  const id = ownedContainerId();
  if (!id) {
    console.log("No QA PostgreSQL container exists for this checkout.");
    return;
  }
  assertOwnedStorage();
  compose(["down"]);
  console.log(
    "QA PostgreSQL stopped; its checkout-owned volume was preserved.",
  );
}

function check(name, passed, detail = "") {
  console.log(
    `${passed ? "PASS" : "FAIL"} ${name}${detail ? ` â€” ${detail}` : ""}`,
  );
  return passed;
}

function probePort(port) {
  return new Promise((resolveProbe, rejectProbe) => {
    const server = net.createServer();
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") resolveProbe(false);
      else rejectProbe(error);
    });
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolveProbe(true));
    });
  });
}

async function probeHttp(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    return response.status >= 200 && response.status < 500;
  } catch {
    return false;
  }
}

async function qaDoctor() {
  const settings = await loadQaEnv();
  assertQaDatabaseUrl(process.env.DATABASE_URL);
  const output = [];
  const report = (name, passed, detail = "") => {
    const line = `${passed ? "PASS" : "FAIL"} ${name}${detail ? ` â€” ${detail}` : ""}`;
    output.push(line);
    return check(name, passed, detail);
  };
  let failed = false;
  const record = (name, passed, detail = "") => {
    if (!report(name, passed, detail)) failed = true;
  };

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  record("Node.js", nodeMajor >= 22, process.versions.node);

  try {
    const expectedPnpm = JSON.parse(
      readFileSync(resolve(ROOT, "package.json"), "utf8"),
    ).packageManager;
    const actualPnpm = run("pnpm", ["--version"], { capture: true });
    const expectedVersion = expectedPnpm?.replace(/^pnpm@/, "");
    record("pnpm", actualPnpm === expectedVersion, actualPnpm);
  } catch (error) {
    record(
      "pnpm",
      false,
      error instanceof Error ? error.message : String(error),
    );
  }

  try {
    const dockerVersion = run(
      "docker",
      ["version", "--format", "{{.Server.Version}}"],
      { capture: true },
    );
    record("Docker engine", dockerVersion.length > 0, dockerVersion);
  } catch (error) {
    record(
      "Docker engine",
      false,
      error instanceof Error ? error.message : String(error),
    );
  }

  const containerId = ownedContainerId();
  record("Owned QA container", Boolean(containerId));
  assertOwnedStorage();

  for (const port of [
    3000,
    3001,
    3200,
    3231,
    3300,
    3301,
    Number(settings.port),
  ]) {
    try {
      const free = await probePort(port);
      if (port === Number(settings.port)) {
        record(
          `Port ${port}`,
          !free,
          free ? "expected QA database listener" : "QA listener present",
        );
      } else if (port === 3000 || port === 3001) {
        check(
          `Port ${port}`,
          true,
          free
            ? "free"
            : "in use by a non-QA development service (informational)",
        );
      } else if (port === 3300 || port === 3301) {
        const responsive = await probeHttp(port);
        record(
          `Port ${port}`,
          responsive || free,
          responsive
            ? "production app endpoint responds"
            : free
              ? "free; ready for the QA production app"
              : "in use by a non-responsive service",
        );
      } else {
        record(
          `Port ${port}`,
          free,
          free ? "free" : "in use; QA app/test services need this port",
        );
      }
    } catch (error) {
      record(
        `Port ${port}`,
        false,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  try {
    const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
    const { chromium } = appRequire("@playwright/test");
    const browser = await chromium.launch({ headless: true });
    await browser.close();
    record(
      "Chromium",
      true,
      "Playwright launched and closed headless Chromium",
    );
  } catch (error) {
    record(
      "Chromium",
      false,
      error instanceof Error ? error.message : String(error),
    );
  }

  const dbRequire = createRequire(resolve(ROOT, "packages/db/package.json"));
  const postgres = dbRequire("postgres");
  const sql = postgres(process.env.DATABASE_URL, {
    max: 1,
    connect_timeout: 5,
    idle_timeout: 1,
    onnotice: () => {},
  });
  try {
    const connection = await sql`SELECT current_database() AS database`;
    const database = connection[0]?.database;
    record(
      "QA database connection",
      database === "hisab_qa",
      database ?? "no database name returned",
    );

    const journal = JSON.parse(
      readFileSync(
        resolve(ROOT, "packages/db/drizzle/meta/_journal.json"),
        "utf8",
      ),
    );
    const drizzleTable = await sql`
      SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present
    `;
    let drizzleApplied = 0;
    if (drizzleTable[0]?.present) {
      const rows = await sql`
        SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
      `;
      drizzleApplied = rows[0]?.count ?? 0;
    }
    record(
      "Drizzle migrations",
      drizzleApplied === journal.entries.length,
      `${drizzleApplied}/${journal.entries.length} applied`,
    );

    const laneMigrations = readdirSync(
      resolve(ROOT, "packages/db/migrations"),
    ).filter((file) => file.endsWith(".sql")).length;
    const laneTable = await sql`
      SELECT to_regclass('public.lane_migration') IS NOT NULL AS present
    `;
    let laneApplied = 0;
    if (laneTable[0]?.present) {
      const rows = await sql`
        SELECT count(*)::int AS count FROM lane_migration
      `;
      laneApplied = rows[0]?.count ?? 0;
    }
    record(
      "Lane migrations",
      laneApplied === laneMigrations,
      `${laneApplied}/${laneMigrations} applied`,
    );

    const rlsRows = await sql`
      SELECT n.nspname AS schema_name, c.relname AS table_name,
             c.relrowsecurity AS rls_enabled,
             c.relforcerowsecurity AS rls_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND EXISTS (
          SELECT 1
          FROM information_schema.columns col
          WHERE col.table_schema = n.nspname
            AND col.table_name = c.relname
            AND col.column_name = 'company_id'
        )
      ORDER BY c.relname
    `;
    const unprotected = rlsRows
      .filter((row) => !row.rls_enabled || !row.rls_forced)
      .map((row) => row.table_name);
    record(
      "Company-table RLS",
      rlsRows.length > 0 && unprotected.length === 0,
      `${rlsRows.length} company tables; ${unprotected.length} without ENABLE + FORCE RLS${unprotected.length ? `: ${unprotected.join(", ")}` : ""}`,
    );
  } catch (error) {
    record(
      "QA database checks",
      false,
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    await sql.end();
  }

  const evidenceDir = resolve(ROOT, "docs/QA/evidence/phase-0");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(
    resolve(evidenceDir, "qa-doctor.txt"),
    `${new Date().toISOString()}\n${output.join("\n")}\n`,
  );
  console.log(`Doctor output saved to docs/QA/evidence/phase-0/qa-doctor.txt`);
  if (failed) process.exitCode = 1;
}

const handlers = {
  up: qaUp,
  reset: qaReset,
  down: qaDown,
  doctor: qaDoctor,
};

if (!(command in handlers)) {
  throw new Error("Usage: node scripts/qa.mjs <up|reset|down|doctor>");
}

await handlers[command]();
