import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { databaseUrl } from "./env.mjs";
import { ROOT } from "./qa-target.mjs";

const require = createRequire(resolve(ROOT, "packages/db/package.json"));
const postgres = require("postgres");

interface CheckRow {
  check: string;
  pass: boolean;
  detail: string;
}

async function run() {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  const results: CheckRow[] = [];

  try {
    const [{ db }] = await sql<
      { db: string }[]
    >`SELECT current_database() AS db`;
    results.push({
      check: "Database connection",
      pass: Boolean(db),
      detail: db,
    });

    // 1. Drizzle + Lane migrations
    const journalPath = resolve(ROOT, "packages/db/drizzle/meta/_journal.json");
    if (existsSync(journalPath)) {
      const journal = JSON.parse(readFileSync(journalPath, "utf8"));
      const [{ present }] = await sql`
        SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present
      `;
      let applied = 0;
      if (present) {
        const [{ count }] =
          await sql`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`;
        applied = count as number;
      }
      results.push({
        check: "Drizzle migrations",
        pass: applied === journal.entries.length,
        detail: `${applied}/${journal.entries.length} applied`,
      });
    }

    const laneFiles = readdirSync(
      resolve(ROOT, "packages/db/migrations"),
    ).filter((f) => f.endsWith(".sql"));
    const [{ lanePresent }] = await sql`
      SELECT to_regclass('public.lane_migration') IS NOT NULL AS "lanePresent"
    `;
    let laneApplied = 0;
    if (lanePresent) {
      const [{ count }] =
        await sql`SELECT count(*)::int AS count FROM lane_migration`;
      laneApplied = count as number;
    }
    results.push({
      check: "Lane migrations",
      pass: laneApplied === laneFiles.length,
      detail: `${laneApplied}/${laneFiles.length} applied`,
    });

    // 2. RLS ENABLE + FORCE + policies on every company_id table
    const rlsMissing = await sql`
      SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'company_id'
        )
        AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)
      ORDER BY c.relname
    `;
    const rlsNoPolicy = await sql`
      SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND c.relrowsecurity
        AND NOT EXISTS (
          SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname
        )
      ORDER BY c.relname
    `;
    results.push({
      check: "Company-table RLS (ENABLE + FORCE)",
      pass: rlsMissing.length === 0 && rlsNoPolicy.length === 0,
      detail: `missing_rls=${rlsMissing.length}, missing_policy=${rlsNoPolicy.length}`,
    });

    // 3. Unvalidated constraints
    const unvalidated = await sql`
      SELECT conrelid::regclass::text AS table_name, conname
      FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND NOT convalidated
    `;
    results.push({
      check: "Constraint validation",
      pass: unvalidated.length === 0,
      detail:
        unvalidated.length === 0
          ? "all constraints validated"
          : `${unvalidated.length} invalid`,
    });

    // 4. Core FK index coverage
    const fkRows = await sql`
      SELECT tc.table_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    `;
    const idxRows = await sql`
      SELECT t.relname AS table_name,
             array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) AS cols
      FROM pg_class t
      JOIN pg_index ix ON t.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
      WHERE n.nspname = 'public' AND t.relkind = 'r'
      GROUP BY t.relname, ix.indexrelid, ix.indkey
    `;
    const hotTables = new Set([
      "voucher",
      "voucher_line",
      "voucher_tax_line",
      "voucher_stock_line",
      "bill_allocation",
      "stock_movement",
      "audit_log",
      "session",
      "auth_account",
      "cost_centre_allocation",
    ]);
    const unindexedHotFks: string[] = [];
    for (const fk of fkRows) {
      if (!hotTables.has(fk.table_name as string)) continue;
      const ok = idxRows.some(
        (idx) =>
          idx.table_name === fk.table_name &&
          Array.isArray(idx.cols) &&
          (idx.cols[0] === fk.column_name ||
            (idx.cols[0] === "company_id" && idx.cols[1] === fk.column_name)),
      );
      if (!ok) unindexedHotFks.push(`${fk.table_name}.${fk.column_name}`);
    }
    results.push({
      check: "Hot-table FK index coverage",
      pass: unindexedHotFks.length === 0,
      detail:
        unindexedHotFks.length === 0
          ? "0 unindexed hot FKs"
          : `${unindexedHotFks.length} missing: ${unindexedHotFks.join(", ")}`,
    });

    // 5. Required accounting & lock triggers
    const requiredTriggers = [
      "trg_protect_posted_voucher",
      "trg_enforce_posted_voucher_balanced_hdr",
      "trg_enforce_posted_voucher_balanced_line",
      "trg_protect_posted_voucher_line",
      "trg_protect_system_ledger",
      "trg_enforce_period_lock",
    ];
    const trgRows = await sql`
      SELECT DISTINCT t.tgname, t.tgenabled
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND NOT t.tgisinternal
    `;
    const activeTriggers = new Set(
      trgRows.filter((r) => r.tgenabled !== "D").map((r) => r.tgname as string),
    );
    const missingTriggers = requiredTriggers.filter(
      (t) => !activeTriggers.has(t),
    );
    results.push({
      check: "Accounting invariant triggers",
      pass: missingTriggers.length === 0,
      detail:
        missingTriggers.length === 0
          ? `${requiredTriggers.length}/${requiredTriggers.length} active`
          : `missing/disabled: ${missingTriggers.join(", ")}`,
    });

    console.table(results);
    const failed = results.filter((r) => !r.pass);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
