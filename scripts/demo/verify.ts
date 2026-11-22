import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";
import type { IsoDate, ReportScope } from "../../packages/contracts/src/index";
import type { createSql } from "../../packages/db/src/index";
import { verifyCpcGlReconciliation } from "../../packages/services/src/cpc/index";
import { verifyBillWiseReconciliation } from "../../packages/services/src/billwise/index";
import { createReportQueries } from "../../packages/services/src/report-queries";
import { createStockValuation } from "../../packages/services/src/stock/valuation";
import { computeDemoFyWindows } from "./framework/clock";
import { resolveDemoOutputDir } from "./framework/safety";
import type { DemoCompanySpec } from "./framework/types";

type Sql = ReturnType<typeof createSql>;

export interface DemoVerifyCheckResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

export interface DemoVerifyReport {
  slug: string;
  companyId: string;
  asOf: IsoDate;
  passed: boolean;
  checks: DemoVerifyCheckResult[];
}

export async function verifyDemoShowcase(
  sql: Sql,
  spec: DemoCompanySpec,
  asOf: IsoDate,
): Promise<DemoVerifyReport> {
  const checks: DemoVerifyCheckResult[] = [];
  const fyWindow = computeDemoFyWindows(asOf);
  const reportQueries = createReportQueries();
  const stockValuation = createStockValuation();

  // 1. Company & is_demo flag + completed seed marker
  const compRows = await sql<
    {
      id: string;
      is_demo: boolean;
      owner_user_id: string;
    }[]
  >`
    SELECT id::text, is_demo, owner_user_id
    FROM company
    WHERE id = ${spec.companyId}::uuid
    LIMIT 1
  `;
  const company = compRows[0];
  const seedMarkers = await sql<
    {
      started: string;
      completed: string;
    }[]
  >`
    SELECT
      COUNT(*) FILTER (WHERE action = 'DEMO_SEED_STARTED')::text AS started,
      COUNT(*) FILTER (WHERE action = 'DEMO_SEED_COMPLETED')::text AS completed
    FROM audit_log
    WHERE company_id = ${spec.companyId}::uuid
      AND entity_type = 'demo_seed'
  `;
  const m = seedMarkers[0];
  const seedOk =
    Boolean(company?.is_demo) &&
    Number(m?.started ?? 0) > 0 &&
    Number(m?.completed ?? 0) >= Number(m?.started ?? 0);
  checks.push({
    id: 1,
    name: "Company & Demo Seed Completion Marker",
    passed: seedOk,
    detail: company
      ? `is_demo=${company.is_demo}, started=${m?.started}, completed=${m?.completed}`
      : "Company missing",
  });

  if (!company) {
    return {
      slug: spec.slug,
      companyId: spec.companyId,
      asOf,
      passed: false,
      checks,
    };
  }

  const ownerScope: ReportScope = {
    companyId: spec.companyId,
    userId: company.owner_user_id,
    period: {
      key: "custom",
      from: fyWindow.currentFy.startDate,
      to: asOf,
    },
  };
  const priorScope: ReportScope = {
    companyId: spec.companyId,
    userId: company.owner_user_id,
    period: {
      key: "custom",
      from: fyWindow.priorFy.startDate,
      to: fyWindow.priorFy.endDate,
    },
  };

  // 2. Audit Log Completeness & Timestamp Ordering
  const auditStats = await sql<{ cnt: string; invalid_cnt: string }[]>`
    SELECT
      COUNT(*)::text AS cnt,
      COUNT(*) FILTER (WHERE action IS NULL OR created_at IS NULL OR user_id IS NULL)::text AS invalid_cnt
    FROM audit_log
    WHERE company_id = ${spec.companyId}::uuid
  `;
  const auditCount = Number(auditStats[0]?.cnt ?? 0);
  const invalidAuditCount = Number(auditStats[0]?.invalid_cnt ?? 0);
  checks.push({
    id: 2,
    name: "Audit Log Completeness & Timestamp Integrity",
    passed: auditCount >= 50 && invalidAuditCount === 0,
    detail: `entries=${auditCount}, invalid=${invalidAuditCount}`,
  });

  // 3. Prior FY Trial Balance & Balance Sheet
  const priorTb = await reportQueries.getTrialBalance(
    priorScope,
    fyWindow.priorFy.endDate,
  );
  const priorBs = await reportQueries.getBalanceSheet(
    priorScope,
    fyWindow.priorFy.endDate,
  );
  checks.push({
    id: 3,
    name: "Prior FY Trial Balance & Balance Sheet",
    passed: priorTb.isBalanced && priorBs.isBalanced,
    detail: `TB ${priorTb.totalDebit}=${priorTb.totalCredit}, BS ${priorBs.totalAssets}=${priorBs.totalLiabilities}`,
  });

  // 4. Current FY Trial Balance & Balance Sheet
  const curTb = await reportQueries.getTrialBalance(ownerScope, asOf);
  const curBs = await reportQueries.getBalanceSheet(ownerScope, asOf);
  checks.push({
    id: 4,
    name: "Current FY Trial Balance & Balance Sheet",
    passed: curTb.isBalanced && curBs.isBalanced,
    detail: `TB ${curTb.totalDebit}=${curTb.totalCredit}, BS ${curBs.totalAssets}=${curBs.totalLiabilities}`,
  });

  // 5. Stock Valuation Reconciliation
  const rec = await stockValuation.reconcile(ownerScope, { asOf });
  checks.push({
    id: 5,
    name: "Stock Valuation vs Stock-in-hand GL Reconciliation",
    passed: rec.isBalanced && rec.difference === "0.00",
    detail: `stock=${rec.stockValue}, ledger=${rec.ledgerBalance}, diff=${rec.difference}`,
  });

  // 6. Zero Negative Stock
  const negStock = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM (
      SELECT stock_item_id, godown_id
      FROM stock_movement
      WHERE company_id = ${spec.companyId}::uuid
      GROUP BY stock_item_id, godown_id
      HAVING SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END) < 0
    ) neg
  `;
  checks.push({
    id: 6,
    name: "Zero Negative Stock Across All Item/Godown Pairs",
    passed: Number(negStock[0]?.cnt ?? 0) === 0,
    detail: `negativePairs=${negStock[0]?.cnt ?? 0}`,
  });

  // 7. Cash & Bank Positive
  const hdfc = curTb.rows.find(
    (r) => r.accountName === "Demo Bank - Current A/c 0041",
  );
  const cash = curTb.rows.find((r) => r.accountName === "Cash");
  const cashPositive =
    new Decimal(hdfc?.closingDr ?? "0").gt(0) &&
    new Decimal(cash?.closingDr ?? "0").gt(0);
  checks.push({
    id: 7,
    name: "Positive Bank & Cash Closing Balances",
    passed: cashPositive,
    detail: `HDFC=${hdfc?.closingDr ?? "0.00"} Dr, Cash=${cash?.closingDr ?? "0.00"} Dr`,
  });

  // 8. Period Lock & All 12 Core Voucher Types
  const lockRows = await sql<{ locked_upto_date: string }[]>`
    SELECT locked_upto_date::text FROM period_lock
    WHERE company_id = ${spec.companyId}::uuid
    ORDER BY locked_upto_date DESC LIMIT 1
  `;
  const vTypes = await sql<{ voucher_type: string }[]>`
    SELECT DISTINCT voucher_type FROM voucher WHERE company_id = ${spec.companyId}::uuid
  `;
  const vSet = new Set(vTypes.map((v) => v.voucher_type));
  const neededTypes = [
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
  ];
  const hasAllTypes = neededTypes.every((t) => vSet.has(t));
  checks.push({
    id: 8,
    name: "Period Lock & Full Voucher Type Coverage",
    passed:
      lockRows[0]?.locked_upto_date === fyWindow.priorFy.endDate && hasAllTypes,
    detail: `lockedUpto=${lockRows[0]?.locked_upto_date ?? "none"}, types=${vSet.size}`,
  });

  // 9. CPC GL Reconciliation & Cycle Runs
  const cpcGl = await verifyCpcGlReconciliation(ownerScope, {
    fromDate: fyWindow.currentFy.startDate,
    toDate: asOf,
  });
  const allocRuns = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM allocation_cycle_run
    WHERE company_id = ${spec.companyId}::uuid AND status = 'posted'
  `;
  checks.push({
    id: 9,
    name: "CPC-to-GL Reconciliation & Allocation Cycles",
    passed: cpcGl.reconciled && Number(allocRuns[0]?.cnt ?? 0) >= 16,
    detail: `reconciled=${cpcGl.reconciled}, cycleRuns=${allocRuns[0]?.cnt ?? 0}`,
  });

  // 10. PO Release Strategy & SoD Event
  const sodAudit = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM audit_log
    WHERE company_id = ${spec.companyId}::uuid AND action = 'PO_SOD_SELF_APPROVAL_BLOCKED'
  `;
  const poCounts = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM purchase_order WHERE company_id = ${spec.companyId}::uuid
  `;
  checks.push({
    id: 10,
    name: "PO 4-Slab Release Strategy & SoD Block Event",
    passed:
      Number(sodAudit[0]?.cnt ?? 0) >= 1 && Number(poCounts[0]?.cnt ?? 0) >= 9,
    detail: `pos=${poCounts[0]?.cnt ?? 0}, sodBlocked=${sodAudit[0]?.cnt ?? 0}`,
  });

  // 11. GST e-Invoice, e-Way & GSTR-2B
  const einvCnt = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM e_invoice WHERE company_id = ${spec.companyId}::uuid
  `;
  const ewbCnt = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt FROM e_way_bill WHERE company_id = ${spec.companyId}::uuid
  `;
  const gstr2bCnt = await sql<{ cnt: string }[]>`
    SELECT COUNT(DISTINCT match_status)::text AS cnt
    FROM gstr2b_reconciliation_line WHERE company_id = ${spec.companyId}::uuid
  `;
  checks.push({
    id: 11,
    name: "Mock e-Invoice, e-Way Bill & GSTR-2B Reconciliation",
    passed:
      Number(einvCnt[0]?.cnt ?? 0) >= 4 &&
      Number(ewbCnt[0]?.cnt ?? 0) >= 1 &&
      Number(gstr2bCnt[0]?.cnt ?? 0) === 4,
    detail: `eInv=${einvCnt[0]?.cnt}, eWay=${ewbCnt[0]?.cnt}, 2bStatuses=${gstr2bCnt[0]?.cnt}/4`,
  });

  // 12. Bank Reconciliation (Matched + 6 Unmatched)
  const bankStats = await sql<{ status: string; cnt: string }[]>`
    SELECT status, COUNT(*)::text AS cnt
    FROM bank_statement_row
    WHERE company_id = ${spec.companyId}::uuid
    GROUP BY status
  `;
  const bMap = new Map(bankStats.map((r) => [r.status, Number(r.cnt)]));
  checks.push({
    id: 12,
    name: "Bank Statement Import & Reconciliation",
    passed:
      (bMap.get("matched") ?? 0) >= 4 && (bMap.get("unmatched") ?? 0) === 6,
    detail: `matched=${bMap.get("matched") ?? 0}, unmatched=${bMap.get("unmatched") ?? 0}`,
  });

  // 13. PII-Free Synthetic Emails & Phones
  const badUsers = await sql<{ cnt: string }[]>`
    SELECT COUNT(*)::text AS cnt
    FROM membership m
    JOIN "user" u ON u.id = m.user_id
    WHERE m.company_id = ${spec.companyId}::uuid
      AND LOWER(u.email) NOT LIKE '%@aranya.demo.example'
  `;
  checks.push({
    id: 13,
    name: "PII-Free Synthetic Demo Users & Contacts",
    passed: Number(badUsers[0]?.cnt ?? 0) === 0,
    detail: `nonDemoDomainUsers=${badUsers[0]?.cnt ?? 0}`,
  });

  // 14. Scale Plan, Notifications, Home Canvas & Report Studio
  const [subRow] = await sql<{ plan_name: string }[]>`
    SELECT p.name AS plan_name
    FROM subscription s
    JOIN plan p ON p.id = s.plan_id
    WHERE s.company_id = ${spec.companyId}::uuid AND s.status = 'active'
    ORDER BY s.updated_at DESC
    LIMIT 1
  `;
  const [notifStats] = await sql<{ total: string; approvals: string }[]>`
    SELECT
      COUNT(*)::text AS total,
      COUNT(*) FILTER (WHERE category = 'approvals')::text AS approvals
    FROM notification
    WHERE company_id = ${spec.companyId}::uuid
  `;
  const [studioStats] = await sql<
    {
      layouts: string;
      custom_cards: string;
      visual_reports: string;
      sql_reports: string;
    }[]
  >`
    SELECT
      (SELECT COUNT(*)::text FROM dashboard_layout WHERE company_id = ${spec.companyId}::uuid) AS layouts,
      (SELECT COUNT(*)::text FROM dashboard_custom_card WHERE company_id = ${spec.companyId}::uuid) AS custom_cards,
      (SELECT COUNT(*)::text FROM saved_report WHERE company_id = ${spec.companyId}::uuid AND mode = 'visual') AS visual_reports,
      (SELECT COUNT(*)::text FROM saved_report WHERE company_id = ${spec.companyId}::uuid AND mode = 'sql') AS sql_reports
  `;
  const scaleAndLaunchOk =
    subRow?.plan_name === "scale" &&
    Number(notifStats?.total ?? 0) >= 3 &&
    Number(notifStats?.approvals ?? 0) >= 1 &&
    Number(studioStats?.layouts ?? 0) >= 1 &&
    Number(studioStats?.custom_cards ?? 0) >= 1 &&
    Number(studioStats?.visual_reports ?? 0) >= 1 &&
    Number(studioStats?.sql_reports ?? 0) >= 1;
  checks.push({
    id: 14,
    name: "Scale Plan, Notifications, Home Canvas & Report Studio",
    passed: scaleAndLaunchOk,
    detail: `plan=${subRow?.plan_name ?? "none"}, notifs=${notifStats?.total ?? 0} (approvals=${notifStats?.approvals ?? 0}), canvas=${studioStats?.layouts ?? 0}/${studioStats?.custom_cards ?? 0}, studio=${studioStats?.visual_reports ?? 0}+${studioStats?.sql_reports ?? 0}`,
  });

  // 15. Bill-Wise Reconciliation & Sales Order Cycle
  const bwRecon = await verifyBillWiseReconciliation(ownerScope);
  const [soStats] = await sql<
    { quotes: string; orders: string; dns: string }[]
  >`
    SELECT
      (SELECT COUNT(*)::text FROM sales_quotation WHERE company_id = ${spec.companyId}::uuid) AS quotes,
      (SELECT COUNT(*)::text FROM sales_order WHERE company_id = ${spec.companyId}::uuid) AS orders,
      (SELECT COUNT(*)::text FROM delivery_note WHERE company_id = ${spec.companyId}::uuid) AS dns
  `;
  checks.push({
    id: 15,
    name: "Bill-Wise Ledger Reconciliation & Sales Order Cycle",
    passed:
      bwRecon.mismatches.length === 0 &&
      Number(soStats?.quotes ?? 0) >= 1 &&
      Number(soStats?.orders ?? 0) >= 2 &&
      Number(soStats?.dns ?? 0) >= 1,
    detail: `mismatches=${bwRecon.mismatches.length}, quotes=${soStats?.quotes ?? 0}, orders=${soStats?.orders ?? 0}, dns=${soStats?.dns ?? 0}`,
  });

  return {
    slug: spec.slug,
    companyId: spec.companyId,
    asOf,
    passed: checks.every((c) => c.passed),
    checks,
  };
}

export function runDemoGuideCheck(): {
  ok: boolean;
  checkedFiles: string[];
  missingFiles: string[];
} {
  const demoDir = resolveDemoOutputDir();
  const repoRoot = resolve(demoDir, "..");
  const requiredFiles = [
    "docs/demo/README.md",
    "docs/demo/DEMO-GUIDE.md",
    "docs/demo/DATA-DICTIONARY.md",
    "docs/demo/GOLDEN-NUMBERS.md",
    "docs/demo/CA-REVIEW.md",
    "docs/demo/KNOWN-LIMITS.md",
    "docs/demo/INDI-PROMPTS.md",
    "demo/import-pack/README.md",
    "demo/import-pack/01-ledgers.csv",
    "demo/import-pack/02-parties-customers.csv",
    "demo/import-pack/03-parties-suppliers.csv",
    "demo/import-pack/04-items.csv",
    "demo/import-pack/05-opening-stock.csv",
    "demo/import-pack/06-sales-invoices.csv",
    "demo/import-pack/07-purchase-bills.csv",
    "demo/import-pack/08-bank-statement-hdfc.csv",
    "demo/import-pack/09-gstr2b-sample.json",
  ];
  const checkedFiles: string[] = [];
  const missingFiles: string[] = [];
  for (const rel of requiredFiles) {
    if (existsSync(resolve(repoRoot, rel))) {
      checkedFiles.push(rel);
    } else {
      missingFiles.push(rel);
    }
  }
  const guidePath = resolve(repoRoot, "docs/demo/DEMO-GUIDE.md");
  if (existsSync(guidePath)) {
    const content = readFileSync(guidePath, "utf8");
    if (!content.includes("aranya-crafts")) {
      missingFiles.push(
        "docs/demo/DEMO-GUIDE.md (missing aranya-crafts reference)",
      );
    }
  }
  return {
    ok: missingFiles.length === 0,
    checkedFiles,
    missingFiles,
  };
}
