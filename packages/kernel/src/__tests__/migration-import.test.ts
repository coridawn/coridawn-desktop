import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createSql,
  withTenantTx,
  withUserTx,
  validateDbTarget,
} from "@indisoftpro/db";
import {
  getImportSummary,
  retryAllQuarantined,
  runImport,
  stageTallyXml,
} from "../migration/commit";
import {
  EXPECTED,
  EXPECTED_CLOSING,
  SAMPLE_COLLECTIONS,
} from "./fixtures/tally-sample";

/**
 * End-to-end import test against the real database, using the `app` role so
 * that FORCE RLS actually applies. Every assertion below is a claim the Import
 * Centre makes to the user: counts, tie-out, balances, idempotency, resume and
 * tenant isolation.
 */

const url = process.env.DATABASE_URL;

const OWNER = "user-import-owner";
const OTHER_OWNER = "user-import-other";

const companyIds: string[] = [];
let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;

let companyA: string;
let companyB: string;

/** Master collections in bridge upload order, split for the resume test. */
const MASTER_COLLECTIONS = SAMPLE_COLLECTIONS.filter(
  (c) => c.entity !== "voucher",
);
const VOUCHER_COLLECTIONS = SAMPLE_COLLECTIONS.filter(
  (c) => c.entity === "voucher",
);

type DrizzleTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];

async function rows<T>(
  tx: DrizzleTx,
  query: ReturnType<typeof sql>,
): Promise<T[]> {
  return (await tx.execute(query)) as unknown as T[];
}

async function newJob(companyId: string, owner: string): Promise<string> {
  return withUserTx(appSql, owner, async (tx) => {
    const inserted = await rows<{ id: string }>(
      tx,
      sql`
        INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
        VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'Fixture Traders', '{}'::jsonb,
                NOW() + interval '1 day')
        RETURNING id
      `,
    );
    const id = inserted[0]?.id;
    if (!id) throw new Error("Failed to create import job");
    return String(id);
  });
}

async function stage(
  jobId: string,
  companyId: string,
  owner: string,
  collections: typeof SAMPLE_COLLECTIONS,
) {
  const results = [];
  for (const collection of collections) {
    results.push(
      await withTenantTx(appSql, companyId, owner, (tx) =>
        stageTallyXml(tx, {
          jobId,
          userId: owner,
          companyId,
          entityHint: collection.entity,
          xml: collection.xml,
        }),
      ),
    );
  }
  return results;
}

async function importJob(jobId: string, companyId: string, owner: string) {
  return withTenantTx(appSql, companyId, owner, (tx) =>
    runImport(tx, { jobId, userId: owner, companyId }),
  );
}

async function count(
  tx: DrizzleTx,
  table: string,
  companyId: string,
): Promise<number> {
  const result = await rows<{ n: number }>(
    tx,
    sql`SELECT COUNT(*)::int AS n FROM ${sql.raw(`"${table}"`)} WHERE company_id = ${companyId}`,
  );
  return result[0]?.n ?? 0;
}

let jobA: string;
let jobB: string;
let firstRun: Awaited<ReturnType<typeof importJob>>;
const countsAfterFirstRun: Record<string, number> = {};

beforeAll(async () => {
  validateDbTarget(url);
  sqlClient = createSql(url);
  const { hostname, port, pathname } = new URL(url!);
  appSql = createSql(`postgres://app:app@${hostname}:${port}${pathname}`);

  await sqlClient.begin(async (tx) => {
    for (const [uid, legalName] of [
      [OWNER, "Import Test Co A"],
      [OTHER_OWNER, "Import Test Co B"],
    ] as const) {
      await tx`SELECT set_config('app.user_id', ${uid}, true)`;
      const [company] = await tx`
        INSERT INTO company (legal_name, owner_user_id) VALUES (${legalName}, ${uid}) RETURNING id
      `;
      if (!company) throw new Error("Failed to create test company");
      companyIds.push(String(company.id));
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${company.id}, ${uid}, 'owner', true)
      `;
    }
  });

  companyA = companyIds[0]!;
  companyB = companyIds[1]!;

  jobA = await newJob(companyA, OWNER);
  jobB = await newJob(companyB, OTHER_OWNER);
}, 60_000);

afterAll(async () => {
  for (const id of [jobA, jobB]) {
    if (id) await sqlClient`DELETE FROM import_job WHERE id = ${id}`;
  }
  for (const id of companyIds) {
    await sqlClient`DELETE FROM membership WHERE company_id = ${id}`;
    await sqlClient`DELETE FROM company WHERE id = ${id}`;
  }
  await sqlClient.end();
  await appSql.end();
});

describe("Tally import end to end", () => {
  it("stages every collection and never duplicates a staged record", async () => {
    const staged = await stage(jobA, companyA, OWNER, SAMPLE_COLLECTIONS);

    const byEntity = new Map(staged.map((r) => [r.entity, r]));
    expect(byEntity.get("account_group")?.staged).toBe(EXPECTED.groups);
    expect(byEntity.get("account")?.staged).toBe(EXPECTED.ledgers);
    expect(byEntity.get("unit")?.staged).toBe(EXPECTED.units);
    expect(byEntity.get("currency")?.staged).toBe(EXPECTED.currencies);
    expect(byEntity.get("stock_group")?.staged).toBe(EXPECTED.stockGroups);
    expect(byEntity.get("stock_category")?.staged).toBe(
      EXPECTED.stockCategories,
    );
    expect(byEntity.get("godown")?.staged).toBe(EXPECTED.godowns);
    expect(byEntity.get("cost_centre")?.staged).toBe(EXPECTED.costCentres);
    expect(byEntity.get("voucher_type")?.staged).toBe(EXPECTED.voucherTypes);
    expect(byEntity.get("stock_item")?.staged).toBe(EXPECTED.stockItems);
    expect(byEntity.get("voucher")?.staged).toBe(EXPECTED.vouchers);

    // Re-uploading the same bytes changes nothing.
    const progressBefore = await withTenantTx(appSql, companyA, OWNER, (tx) =>
      rows<{ source_total: number }>(
        tx,
        sql`SELECT source_total FROM import_stage_progress WHERE job_id = ${jobA} AND entity = 'unit'`,
      ),
    );
    expect(progressBefore).toHaveLength(1);

    const again = await withTenantTx(appSql, companyA, OWNER, (tx) =>
      stageTallyXml(tx, {
        jobId: jobA,
        userId: OWNER,
        companyId: companyA,
        entityHint: "unit",
        xml: SAMPLE_COLLECTIONS.find((c) => c.entity === "unit")!.xml,
      }),
    );
    expect(again.received).toBe(EXPECTED.units);
    expect(again.staged).toBe(0);
    expect(again.skipped).toBe(EXPECTED.units);

    const progressAfter = await withTenantTx(appSql, companyA, OWNER, (tx) =>
      rows<{ source_total: number }>(
        tx,
        sql`SELECT source_total FROM import_stage_progress WHERE job_id = ${jobA} AND entity = 'unit'`,
      ),
    );
    expect(progressAfter[0]?.source_total).toBe(
      progressBefore[0]?.source_total,
    );
  }, 60_000);

  it("commits every master and only balanced, resolvable vouchers", async () => {
    firstRun = await importJob(jobA, companyA, OWNER);

    const byEntity = new Map(firstRun.entities.map((e) => [e.entity, e]));
    expect(byEntity.get("account_group")?.committed).toBe(EXPECTED.groups);
    expect(byEntity.get("account")?.committed).toBe(EXPECTED.ledgers);
    expect(byEntity.get("unit")?.committed).toBe(EXPECTED.units);
    expect(byEntity.get("currency")?.committed).toBe(EXPECTED.currencies);
    expect(byEntity.get("stock_group")?.committed).toBe(EXPECTED.stockGroups);
    expect(byEntity.get("stock_category")?.committed).toBe(
      EXPECTED.stockCategories,
    );
    expect(byEntity.get("godown")?.committed).toBe(EXPECTED.godowns);
    expect(byEntity.get("cost_centre")?.committed).toBe(EXPECTED.costCentres);
    expect(byEntity.get("voucher_type")?.committed).toBe(EXPECTED.voucherTypes);
    expect(byEntity.get("stock_item")?.committed).toBe(EXPECTED.stockItems);

    expect(firstRun.vouchers.committed).toBe(EXPECTED.committedVouchers);
    expect(firstRun.vouchers.quarantined).toBe(EXPECTED.quarantinedVouchers);
    expect(firstRun.quarantined).toBe(EXPECTED.quarantinedVouchers);

    // Count, debit, credit and inventory lines tie out. The voucher count
    // deliberately does NOT: 7 were staged, 5 reached the ledger, and the two
    // quarantined ones must show up as a difference instead of being hidden.
    expect(firstRun.controls.map((c) => c.name).sort()).toEqual([
      "control:credit",
      "control:debit",
      "control:stock_lines",
      "control:vouchers",
    ]);
    const voucherControl = firstRun.controls.find(
      (c) => c.name === "control:vouchers",
    )!;
    expect(voucherControl.source).toBe("7.00");
    expect(voucherControl.imported).toBe("5.00");
    expect(voucherControl.difference).toBe("2.00");
    expect(voucherControl.status).toBe("mismatch");
    for (const control of firstRun.controls.filter(
      (c) => c.name !== "control:vouchers",
    )) {
      expect(control.status, `${control.name}: ${control.difference}`).toBe(
        "matched",
      );
    }
    const debit = firstRun.controls.find((c) => c.name === "control:debit")!;
    const credit = firstRun.controls.find((c) => c.name === "control:credit")!;
    expect(debit.imported).toBe(EXPECTED.debit);
    expect(credit.imported).toBe(EXPECTED.credit);

    // Cancelled vouchers are still counted in the voucher total (Tally lists
    // them) but excluded from the money totals.
    expect(debit.imported).not.toBe(EXPECTED.debitIncludingCancelled);

    const summary = await withTenantTx(appSql, companyA, OWNER, (tx) =>
      getImportSummary(tx, jobA),
    );
    expect(summary.job?.status).toBe("needs_review");
    expect(summary.job?.stage).toBe("review");
    expect(summary.quarantine).toHaveLength(EXPECTED.quarantinedVouchers);
  }, 120_000);

  it("writes the imported records into the kernel tables", async () => {
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      expect(await count(tx, "account_group", companyA)).toBe(EXPECTED.groups);
      expect(await count(tx, "account", companyA)).toBe(EXPECTED.ledgers);
      expect(await count(tx, "unit", companyA)).toBe(EXPECTED.units);
      expect(await count(tx, "currency_master", companyA)).toBe(
        EXPECTED.currencies,
      );
      expect(await count(tx, "stock_group", companyA)).toBe(
        EXPECTED.stockGroups,
      );
      expect(await count(tx, "stock_category", companyA)).toBe(
        EXPECTED.stockCategories,
      );
      expect(await count(tx, "godown", companyA)).toBe(EXPECTED.godowns);
      expect(await count(tx, "cost_centre", companyA)).toBe(
        EXPECTED.costCentres,
      );
      expect(await count(tx, "voucher_type", companyA)).toBe(
        EXPECTED.voucherTypes,
      );
      expect(await count(tx, "stock_item", companyA)).toBe(EXPECTED.stockItems);

      // All seven vouchers are stored; two are quarantined upstream and never
      // reach the database, so committed = 5 (one of them cancelled).
      expect(await count(tx, "voucher", companyA)).toBe(
        EXPECTED.committedVouchers,
      );
      expect(await count(tx, "voucher_stock_line", companyA)).toBe(
        EXPECTED.stockLines,
      );

      const lines = await rows<{ n: number }>(
        tx,
        sql`SELECT COUNT(*)::int AS n FROM voucher_line WHERE company_id = ${companyA}`,
      );
      expect(lines[0]?.n).toBe(14);

      // A cancelled voucher is preserved (never dropped) but flagged.
      const cancelled = await rows<{ n: number }>(
        tx,
        sql`SELECT COUNT(*)::int AS n FROM voucher WHERE company_id = ${companyA} AND is_cancelled`,
      );
      expect(cancelled[0]?.n).toBe(1);

      // Stock lines only exist for the two inventory vouchers, and each carries
      // a rate and amount from Tally rather than a recomputed guess.
      const stock = await rows<{
        item: string;
        quantity: string;
        amount: string;
      }>(
        tx,
        sql`
          SELECT stock_item_name AS item, quantity, amount
          FROM voucher_stock_line WHERE company_id = ${companyA} ORDER BY stock_item_name
        `,
      );
      expect(stock.map((s) => s.item).sort()).toEqual([
        "LED Bulb 9W",
        "LED Bulb 9W",
      ]);
      for (const line of stock) {
        expect(Number(line.quantity)).toBeGreaterThan(0);
        expect(Number(line.amount)).toBeGreaterThan(0);
      }

      // Unmapped Tally fields survive on the voucher record.
      const raw = await rows<{ n: number }>(
        tx,
        sql`
          SELECT COUNT(*)::int AS n FROM import_staging
          WHERE job_id = ${jobA} AND entity = 'voucher' AND payload ? 'raw'
        `,
      );
      expect(raw[0]?.n).toBe(EXPECTED.vouchers);

      for (const table of [
        "account_group",
        "account",
        "unit",
        "currency_master",
        "stock_group",
        "stock_category",
        "godown",
        "cost_centre",
        "voucher_type",
        "stock_item",
        "voucher",
        "voucher_stock_line",
      ]) {
        countsAfterFirstRun[table] = await count(tx, table, companyA);
      }
    });
  }, 60_000);

  it("quarantines with a reason code that names the defect, and can retry", async () => {
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      const quarantined = await rows<{
        source_name: string;
        reason_code: string;
        reason_detail: string | null;
      }>(
        tx,
        sql`
          SELECT source_name, reason_code, reason_detail FROM import_staging
          WHERE job_id = ${jobA} AND status = 'quarantined' ORDER BY source_name
        `,
      );
      expect(quarantined).toHaveLength(EXPECTED.quarantinedVouchers);

      const unbalanced = quarantined.find((r) =>
        r.source_name?.includes("JR/0001"),
      );
      expect(unbalanced?.reason_code).toBe("UNBALANCED_VOUCHER");
      expect(unbalanced?.reason_detail).toContain("Dr 100.00");
      expect(unbalanced?.reason_detail).toContain("Cr 90.00");

      const unknown = quarantined.find((r) =>
        r.source_name?.includes("JR/0002"),
      );
      expect(unknown?.reason_code).toBe("UNKNOWN_LEDGER");
      expect(unknown?.reason_detail).toContain("Ghost Ledger");

      // No quarantined record is ever silent: every one carries a code.
      const silent = await rows<{ n: number }>(
        tx,
        sql`
          SELECT COUNT(*)::int AS n FROM import_staging
          WHERE job_id = ${jobA} AND status = 'quarantined' AND reason_code IS NULL
        `,
      );
      expect(silent[0]?.n).toBe(0);

      const retried = await retryAllQuarantined(tx, jobA);
      expect(retried).toBe(EXPECTED.quarantinedVouchers);

      const remaining = await rows<{ n: number }>(
        tx,
        sql`
          SELECT COUNT(*)::int AS n FROM import_staging
          WHERE job_id = ${jobA} AND status = 'quarantined'
        `,
      );
      expect(remaining[0]?.n).toBe(0);
    });
  }, 60_000);

  it("ties out every ledger closing balance against Tally", async () => {
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      const ledgerControls = await rows<{
        name: string;
        source_value: string;
        imported_value: string;
        difference: string;
        status: string;
      }>(
        tx,
        sql`
          SELECT name, source_value, imported_value, difference, status
          FROM import_reconciliation
          WHERE job_id = ${jobA} AND kind = 'ledger closing balance'
          ORDER BY name
        `,
      );
      expect(ledgerControls).toHaveLength(Object.keys(EXPECTED_CLOSING).length);

      for (const [ledger, expected] of Object.entries(EXPECTED_CLOSING)) {
        const row = ledgerControls.find((r) => r.name === `ledger:${ledger}`);
        expect(row, `missing tie-out for ${ledger}`).toBeTruthy();
        expect(row!.source_value).toBe(expected);
        expect(row!.imported_value).toBe(expected);
        expect(row!.difference).toBe("0.00");
        expect(row!.status).toBe("matched");
      }
    });
  }, 60_000);

  it("rebuilds account balances from postings plus opening balances", async () => {
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      const balances = await rows<{
        name: string;
        net_balance: string;
        net_balance_type: string;
        debit_total: string;
        credit_total: string;
      }>(
        tx,
        sql`
          SELECT a.name, b.net_balance, b.net_balance_type, b.debit_total, b.credit_total
          FROM account_balance b JOIN account a ON a.id = b.account_id
          WHERE b.company_id = ${companyA} ORDER BY a.name
        `,
      );
      const byName = new Map(balances.map((b) => [b.name, b]));
      expect(byName.size).toBe(EXPECTED.ledgers);

      expect(byName.get("Cash")?.net_balance).toBe("19500.00");
      expect(byName.get("Cash")?.net_balance_type).toBe("Dr");
      expect(byName.get("HDFC Bank")?.net_balance).toBe("51180.00");
      expect(byName.get("HDFC Bank")?.net_balance_type).toBe("Dr");
      expect(byName.get("Beta Supplies")?.net_balance).toBe("8400.00");
      expect(byName.get("Beta Supplies")?.net_balance_type).toBe("Cr");

      // Every balance is opening + posted movement, in the kernel's
      // debit-positive convention (EXPECTED_CLOSING: Dr positive, Cr negative).
      // Tally's own export is debit-negative, so the tie-out normalises it.
      for (const [ledger, closing] of Object.entries(EXPECTED_CLOSING)) {
        const balance = byName.get(ledger);
        expect(balance, `missing balance row for ${ledger}`).toBeTruthy();
        const expected = new Decimal(closing).abs().toFixed(2);
        expect(balance!.net_balance, ledger).toBe(expected);
        expect(balance!.net_balance_type, ledger).toBe(
          closing.startsWith("-") ? "Cr" : "Dr",
        );
        expect(
          new Decimal(balance!.debit_total)
            .minus(balance!.credit_total)
            .toFixed(2),
          ledger,
        ).toBe(closing);
      }
    });
  }, 60_000);

  it("is idempotent: importing the same job twice inserts nothing new", async () => {
    const attemptsBefore = await withTenantTx(
      appSql,
      companyA,
      OWNER,
      async (tx) => {
        const [row] = await rows<{ attempts: number }>(
          tx,
          sql`SELECT SUM(attempts)::int AS attempts FROM import_staging WHERE job_id = ${jobA}`,
        );
        return row?.attempts ?? 0;
      },
    );

    const second = await importJob(jobA, companyA, OWNER);

    // Totals are cumulative and unchanged; nothing was re-processed.
    expect(second.vouchers.committed).toBe(EXPECTED.committedVouchers);
    expect(
      second.entities.find((e) => e.entity === "account_group")?.committed,
    ).toBe(EXPECTED.groups);

    // The only records the second run reprocesses are the two the user
    // explicitly retried; everything already committed is left untouched.
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      const [row] = await rows<{ attempts: number }>(
        tx,
        sql`SELECT SUM(attempts)::int AS attempts FROM import_staging WHERE job_id = ${jobA}`,
      );
      expect((row?.attempts ?? 0) - attemptsBefore).toBe(
        EXPECTED.quarantinedVouchers,
      );

      for (const [table, expected] of Object.entries(countsAfterFirstRun)) {
        expect(await count(tx, table, companyA), table).toBe(expected);
      }
    });
  }, 120_000);

  it("resumes a partial import: masters first, vouchers later", async () => {
    const masters = await stage(
      jobB,
      companyB,
      OTHER_OWNER,
      MASTER_COLLECTIONS,
    );
    expect(masters.every((m) => m.staged > 0)).toBe(true);

    const afterMasters = await importJob(jobB, companyB, OTHER_OWNER);
    expect(afterMasters.vouchers.committed).toBe(0);
    expect(
      afterMasters.entities.find((e) => e.entity === "account")?.committed,
    ).toBe(EXPECTED.ledgers);

    const statusAfterMasters = await withTenantTx(
      appSql,
      companyB,
      OTHER_OWNER,
      async (tx) => {
        const [row] = await rows<{ status: string; stage: string }>(
          tx,
          sql`SELECT status, stage FROM import_job WHERE id = ${jobB}`,
        );
        return row;
      },
    );
    expect(statusAfterMasters?.status).toBe("done");
    expect(statusAfterMasters?.stage).toBe("complete");

    await stage(jobB, companyB, OTHER_OWNER, VOUCHER_COLLECTIONS);
    const finished = await importJob(jobB, companyB, OTHER_OWNER);
    expect(finished.vouchers.committed).toBe(EXPECTED.committedVouchers);
    // Masters were already committed by the first run and are not redone.
    expect(
      finished.entities.find((e) => e.entity === "account")?.committed,
    ).toBe(EXPECTED.ledgers);
    for (const control of finished.controls) {
      const expected =
        control.name === "control:vouchers" ? "mismatch" : "matched";
      expect(control.status, `${control.name}: ${control.difference}`).toBe(
        expected,
      );
    }

    await withTenantTx(appSql, companyB, OTHER_OWNER, async (tx) => {
      expect(await count(tx, "voucher", companyB)).toBe(
        EXPECTED.committedVouchers,
      );
      expect(await count(tx, "account", companyB)).toBe(EXPECTED.ledgers);
      expect(await count(tx, "voucher_stock_line", companyB)).toBe(
        EXPECTED.stockLines,
      );
    });
  }, 180_000);

  it("isolates every imported table per company under the app role", async () => {
    const tables = [
      "account_group",
      "account",
      "unit",
      "currency_master",
      "stock_group",
      "stock_category",
      "godown",
      "cost_centre",
      "voucher_type",
      "stock_item",
      "voucher",
      "voucher_stock_line",
      "account_balance",
      "import_staging",
      "import_reconciliation",
    ];

    // Company A's context: A is visible, B is not, in every table that carries a
    // company_id (import_reconciliation stores it; import_staging too).
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      for (const table of tables) {
        const other = await rows<{ n: number }>(
          tx,
          sql`SELECT COUNT(*)::int AS n FROM ${sql.raw(`"${table}"`)} WHERE company_id = ${companyB}`,
        );
        expect(other[0]?.n, `${table} leaked company B`).toBe(0);

        const own = await rows<{ n: number }>(
          tx,
          sql`SELECT COUNT(*)::int AS n FROM ${sql.raw(`"${table}"`)} WHERE company_id = ${companyA}`,
        );
        expect(own[0]?.n, `${table} hid company A`).toBeGreaterThan(0);
      }
    });

    await withTenantTx(appSql, companyB, OTHER_OWNER, async (tx) => {
      const leaked = await rows<{ n: number }>(
        tx,
        sql`SELECT COUNT(*)::int AS n FROM account WHERE company_id = ${companyA}`,
      );
      expect(leaked[0]?.n).toBe(0);
    });

    // A write aimed at another tenant is refused by WITH CHECK, not silently
    // accepted and not merely hidden on read.
    await expect(
      withTenantTx(appSql, companyA, OWNER, async (tx) => {
        await tx.execute(sql`
          INSERT INTO unit (company_id, name) VALUES (${companyB}, 'Smuggled Unit')
        `);
      }),
    ).rejects.toThrow();

    // Staging rows of another company's job are invisible even by job id.
    await withTenantTx(appSql, companyA, OWNER, async (tx) => {
      const foreign = await rows<{ n: number }>(
        tx,
        sql`SELECT COUNT(*)::int AS n FROM import_staging WHERE job_id = ${jobB}`,
      );
      expect(foreign[0]?.n).toBe(0);
    });
  }, 60_000);
});
