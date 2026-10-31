import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { sql } from "drizzle-orm";
import {
  createSql,
  withTenantTx,
  withUserTx,
  validateDbTarget,
} from "@indisoftpro/db";
import {
  runImport,
  stageTallyXml,
  getImportSummary,
} from "../migration/commit";
import type { EntityKind } from "../migration/types";

/**
 * Replays a real `cmd/dump` directory (raw TallyPrime XML) through the importer
 * against the test database, using the `app` role so FORCE RLS applies.
 *
 *   TALLY_DUMP_DIR=D:\tally-dump pnpm --filter @indisoftpro/kernel test migration-dump-replay
 *
 * The dump is the same bytes the bridge uploads, so this is the only check that
 * exercises real TallyPrime output rather than the synthetic fixture.
 */

const dumpDir = process.env.TALLY_DUMP_DIR;
const owner = `dump-replay-${Date.now()}`;
const url = process.env.DATABASE_URL;

let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
let companyId = "";
let jobId = "";

/** `000-account_group.xml`, `100-voucher-20260401.xml` … */
function parseDumpFile(
  file: string,
): { entity: EntityKind; sequence: number } | null {
  const match = /^(\d{3})-([a-z_]+)(?:-\d+)?\.xml$/i.exec(basename(file));
  if (!match) return null;
  return { sequence: Number(match[1]), entity: match[2] as EntityKind };
}

function dumpFiles(): Array<{
  path: string;
  entity: EntityKind;
  sequence: number;
}> {
  return readdirSync(dumpDir!)
    .map((name) => {
      const parsed = parseDumpFile(name);
      return parsed ? { path: join(dumpDir!, name), ...parsed } : null;
    })
    .filter(
      (
        entry,
      ): entry is { path: string; entity: EntityKind; sequence: number } =>
        entry !== null,
    )
    .sort((a, b) => a.sequence - b.sequence);
}

type Tx = Parameters<Parameters<typeof withTenantTx>[3]>[0];

async function rows<T>(tx: Tx, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await tx.execute(query)) as unknown as T[];
}

describe("live Tally dump replay", () => {
  beforeAll(async () => {
    if (!dumpDir || !existsSync(dumpDir)) {
      throw new Error(
        "Set TALLY_DUMP_DIR to an existing real Tally dump directory; run `pnpm --filter @indisoftpro/kernel test:tally-dump`.",
      );
    }

    validateDbTarget(url);
    sqlClient = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));

    await sqlClient.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${owner}, true)`;
      const [company] = await tx`
        INSERT INTO company (legal_name, owner_user_id) VALUES (${`Dump Replay ${owner}`}, ${owner}) RETURNING id
      `;
      if (!company) throw new Error("could not create replay company");
      companyId = String(company.id);
      await tx`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${company.id}, ${owner}, 'owner', true)`;
    });

    jobId = await withUserTx(appSql, owner, async (tx) => {
      const inserted = await rows<{ id: string }>(
        tx,
        sql`
          INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
          VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'live dump', '{}'::jsonb,
                  NOW() + interval '1 day')
          RETURNING id
        `,
      );
      const id = inserted[0]?.id;
      if (!id) throw new Error("could not create replay job");
      return String(id);
    });
  }, 120_000);

  afterAll(async () => {
    if (process.env.TALLY_DUMP_KEEP === "1") {
      console.log(`kept company ${companyId} and job ${jobId}`);
      await sqlClient.end();
      await appSql.end();
      return;
    }
    if (jobId) await sqlClient`DELETE FROM import_job WHERE id = ${jobId}`;
    if (companyId) {
      await sqlClient`DELETE FROM membership WHERE company_id = ${companyId}`;
      await sqlClient`DELETE FROM company WHERE id = ${companyId}`;
    }
    await sqlClient.end();
    await appSql.end();
  }, 120_000);

  it("stages and commits every record the dump contains, or quarantines it with a reason", async () => {
    const files = dumpFiles();
    expect(files.length, `no Tally XML files in ${dumpDir}`).toBeGreaterThan(0);

    for (const file of files) {
      const xml = readFileSync(file.path, "utf8");
      const result = await withTenantTx(appSql, companyId, owner, (tx) =>
        stageTallyXml(tx, {
          jobId,
          userId: owner,
          companyId,
          entityHint: file.entity,
          xml,
        }),
      );
      console.log(
        `${basename(file.path)}\t${file.entity}\treceived ${result.received}\tstaged ${result.staged}\tskipped ${result.skipped}`,
      );
    }

    const run = await withTenantTx(appSql, companyId, owner, (tx) =>
      runImport(tx, { jobId, userId: owner, companyId }),
    );

    for (const entity of run.entities) {
      console.log(
        `entity ${entity.entity}: source ${entity.sourceTotal} committed ${entity.committed} quarantined ${entity.quarantined}`,
      );
    }
    console.log(
      `vouchers: committed ${run.vouchers.committed} quarantined ${run.vouchers.quarantined}`,
    );
    for (const control of run.controls)
      console.log(`${control.name}: ${control.status}`);
    const summary = await withTenantTx(appSql, companyId, owner, (tx) =>
      getImportSummary(tx, jobId),
    );
    for (const row of summary.quarantine.slice(0, 20))
      console.log(`quarantine ${row.entity}: ${row.reasonCode}`);

    const staging = await withTenantTx(appSql, companyId, owner, async (tx) =>
      rows<{ entity: string; status: string; n: number }>(
        tx,
        sql`
          SELECT entity, status, COUNT(*)::int AS n
          FROM import_staging WHERE job_id = ${jobId}
          GROUP BY entity, status ORDER BY entity, status
        `,
      ),
    );
    for (const row of staging)
      console.log(`staging ${row.entity} ${row.status}: ${row.n}`);

    // Nothing may be left unprocessed, and nothing may be quarantined silently.
    const processed = new Set(["committed", "quarantined"]);
    const stuck = staging.filter((row) => !processed.has(row.status));
    expect(stuck, "staging rows left in an intermediate state").toEqual([]);

    const silent = await withTenantTx(appSql, companyId, owner, (tx) =>
      rows<{ n: number }>(
        tx,
        sql`
          SELECT COUNT(*)::int AS n FROM import_staging
          WHERE job_id = ${jobId} AND status = 'quarantined' AND reason_code IS NULL
        `,
      ),
    );
    expect(silent[0]?.n ?? 0).toBe(0);

    // A ledger tie-out is only meaningful when Tally reported a closing balance.
    const ledgerControls = await withTenantTx(appSql, companyId, owner, (tx) =>
      rows<{ status: string; n: number }>(
        tx,
        sql`
          SELECT status, COUNT(*)::int AS n FROM import_reconciliation
          WHERE job_id = ${jobId} AND kind = 'ledger closing balance'
          GROUP BY status
        `,
      ),
    );
    console.log(`ledger tie-out: ${JSON.stringify(ledgerControls)}`);

    const ledgerMismatches = await withTenantTx(
      appSql,
      companyId,
      owner,
      (tx) =>
        rows<{
          name: string;
          source_value: string;
          imported_value: string;
          difference: string;
          detail: unknown;
        }>(
          tx,
          sql`
          SELECT name, source_value, imported_value, difference, detail
          FROM import_reconciliation
          WHERE job_id = ${jobId} AND kind = 'ledger closing balance' AND status = 'mismatch'
          ORDER BY name
        `,
        ),
    );
    for (const row of ledgerMismatches) {
      console.log(
        `ledger mismatch ${row.name}: tally ${row.source_value} vs imported ${row.imported_value} (diff ${row.difference}) ${JSON.stringify(row.detail)}`,
      );
    }

    const mismatched = ledgerControls.find((row) => row.status === "mismatch");
    expect(
      mismatched?.n ?? 0,
      "ledgers whose closing balance differs from Tally",
    ).toBe(0);
  }, 900_000);
});
