import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { sql } from "drizzle-orm";
import { createLedger, listAccountMasters } from "../accounts";
import {
  createCostCentre,
  createProfitCentre,
  listCostCategories,
  runCpcReport,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";

const client = createSql();
const stamp = Date.now();
const ownerId = `cpc-p8-bench-owner-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId = "";
let ownerScope: ReportScope;
let primaryCatId = "";
let ccMfgId = "";
let ccMfgLineAId = "";
let ccSalesId = "";
let ccAdminId = "";
let pcNorthId = "";
let pcNorthRetailId = "";
let pcSouthId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P8 Bench Co ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  ownerScope = { companyId, userId: ownerId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${ownerId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(ownerScope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await listCostCategories(ownerScope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  ccMfgId = (
    await createCostCentre(ownerScope, {
      code: "MFG",
      name: "Manufacturing",
      categoryId: primaryCatId,
    })
  ).id;
  ccMfgLineAId = (
    await createCostCentre(ownerScope, {
      code: "MFG_A",
      name: "Mfg Line A",
      categoryId: primaryCatId,
      parentId: ccMfgId,
    })
  ).id;
  ccSalesId = (
    await createCostCentre(ownerScope, {
      code: "SALES",
      name: "Sales Dept",
      categoryId: primaryCatId,
    })
  ).id;
  ccAdminId = (
    await createCostCentre(ownerScope, {
      code: "ADMIN",
      name: "Admin HQ",
      categoryId: primaryCatId,
    })
  ).id;

  pcNorthId = (
    await createProfitCentre(ownerScope, { code: "NORTH", name: "North Zone" })
  ).id;
  pcNorthRetailId = (
    await createProfitCentre(ownerScope, {
      code: "NORTH_RET",
      name: "North Retail",
      parentId: pcNorthId,
    })
  ).id;
  pcSouthId = (
    await createProfitCentre(ownerScope, { code: "SOUTH", name: "South Zone" })
  ).id;

  const groups = await listAccountMasters(ownerScope);
  const expGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;

  await updateAccountGroupAnalysisModes(ownerScope, [
    {
      groupId: expGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
  ]);

  const expLedgerId = (
    await createLedger(ownerScope, {
      name: "Benchmark Operating Expense",
      groupId: expGrp.id,
    })
  ).id;
  const salesLedgerId = salesGrp.ledgers[0]!.id;
  const cashLedgerId = cashGrp.ledgers[0]!.id;

  // Bulk insert 5,500 balanced vouchers = 4,500 (Exp Dr 100 + Sales Cr 100) + 1,000 (Cash Dr 150 + Sales Cr 150)
  // -> strictly 10,000 P&L postings + 10,000 CC allocations with fewer trigger invocations.
  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO voucher (
        company_id, voucher_type, voucher_number, date, narration,
        status, created_by, total_amount, source, created_at, updated_at
      )
      SELECT
        ${companyId}::uuid,
        'journal',
        'BENCH-' || lpad(gs::text, 5, '0'),
        ('2026-04-01'::date + ((gs - 1) % 28))::date,
        'Benchmark voucher #' || gs::text,
        'draft',
        ${ownerId},
        CASE WHEN gs <= 4500 THEN 100.00 ELSE 150.00 END,
        'manual',
        NOW(),
        NOW()
      FROM generate_series(1, 5500) AS gs
    `);

    await tx.execute(sql`
      INSERT INTO voucher_line (
        company_id, voucher_id, account_id, debit, credit,
        narration, ledger_name, is_party, cost_centre_name, profit_centre_id, profit_centre_source
      )
      SELECT
        v.company_id,
        v.id,
        CASE
          WHEN right(v.voucher_number, 5)::int <= 4500 THEN
            CASE l.ln WHEN 1 THEN ${expLedgerId}::uuid ELSE ${salesLedgerId}::uuid END
          ELSE
            CASE l.ln WHEN 1 THEN ${cashLedgerId}::uuid ELSE ${salesLedgerId}::uuid END
        END,
        CASE
          WHEN right(v.voucher_number, 5)::int <= 4500 THEN
            CASE l.ln WHEN 1 THEN 100.00 ELSE 0.00 END
          ELSE
            CASE l.ln WHEN 1 THEN 150.00 ELSE 0.00 END
        END,
        CASE
          WHEN right(v.voucher_number, 5)::int <= 4500 THEN
            CASE l.ln WHEN 2 THEN 100.00 ELSE 0.00 END
          ELSE
            CASE l.ln WHEN 2 THEN 150.00 ELSE 0.00 END
        END,
        CASE
          WHEN l.ln = 2 THEN 'REV'
          WHEN right(v.voucher_number, 5)::int <= 4500 THEN 'EXP'
          ELSE 'CASH'
        END,
        CASE
          WHEN l.ln = 2 THEN 'Sales'
          WHEN right(v.voucher_number, 5)::int <= 4500 THEN 'Benchmark Operating Expense'
          ELSE 'Cash'
        END,
        false,
        CASE
          WHEN l.ln = 1 AND right(v.voucher_number, 5)::int > 4500 THEN NULL
          ELSE 'Benchmark'
        END,
        CASE
          WHEN l.ln = 1 AND right(v.voucher_number, 5)::int > 4500 THEN NULL::uuid
          WHEN (right(v.voucher_number, 5)::int % 4) = 0 THEN ${pcNorthRetailId}::uuid
          WHEN (right(v.voucher_number, 5)::int % 4) = 1 THEN
            CASE WHEN l.ln = 1 THEN ${pcNorthRetailId}::uuid ELSE ${pcSouthId}::uuid END
          WHEN (right(v.voucher_number, 5)::int % 4) = 2 THEN ${pcSouthId}::uuid
          ELSE ${pcNorthId}::uuid
        END,
        CASE
          WHEN l.ln = 1 AND right(v.voucher_number, 5)::int > 4500 THEN NULL
          ELSE 'user'
        END
      FROM voucher v
      CROSS JOIN (VALUES (1), (2)) AS l(ln)
      WHERE v.company_id = ${companyId}::uuid
        AND v.voucher_type = 'journal'
        AND v.voucher_number LIKE 'BENCH-%'
    `);

    await tx.execute(sql`
      INSERT INTO cost_centre_allocation (
        company_id, voucher_id, voucher_line_id, cost_category_id,
        cost_centre_id, cost_centre_name, amount, amount_paise,
        share_percent, share_basis, source, version, created_by
      )
      SELECT
        vl.company_id,
        vl.voucher_id,
        vl.id,
        ${primaryCatId}::uuid,
        CASE (right(v.voucher_number, 5)::int % 4)
          WHEN 0 THEN ${ccMfgLineAId}::uuid
          WHEN 1 THEN ${ccMfgId}::uuid
          WHEN 2 THEN ${ccSalesId}::uuid
          ELSE ${ccAdminId}::uuid
        END,
        CASE (right(v.voucher_number, 5)::int % 4)
          WHEN 0 THEN 'Mfg Line A'
          WHEN 1 THEN 'Manufacturing'
          WHEN 2 THEN 'Sales Dept'
          ELSE 'Admin HQ'
        END,
        GREATEST(vl.debit, vl.credit),
        CASE WHEN vl.credit = 150.00 THEN 15000 ELSE 10000 END,
        100.0000,
        'percent',
        'user',
        1,
        ${ownerId}
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ${companyId}::uuid
        AND vl.account_id IN (${expLedgerId}::uuid, ${salesLedgerId}::uuid)
    `);

    await tx.execute(sql`
      UPDATE voucher
      SET status = 'posted', updated_at = NOW()
      WHERE company_id = ${companyId}::uuid
        AND voucher_type = 'journal'
        AND voucher_number LIKE 'BENCH-%'
    `);
  });

  try {
    await client`ANALYZE voucher`;
    await client`ANALYZE voucher_line`;
    await client`ANALYZE cost_centre_allocation`;
  } catch {
    // Non-owner roles may skip ANALYZE cleanly.
  }
}, 180_000);

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
}, 180_000);

describe("CPC Phase 8: 10,000-Posting Scale Benchmark & Planner Index Verification", () => {
  it("runs Cost Centre Summary, Profit Centre P&L, and GL Reconciliation over 10,000 P&L postings within latency budget & exact totals", async () => {
    const t0 = performance.now();
    const ccSummary = await runCpcReport(ownerScope, "cc-summary", {}, client);
    const ccElapsedMs = performance.now() - t0;
    console.info("[cpc-p8-bench] cc-summary ms:", Math.round(ccElapsedMs));

    const t1 = performance.now();
    const pcPnl = await runCpcReport(ownerScope, "pc-pnl", {}, client);
    const pcElapsedMs = performance.now() - t1;
    console.info("[cpc-p8-bench] pc-pnl ms:", Math.round(pcElapsedMs));

    const t2 = performance.now();
    const recon = await verifyCpcGlReconciliation(ownerScope, {}, client);
    const reconElapsedMs = performance.now() - t2;
    console.info("[cpc-p8-bench] recon ms:", Math.round(reconElapsedMs));

    expect(ccElapsedMs).toBeLessThan(8000);
    expect(pcElapsedMs).toBeLessThan(8000);
    expect(reconElapsedMs).toBeLessThan(8000);

    // 4 cost centres created; parent MFG rolls up Mfg Line A without double-counting in footer
    expect(ccSummary.rows.some((r) => r.id === ccMfgId)).toBe(true);
    expect(ccSummary.rows.some((r) => r.id === ccMfgLineAId)).toBe(true);
    expect(ccSummary.rows.some((r) => r.id === ccSalesId)).toBe(true);
    expect(ccSummary.rows.some((r) => r.id === ccAdminId)).toBe(true);
    expect(ccSummary.footer?.rolledNetPnl?.value).toBe("150000.00");

    // 4500*100 + 1000*150 = ₹6,00,000.00 revenue; 4500*100 = ₹4,50,000.00 expense -> Net ₹1,50,000.00
    expect(pcPnl.footer?.revenue?.value).toBe("600000.00");
    expect(pcPnl.footer?.netProfit?.value).toBe("150000.00");

    // Exact paise GL reconciliation across both dimensions (0 diff)
    expect(recon.reconciled).toBe(true);
    expect(recon.glIncomePaise).toBe(60_000_000);
    expect(recon.glExpensePaise).toBe(45_000_000);
    expect(recon.glNetProfitPaise).toBe(15_000_000);
    expect(recon.checks.every((c) => c.diffPaise === 0 && c.reconciled)).toBe(
      true,
    );
  }, 45_000);

  it("verifies partial indexes on cost_centre_allocation and voucher_line are usable by PostgreSQL planner", async () => {
    try {
      await client`ANALYZE cost_centre_allocation`;
      await client`ANALYZE voucher_line`;
    } catch {
      // Non-owner roles may skip ANALYZE and rely on partial index match.
    }
    const plans = await withTenantTx(client, companyId, ownerId, async (tx) => {
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      const ccPlanRows = await tx.execute<{ "QUERY PLAN": string }>(sql`
        EXPLAIN (FORMAT TEXT)
        SELECT id, voucher_line_id, amount_paise
        FROM cost_centre_allocation
        WHERE company_id = ${companyId}::uuid
          AND cost_centre_id = ${ccSalesId}::uuid
          AND superseded_by IS NULL
      `);
      const pcPlanRows = await tx.execute<{ "QUERY PLAN": string }>(sql`
        EXPLAIN (FORMAT TEXT)
        SELECT id, debit, credit
        FROM voucher_line
        WHERE company_id = ${companyId}::uuid
          AND profit_centre_id = ${pcSouthId}::uuid
          AND profit_centre_id IS NOT NULL
      `);
      return {
        ccPlan: ccPlanRows.map((r) => r["QUERY PLAN"]).join("\n"),
        pcPlan: pcPlanRows.map((r) => r["QUERY PLAN"]).join("\n"),
      };
    });

    expect(plans.ccPlan).toMatch(/idx_cost_/);
    expect(plans.ccPlan).not.toContain("Seq Scan");
    expect(plans.pcPlan).toMatch(/idx_voucher_line_company_pc/);
  });
});
