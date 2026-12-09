import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import {
  executeGuardedSqlReport,
  listSavedStudioReports,
  runVisualReportQuery,
  saveStudioReport,
  validateGuardedSql,
} from "../studio";
import { ensureSqlParserLoaded } from "../sql-ast-allowlist";
import {
  createCustomDashboardCard,
  getHomeCanvasState,
  saveHomeCanvasLayout,
  buildPresetLayout,
} from "../../dashboard/canvas";

const dbUrl = process.env.DATABASE_URL;
const ownerSql = createSql(dbUrl);
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const userA = `studio-user-a-${stamp}`;
const userB = `studio-user-b-${stamp}`;

let companyAId: string;
let companyBId: string;

function scopeFor(companyId: string, userId: string): ReportScope {
  return { companyId, userId, period };
}

describe("Phase 8: Report Studio Guarded SQL & Home Canvas Services", () => {
  beforeAll(async () => {
    await ensureSqlParserLoaded();
    const [coA] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Studio Co A ${stamp}`}, ${userA}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyAId = coA!.id;

    const [coB] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`Studio Co B ${stamp}`}, ${userB}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyBId = coB!.id;

    await withTenantTx(ownerSql, companyAId, userA, (tx) =>
      seedCompanyMasters({ tx, companyId: companyAId }),
    );
    await withTenantTx(ownerSql, companyBId, userB, (tx) =>
      seedCompanyMasters({ tx, companyId: companyBId }),
    );

    // Ensure both companies sit on active Scale plan for Guarded SQL tests
    const scalePlan = (await ownerSql`
      SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
    `) as Array<{ id: string }>;
    if (scalePlan[0]?.id) {
      for (const cid of [companyAId, companyBId]) {
        await withTenantTx(ownerSql, cid, "system", async (tx) => {
          const updated = await tx.execute<{ id: string }>(sql`
            UPDATE subscription
            SET plan_id = ${scalePlan[0]!.id}::uuid,
                status = 'active',
                updated_at = NOW()
            WHERE company_id = ${cid}::uuid
            RETURNING id::text AS id
          `);
          if (updated.length === 0) {
            await tx.execute(sql`
              INSERT INTO subscription (
                company_id, plan_id, interval, status,
                current_period_start, current_period_end
              )
              VALUES (
                ${cid}::uuid, ${scalePlan[0]!.id}::uuid, 'yearly', 'active',
                NOW(), NOW() + INTERVAL '365 days'
              )
            `);
          }
        });
      }
    }

    // Seed 1 posted sales invoice in Co A (5000.00) and 1 in Co B (9999.00) via real kernel
    await withTenantTx(ownerSql, companyAId, userA, async (tx) => {
      const [cash] = await tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM account WHERE company_id = ${companyAId}::uuid AND name = 'Cash' LIMIT 1
      `);
      const [sales] = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text AS id FROM account a
        JOIN account_group ag ON ag.id = a.account_group_id
        WHERE a.company_id = ${companyAId}::uuid AND ag.reserved_key = 'sales_accounts'
        LIMIT 1
      `);
      await createAndPostVoucher(tx, {
        companyId: companyAId,
        userId: userA,
        voucherType: "sales",
        date: "2026-04-15",
        partyName: "Alpha Textiles",
        lines: [
          { accountId: cash!.id, debit: "5000.00", credit: "0.00" },
          { accountId: sales!.id, debit: "0.00", credit: "5000.00" },
        ],
      });
    });

    await withTenantTx(ownerSql, companyBId, userB, async (tx) => {
      const [cash] = await tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM account WHERE company_id = ${companyBId}::uuid AND name = 'Cash' LIMIT 1
      `);
      const [sales] = await tx.execute<{ id: string }>(sql`
        SELECT a.id::text AS id FROM account a
        JOIN account_group ag ON ag.id = a.account_group_id
        WHERE a.company_id = ${companyBId}::uuid AND ag.reserved_key = 'sales_accounts'
        LIMIT 1
      `);
      await createAndPostVoucher(tx, {
        companyId: companyBId,
        userId: userB,
        voucherType: "sales",
        date: "2026-04-16",
        partyName: "Beta Traders",
        lines: [
          { accountId: cash!.id, debit: "9999.00", credit: "0.00" },
          { accountId: sales!.id, debit: "0.00", credit: "9999.00" },
        ],
      });
    });
  });

  afterAll(async () => {
    await ownerSql`DELETE FROM company WHERE id IN (${companyAId}::uuid, ${companyBId}::uuid)`;
  });

  it("rejects every adversarial SQL injection, DDL, DML, catalog, and bypass pattern", () => {
    const blockedQueries = [
      "",
      "DROP TABLE voucher",
      "DELETE FROM reporting.rpt_vouchers",
      "INSERT INTO company (legal_name) VALUES ('hack')",
      "UPDATE voucher SET total_amount = 0",
      "ALTER TABLE reporting.rpt_vouchers ADD COLUMN x text",
      "TRUNCATE voucher",
      "CREATE TABLE hack(id int)",
      "COPY reporting.rpt_vouchers TO '/tmp/out.csv'",
      "SET LOCAL app.company_id = '00000000-0000-0000-0000-000000000000'",
      "DO $$ BEGIN PERFORM 1; END $$",
      "SELECT 1 FROM reporting.rpt_vouchers; DELETE FROM voucher",
      "SELECT * FROM reporting.rpt_vouchers -- hidden comment",
      "SELECT * FROM /* comment */ reporting.rpt_vouchers",
      "SELECT * FROM pg_catalog.pg_class",
      "SELECT * FROM information_schema.tables",
      "SELECT pg_sleep(10) FROM reporting.rpt_vouchers",
      "SELECT set_config('app.company_id', 'x', true) FROM reporting.rpt_vouchers",
      "SELECT * FROM public.company",
      'SELECT * FROM "user"',
      "SELECT * FROM reporting.rpt_vouchers, company",
      "WITH bad AS (DELETE FROM voucher RETURNING id) SELECT * FROM bad",
    ];

    for (const q of blockedQueries) {
      const res = validateGuardedSql(q);
      expect(res.ok, `Expected rejection for: ${q}`).toBe(false);
    }

    const allowedQueries = [
      "SELECT voucher_number, total_amount FROM reporting.rpt_vouchers ORDER BY total_amount DESC",
      "WITH top_inv AS (SELECT party_name, SUM(total_amount) AS rev FROM reporting.rpt_invoices GROUP BY party_name) SELECT * FROM top_inv LIMIT 10;",
      "SELECT EXTRACT(MONTH FROM invoice_date) AS m, COUNT(*) FROM reporting.rpt_invoices GROUP BY 1",
    ];

    for (const q of allowedQueries) {
      const res = validateGuardedSql(q);
      expect(res.ok, `Expected valid query: ${q}`).toBe(true);
    }
  });

  it("executes guarded SQL & visual reports strictly scoped to active company under non-superuser app role", async () => {
    const scopeA = scopeFor(companyAId, userA);

    const visualRes = await runVisualReportQuery(scopeA, {
      datasetKey: "invoices",
      dimension: "party_name",
      measureField: "total_amount",
      measureFn: "sum",
      chartType: "bar",
    });
    expect(visualRes.rows).toHaveLength(1);
    expect(visualRes.rows[0]?.dimension_label).toBe("Alpha Textiles");
    expect(visualRes.rows[0]?.metric_value).toBe("5000.00");

    const sqlRes = await executeGuardedSqlReport(scopeA, {
      sqlText:
        "SELECT invoice_number, party_name, total_amount::text AS total_amount FROM reporting.rpt_invoices",
    });
    expect(sqlRes.rows).toHaveLength(1);
    expect(sqlRes.rows[0]?.party_name).toBe("Alpha Textiles");
    expect(sqlRes.rows[0]?.total_amount).toBe("5000.00");
    // Must NEVER leak Beta Traders from Company B
    expect(sqlRes.rows.some((r) => r.party_name === "Beta Traders")).toBe(
      false,
    );

    await expect(
      executeGuardedSqlReport(scopeA, {
        sqlText: "SELECT * FROM public.user",
      }),
    ).rejects.toThrow();

    // Verify audit log recorded both ok and rejected entries
    const auditCounts = await withTenantTx(
      ownerSql,
      companyAId,
      userA,
      async (tx) =>
        tx.execute<{ status: string; n: number }>(sql`
          SELECT status, COUNT(*)::int AS n
          FROM report_studio_audit
          WHERE company_id = ${companyAId}::uuid
          GROUP BY status
        `),
    );
    expect(auditCounts.some((a) => a.status === "ok" && a.n >= 2)).toBe(true);
    expect(auditCounts.some((a) => a.status === "rejected" && a.n >= 1)).toBe(
      true,
    );

    // Save & list report
    const saved = await saveStudioReport(scopeA, {
      name: "Sales by Customer",
      mode: "visual",
      datasetKey: "invoices",
      specJson: {
        datasetKey: "invoices",
        dimension: "party_name",
        measureField: "total_amount",
        measureFn: "sum",
        chartType: "bar",
      },
      isShared: true,
    });
    const listA = await listSavedStudioReports(scopeA);
    expect(listA.some((r) => r.id === saved.id)).toBe(true);
    const listB = await listSavedStudioReports(scopeFor(companyBId, userB));
    expect(listB.some((r) => r.id === saved.id)).toBe(false);
  });

  it("persists Home Canvas layouts, custom cards, and cross-tenant isolation", async () => {
    const scopeA = scopeFor(companyAId, userA);
    const minimalCards = buildPresetLayout("minimal");

    await saveHomeCanvasLayout(scopeA, {
      presetKey: "minimal",
      cards: minimalCards,
    });

    const { cardId } = await createCustomDashboardCard(scopeA, {
      title: "Customer Revenue Breakdown",
      metricKey: "sales_total",
      aggregation: "sum",
      groupBy: "party",
      chartType: "bar",
      comparisonMode: "none",
      colSpan: 6,
      rowSpan: 2,
    });

    const stateA = await getHomeCanvasState(scopeA, "owner");
    expect(stateA.presetKey).toBe("minimal");
    expect(stateA.customCards.some((c) => c.id === cardId)).toBe(true);
    const customCard = stateA.customCards.find((c) => c.id === cardId)!;
    expect(customCard.totalValue).toBe("5000.00");
    expect(customCard.series[0]?.label).toBe("Alpha Textiles");

    const stateB = await getHomeCanvasState(
      scopeFor(companyBId, userB),
      "owner",
    );
    expect(stateB.customCards.some((c) => c.id === cardId)).toBe(false);
  });
});
