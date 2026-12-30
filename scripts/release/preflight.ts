import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());

export interface PreflightCheck {
  name: string;
  ok: boolean;
  detail: string;
}

function getLatestRepoMigrationName(): string | null {
  const dir = resolve(ROOT, "packages/db/migrations");
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return files[files.length - 1] ?? null;
}

function checkTargetDbLatestMigration(): PreflightCheck {
  const latestRepo = getLatestRepoMigrationName();
  if (!latestRepo) {
    return {
      name: "latest-migration-applied",
      ok: false,
      detail: "No SQL migrations found in packages/db/migrations",
    };
  }
  const dbUrl =
    process.env.DATABASE_URL_DIRECT?.trim() || process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    return {
      name: "latest-migration-applied",
      ok: false,
      detail: `DATABASE_URL / DATABASE_URL_DIRECT not set; cannot confirm ${latestRepo} is applied`,
    };
  }
  const probeScript = [
    'import postgres from "postgres";',
    "const url = process.env.DATABASE_URL_DIRECT?.trim() || process.env.DATABASE_URL?.trim();",
    "const sql = postgres(url, { max: 1, connect_timeout: 5 });",
    "try {",
    "  const rows = await sql`SELECT name FROM lane_migration ORDER BY name DESC LIMIT 1`;",
    '  console.log(rows[0]?.name ?? "");',
    "} finally {",
    "  await sql.end();",
    "}",
  ].join("\n");
  const res = spawnSync("node", ["--input-type=module", "-e", probeScript], {
    cwd: ROOT,
    env: process.env,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    return {
      name: "latest-migration-applied",
      ok: false,
      detail: `Failed querying lane_migration (exit ${res.status ?? 1})`,
    };
  }
  const appliedLatest = (res.stdout ?? "").trim();
  const ok = appliedLatest >= latestRepo;
  return {
    name: "latest-migration-applied",
    ok,
    detail: ok
      ? `Target DB lane_migration head is ${appliedLatest} (matches repo ${latestRepo})`
      : `Target DB lane_migration head is ${appliedLatest || "none"}, behind repo latest ${latestRepo}`,
  };
}

function runStep(
  name: string,
  cmd: string,
  args: string[],
  extraEnv?: Record<string, string>,
): PreflightCheck {
  console.log(`\n[preflight] Checking ${name}: ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return {
    name,
    ok: res.status === 0,
    detail: res.status === 0 ? "PASS" : `FAILED (exit ${res.status ?? 1})`,
  };
}

export function runPreflight(): { ok: boolean; checks: PreflightCheck[] } {
  const checks: PreflightCheck[] = [];

  // 1. Clean working tree
  const statusRes = spawnSync("git", ["status", "--porcelain"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const dirtyLines = (statusRes.stdout ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  checks.push({
    name: "git-clean-tree",
    ok: statusRes.status === 0 && dirtyLines.length === 0,
    detail:
      dirtyLines.length === 0
        ? "Clean git working tree"
        : `Dirty working tree (${dirtyLines.length} paths): ${dirtyLines.slice(0, 5).join(", ")}`,
  });

  // 2. Dry-run report present
  const dryRunPath = resolve(ROOT, "docs/release/DRY-RUN-REPORT.md");
  const hasDryRun =
    existsSync(dryRunPath) &&
    readFileSync(dryRunPath, "utf8").trim().length > 100;
  checks.push({
    name: "dry-run-report",
    ok: hasDryRun,
    detail: hasDryRun
      ? "docs/release/DRY-RUN-REPORT.md present"
      : "MISSING docs/release/DRY-RUN-REPORT.md",
  });

  // 3. Owner backup confirmation present (agent must never create this file)
  const backupPath = resolve(ROOT, "docs/release/BACKUP-CONFIRMED.txt");
  const backupText = existsSync(backupPath)
    ? readFileSync(backupPath, "utf8").trim()
    : "";
  const hasBackup = backupText.length >= 10;
  checks.push({
    name: "backup-confirmed",
    ok: hasBackup,
    detail: hasBackup
      ? `docs/release/BACKUP-CONFIRMED.txt confirmed (${backupText.split(/\r?\n/)[0]})`
      : "MISSING docs/release/BACKUP-CONFIRMED.txt (owner must record backup id and timestamp)",
  });

  // 4. Target database has the latest repo migration applied
  checks.push(checkTargetDbLatestMigration());

  // Fail fast before heavy suites if docs/tree gates fail? Run code gates too unless --meta-only is set.
  const metaOnly = process.argv.includes("--meta-only");
  if (!metaOnly) {
    checks.push(runStep("typecheck", "pnpm", ["typecheck"]));
    checks.push(runStep("lint", "pnpm", ["lint"]));
    checks.push(runStep("verify:rls", "pnpm", ["verify:rls"]));
    checks.push(
      runStep("verify:schema-drift", "pnpm", ["verify:schema-drift"]),
    );
    checks.push(runStep("verify:parity", "pnpm", ["verify:parity"]));
    checks.push(runStep("verify:invariants", "pnpm", ["verify:invariants"]));
    checks.push(
      runStep("test:db", "pnpm", ["test:db"], { CORIDAWN_REQUIRE_DB: "1" }),
    );
    checks.push(
      runStep("release-smoke", "pnpm", [
        "--filter",
        "@coridawn/app",
        "exec",
        "playwright",
        "test",
        "e2e/release-smoke.spec.ts",
        "--project=chromium",
      ]),
    );
  }

  const allOk = checks.every((c) => c.ok);
  return { ok: allOk, checks };
}

if (
  import.meta.url === `file://${resolve(process.argv[1] ?? "")}` ||
  process.argv[1]?.endsWith("preflight.ts")
) {
  const { ok, checks } = runPreflight();
  console.log("\n=== Release Preflight Summary ===");
  for (const c of checks) {
    console.log(`  [${c.ok ? "PASS" : "FAIL"}] ${c.name}: ${c.detail}`);
  }
  if (!ok) {
    process.exit(1);
  }
}
