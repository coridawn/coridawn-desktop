import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import { setDemoCommunicationForceMock } from "../communication";
import { createReportQueries } from "../report-queries";
import { createStockValuation } from "../stock/valuation";
import { computeDemoFyWindows } from "../../../../scripts/demo/framework/clock";
import {
  DEMO_SHOWCASE_SPEC,
  markDemoSeedCompleted,
  removeDemoCompany,
} from "../../../../scripts/demo/framework/safety";
import {
  seedShowcaseFoundation,
  type ShowcaseFoundationState,
} from "../../../../scripts/demo/showcase/foundation";
import {
  seedShowcaseTransactions,
  type ShowcaseSimulationResult,
} from "../../../../scripts/demo/showcase/simulator";

const sql = createSql();
const reportQueries = createReportQueries();
const stockValuation = createStockValuation();

const AS_OF = "2026-11-21";
const SEED = 20250401;

describe("Demo Phase 4: 20-Month Transaction Simulator, FY Close, Bank & GST", () => {
  let foundation: ShowcaseFoundationState;
  let sim: ShowcaseSimulationResult;
  let currentScope: ReportScope;

  beforeAll(async () => {
    setDemoCommunicationForceMock(true);
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    const fyWindow = computeDemoFyWindows(AS_OF);
    foundation = await seedShowcaseFoundation(
      sql,
      DEMO_SHOWCASE_SPEC,
      fyWindow,
      SEED,
    );
    sim = await seedShowcaseTransactions(sql, foundation, SEED);
    await markDemoSeedCompleted(
      sql,
      foundation.companyId,
      foundation.personasByKey.owner!.userId,
      { slug: DEMO_SHOWCASE_SPEC.slug, asOf: AS_OF, seed: SEED },
    );
    currentScope = {
      companyId: foundation.companyId,
      userId: foundation.personasByKey.owner!.userId,
      period: {
        key: "custom",
        from: foundation.fyWindow.currentFy.startDate,
        to: AS_OF,
      },
    };
  }, 420_000);

  afterAll(async () => {
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    await sql.end({ timeout: 5 });
  }, 60_000);

  it("maintains balanced Trial Balance & Balance Sheet at Prior FY close and Current FY as-of", async () => {
    const priorCloseScope: ReportScope = {
      ...currentScope,
      period: {
        key: "custom",
        from: foundation.fyWindow.priorFy.startDate,
        to: foundation.fyWindow.priorFy.endDate,
      },
    };
    const priorTb = await reportQueries.getTrialBalance(
      priorCloseScope,
      foundation.fyWindow.priorFy.endDate,
    );
    expect(priorTb.isBalanced).toBe(true);
    expect(priorTb.totalDebit).toBe(priorTb.totalCredit);

    const priorBs = await reportQueries.getBalanceSheet(
      priorCloseScope,
      foundation.fyWindow.priorFy.endDate,
    );
    expect(priorBs.isBalanced).toBe(true);

    const curTb = await reportQueries.getTrialBalance(currentScope, AS_OF);
    expect(curTb.isBalanced).toBe(true);
    expect(curTb.totalDebit).toBe(curTb.totalCredit);

    const curBs = await reportQueries.getBalanceSheet(currentScope, AS_OF);
    expect(curBs.isBalanced).toBe(true);

    const curPnl = await reportQueries.getProfitAndLoss(currentScope);
    expect(Number(curPnl.totalIncome)).toBeGreaterThan(0);
    expect(Number(curPnl.totalExpenses)).toBeGreaterThan(0);
  });

  it("closes Prior FY cleanly with period lock and covers all core voucher types", async () => {
    expect(sim.priorFyVoucherCount).toBeGreaterThan(300);
    expect(sim.currentFyVoucherCount).toBeGreaterThan(100);
    expect(sim.fyCloseVoucherNumber).toBeTruthy();

    const lockRows = await sql<{ locked_upto_date: string }[]>`
      SELECT locked_upto_date::text
      FROM period_lock
      WHERE company_id = ${foundation.companyId}::uuid
      ORDER BY locked_upto_date DESC
      LIMIT 1
    `;
    expect(lockRows[0]?.locked_upto_date).toBe(
      foundation.fyWindow.priorFy.endDate,
    );

    const expectedTypes = [
      "sales",
      "purchase",
      "receipt",
      "payment",
      "journal",
      "contra",
      "credit_note",
      "debit_note",
      "delivery_note",
      "receipt_note",
      "stock_journal",
      "memorandum",
    ];
    for (const vt of expectedTypes) {
      expect(sim.voucherTypesPresent).toContain(vt);
    }
  });

  it("enforces zero negative stock, reconciles Stock Valuation to ₹0.00, and keeps cash/bank positive", async () => {
    const negRows = await sql<
      { stock_item_id: string; godown_id: string; qty: string }[]
    >`
      SELECT
        stock_item_id::text,
        COALESCE(godown_id::text, 'primary') AS godown_id,
        SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END)::text AS qty
      FROM stock_movement
      WHERE company_id = ${foundation.companyId}::uuid
      GROUP BY stock_item_id, godown_id
      HAVING SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END) < 0
    `;
    expect(negRows).toHaveLength(0);

    const rec = await stockValuation.reconcile(currentScope, { asOf: AS_OF });
    expect(rec.difference).toBe("0.00");
    expect(rec.isBalanced).toBe(true);

    const curTb = await reportQueries.getTrialBalance(currentScope, AS_OF);
    const hdfcRow = curTb.rows.find(
      (r) => r.accountName === "Demo Bank - Current A/c 0041",
    );
    const cashRow = curTb.rows.find((r) => r.accountName === "Cash");
    expect(new Decimal(hdfcRow?.closingDr ?? "0").gt(0)).toBe(true);
    expect(new Decimal(cashRow?.closingDr ?? "0").gt(0)).toBe(true);
  });

  it("verifies amended voucher, bank reconciliation (6 unmatched), GSTR-2B statuses, e-Invoice/e-Way & demo sink", async () => {
    expect(sim.amendedOriginalVoucherId).toBeTruthy();
    expect(sim.amendedReplacementVoucherId).toBeTruthy();

    const origRows = await sql<{ status: string }[]>`
      SELECT status FROM voucher
      WHERE company_id = ${foundation.companyId}::uuid
        AND id = ${sim.amendedOriginalVoucherId}::uuid
    `;
    const replRows = await sql<{ status: string }[]>`
      SELECT status FROM voucher
      WHERE company_id = ${foundation.companyId}::uuid
        AND id = ${sim.amendedReplacementVoucherId}::uuid
    `;
    expect(origRows[0]?.status).toBe("amended");
    expect(replRows[0]?.status).toBe("posted");

    expect(sim.bankMatchedCount).toBeGreaterThanOrEqual(4);
    expect(sim.bankUnmatchedCount).toBe(6);

    const gstrLines = await sql<{ match_status: string }[]>`
      SELECT DISTINCT match_status
      FROM gstr2b_reconciliation_line
      WHERE company_id = ${foundation.companyId}::uuid
        AND run_id = ${sim.gstr2bRunId}::uuid
    `;
    const statuses = gstrLines.map((l) => l.match_status);
    expect(statuses).toContain("matched");
    expect(statuses).toContain("value_mismatch");
    expect(statuses).toContain("missing_in_books");
    expect(statuses).toContain("missing_in_2b");

    expect(sim.eInvoiceGeneratedCount).toBeGreaterThanOrEqual(4);
    expect(sim.eInvoiceCancelledCount).toBe(1);
    expect(sim.eWayGeneratedCount).toBeGreaterThanOrEqual(1);
    expect(sim.communicationCount).toBeGreaterThanOrEqual(6);
  });
});
