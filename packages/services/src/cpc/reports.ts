import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";

ensureMoneyDecimalConfig();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}
import {
  classifyCpcTransactionLine,
  detectPerpetualInventoryReclassLineIds,
  isCogsVoucherLine,
  type ClassifiedLineResult,
} from "./classification";
import {
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
} from "./derivation";
import type {
  AnalysisMode,
  CpcBreakupPresentationMode,
  CpcGlAccountGroupReconRow,
  CpcMappingDiagnostic,
  CpcMatrixMeasure,
  CpcRegisterFilterMode,
  CpcTransactionClass,
  ExcludedScheduleRow,
  PcComparisonMode,
  PnlImpactStatus,
} from "./types";
import { paiseToMoney } from "./split-rounding";
import { fiscalYearInfoForDate } from "./budgets";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import {
  ensurePrimaryCategoryInTx,
  ensureUnassignedPcInTx,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
  type Tx,
} from "./masters";

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export type CpcReportId =
  | "cc-summary"
  | "cc-pnl"
  | "cc-breakup"
  | "cc-voucher-register"
  | "pc-pnl"
  | "pc-comparison"
  | "pc-breakup"
  | "pc-cc-cross"
  | "cpc-unallocated"
  | "cpc-gl-reconciliation";

export type AllocationViewMode = "post_allocation" | "pre_allocation";

export interface CpcMatrixCellMeasures {
  revenuePaise: number;
  cogsPaise: number;
  grossProfitPaise: number;
  directExpensesPaise: number;
  allocatedOverheadsPaise: number;
  netProfitPaise: number;
  revenue: Money;
  cogs: Money;
  grossProfit: Money;
  grossMarginPct: string;
  directExpenses: Money;
  allocatedOverheads: Money;
  netProfit: Money;
  netMarginPct: string;
}

export interface CpcReportOptions {
  fromDate?: IsoDate;
  toDate?: IsoDate;
  costCategoryId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  accountGroupId?: string | null;
  allocationMode?: AllocationViewMode;
  includeUnassigned?: boolean;
  postingType?: "REAL" | "STATISTICAL" | "ALL";
  includeNetZeroPairs?: boolean;
  breakupPresentation?: CpcBreakupPresentationMode;
  matrixMeasure?: CpcMatrixMeasure;
  comparisonMode?: PcComparisonMode;
  registerFilter?: CpcRegisterFilterMode;
  includeExcluded?: boolean;
}

export interface CpcGridColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export interface CpcGridCell {
  text: string;
  value?: string;
  paise?: number;
  strong?: boolean;
  measures?: CpcMatrixCellMeasures;
  side?: "Dr" | "Cr" | "Even";
}

export interface CpcGridRow {
  id: string;
  group?: string;
  depth?: number;
  parentId?: string | null;
  nodeType?: "GROUP_ROLLUP" | "POSTING_CENTRE";
  href?: string;
  meta?: Record<string, unknown>;
  cells: Record<string, CpcGridCell>;
}

export interface CpcReportResult {
  reportId: CpcReportId;
  title: string;
  subtitle: string;
  allocationMode: AllocationViewMode;
  restrictedScope: boolean;
  columns: CpcGridColumn[];
  rows: CpcGridRow[];
  footer?: Record<string, CpcGridCell>;
  stats: Array<{ label: string; value: string }>;
  notice: string | null;
  meta?: Record<string, unknown>;
}

export interface GlReconciliationCheck {
  dimension: string;
  allocatedPaise: number;
  allocated: Money;
  unallocatedPaise: number;
  unallocated: Money;
  cpcTotalPaise: number;
  cpcTotal: Money;
  glTotalPaise: number;
  glTotal: Money;
  diffPaise: number;
  diff: Money;
  reconciled: boolean;
}

export interface GlReconciliationResult {
  fromDate: IsoDate;
  toDate: IsoDate;
  glIncomePaise: number;
  glIncome: Money;
  glExpensePaise: number;
  glExpense: Money;
  glNetProfitPaise: number;
  glNetProfit: Money;
  cycleReclassNetPaise: number;
  variancePaise: number;
  variance: Money;
  reconciled: boolean;
  restrictedScope: boolean;
  checks: GlReconciliationCheck[];
  accountGroupRows?: CpcGlAccountGroupReconRow[];
  excludedSchedule?: ExcludedScheduleRow[];
  diagnostics?: CpcMappingDiagnostic[];
}

export interface CpcDashboardWidgets {
  enabled: boolean;
  fromDate: IsoDate;
  toDate: IsoDate;
  unallocatedCount: number;
  unallocatedAmount: Money;
  glReconciliation?: {
    reconciled: boolean;
    variance: Money;
    variancePaise: number;
  };
  topProfitCentres: Array<{
    id: string;
    name: string;
    revenue: Money;
    netProfit: Money;
    marginPercent: string;
  }>;
  topCostCentres: Array<{
    id: string;
    name: string;
    expense: Money;
    sharePercent: string;
  }>;
  latestCycleRun: {
    cycleName: string;
    periodMonth: string;
    totalAllocated: Money;
    status: string;
  } | null;
}

interface RawPostingLine {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  voucherSubtype: string | null;
  voucherStatus: string;
  isCancelled: boolean;
  referenceId: string | null;
  sourceVoucherNumber: string | null;
  grnNumber: string | null;
  sourceRef: string | null;
  stockItemSummary: string | null;
  qtyUomSummary: string | null;
  warehouseSummary: string | null;
  date: string;
  partyName: string | null;
  lineId: string;
  accountId: string;
  ledgerName: string;
  accountGroupId: string;
  accountGroupName: string;
  reservedKey: string | null;
  nature: string; // 'income' | 'expense' | 'asset' | 'liability' | 'equity'
  debitPaise: number;
  creditPaise: number;
  signedPaise: number; // credit - debit (+ = net credit, - = net debit)
  profitCentreId: string | null;
  isSystemPc: boolean;
  transactionClass: CpcTransactionClass;
  pnlImpactStatus: PnlImpactStatus;
  classified: ClassifiedLineResult;
}

interface RawCostAlloc {
  voucherLineId: string;
  costCategoryId: string;
  costCentreId: string;
  amountPaise: number;
  sharePercent: string;
  postingType: "REAL" | "STATISTICAL";
}

interface RawReclass {
  id: string;
  runId: string;
  fromCostCentreId: string;
  toCostCentreId: string;
  sourceAccountGroupId: string | null;
  amountPaise: number;
  periodMonth: string;
  effectiveDate: string;
}

interface MasterCostCentre {
  id: string;
  categoryId: string;
  parentId: string | null;
  code: string | null;
  name: string;
  type: string;
  path: string;
  depth: number;
  defaultProfitCentreId: string | null;
}

interface MasterProfitCentre {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  isSystem: boolean;
  path: string;
  depth: number;
}

function formatInrText(decimalStr: string): string {
  const normalized = formatMoney(decimalStr);
  const neg = normalized.startsWith("-");
  const unsigned = neg ? normalized.slice(1) : normalized;
  const [intPart = "0", fracPart] = unsigned.split(".");
  const grouped =
    intPart.length <= 3
      ? intPart
      : `${intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${intPart.slice(-3)}`;
  const body = fracPart ? `${grouped}.${fracPart}` : grouped;
  return `${neg ? "-" : ""}₹${body}`;
}

function formatMoneyCell(paise: number, strong = false) {
  const m = paiseToMoney(paise);
  return { text: formatInrText(m), value: m, paise, strong };
}

async function loadCpcReportSnapshotInTx(
  tx: Tx,
  scope: ReportScope,
  opts: CpcReportOptions,
) {
  const fromDate = opts.fromDate ?? scope.period.from;
  const toDate = opts.toDate ?? scope.period.to;
  const allocationMode: AllocationViewMode =
    opts.allocationMode ?? "post_allocation";

  const [settings, primaryCat, unassignedPcId, ccScope, pcScope] =
    await Promise.all([
      getCpcSettingsInTx(tx, scope.companyId),
      ensurePrimaryCategoryInTx(tx, scope.companyId),
      ensureUnassignedPcInTx(tx, scope.companyId),
      getUserAllowedCentreScope(
        tx,
        scope.companyId,
        scope.userId,
        "cost_centre",
        "view",
      ),
      getUserAllowedCentreScope(
        tx,
        scope.companyId,
        scope.userId,
        "profit_centre",
        "view",
      ),
    ]);

  const caps = await getCpcSchemaCapsInTx(tx);
  const targetFyName = fiscalYearInfoForDate(toDate as IsoDate).fiscalYearName;
  const [
    ccMasterRows,
    pcMasterRows,
    categoryRows,
    allGroupRows,
    allAccountRows,
    postingRows,
    allocRows,
    ccBudgetRows,
    vslSummaryRows,
    movSummaryRows,
  ] = await Promise.all([
    tx.execute<{
      id: string;
      category_id: string;
      parent_id: string | null;
      code: string | null;
      name: string;
      type: string;
      path: string;
      depth: number;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, category_id::text, parent_id::text, code, name, type, path, depth,
        default_profit_centre_id::text
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY depth ASC, sort_order ASC, name ASC
    `),
    tx.execute<{
      id: string;
      parent_id: string | null;
      code: string;
      name: string;
      is_system: boolean;
      path: string;
      depth: number;
    }>(sql`
      SELECT id::text, parent_id::text, code, name, is_system, path, depth
      FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY is_system ASC, depth ASC, sort_order ASC, name ASC
    `),
    tx.execute<{ id: string; name: string; is_primary: boolean }>(sql`
      SELECT id::text, name, is_primary FROM cost_category
      WHERE company_id = ${scope.companyId}::uuid AND active = true
      ORDER BY is_primary DESC, sort_order ASC, name ASC
    `),
    tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
      nature: string;
      reserved_key: string | null;
      cost_centre_mode: string;
      profit_centre_mode: string;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature, reserved_key,
        cost_centre_mode, profit_centre_mode,
        default_cost_centre_id::text, default_profit_centre_id::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `),
    tx.execute<{
      account_id: string;
      account_name: string;
      account_group_id: string;
      account_group_name: string;
      reserved_key: string | null;
      nature: string;
      is_party: boolean;
      is_system: boolean;
      cost_centre_mode_override: string | null;
      profit_centre_mode_override: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT
        a.id::text AS account_id,
        a.name AS account_name,
        g.id::text AS account_group_id,
        g.name AS account_group_name,
        g.reserved_key,
        g.nature,
        a.is_party,
        a.is_system,
        a.cost_centre_mode_override,
        a.profit_centre_mode_override,
        a.default_cost_centre_id::text,
        a.default_profit_centre_id::text
      FROM account a
      JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid
    `),
    tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      voucher_subtype: string | null;
      voucher_status: string;
      is_cancelled: boolean;
      reference_id: string | null;
      source_voucher_number: string | null;
      grn_number: string | null;
      source_ref: string | null;
      date: string;
      party_name: string | null;
      line_id: string;
      account_id: string;
      ledger_name: string | null;
      debit_paise: string | number;
      credit_paise: string | number;
      profit_centre_id: string | null;
      persisted_tx_class: string | null;
      persisted_pnl_status: string | null;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_number,
        v.voucher_type,
        v.voucher_subtype,
        v.status AS voucher_status,
        v.is_cancelled,
        v.reference_id::text AS reference_id,
        refv.voucher_number AS source_voucher_number,
        grn.grn_number,
        v.source_ref,
        v.date::text,
        v.party_name,
        vl.id::text AS line_id,
        vl.account_id::text AS account_id,
        vl.ledger_name,
        ROUND(vl.debit * 100)::bigint AS debit_paise,
        ROUND(vl.credit * 100)::bigint AS credit_paise,
        vl.profit_centre_id::text,
        ${caps.voucherLineClassificationCols ? sql`vl.transaction_class` : sql`NULL::text`} AS persisted_tx_class,
        ${caps.voucherLineClassificationCols ? sql`vl.pnl_impact_status` : sql`NULL::text`} AS persisted_pnl_status
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      LEFT JOIN voucher refv ON refv.id = v.reference_id AND refv.company_id = v.company_id
      LEFT JOIN goods_receipt_note grn ON grn.id = v.grn_id AND grn.company_id = v.company_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.status IN ('posted', 'reversed', 'amended')
        AND (v.is_cancelled = false OR v.status = 'reversed')
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
      ORDER BY v.date DESC, v.voucher_number DESC, vl.created_at ASC
    `),
    tx.execute<{
      voucher_line_id: string;
      cost_category_id: string | null;
      cost_centre_id: string | null;
      amount_paise: string | number;
      share_percent: string | null;
      posting_type: string | null;
    }>(sql`
      SELECT
        cca.voucher_line_id::text,
        cca.cost_category_id::text,
        cca.cost_centre_id::text,
        COALESCE(cca.amount_paise, 0)::bigint AS amount_paise,
        COALESCE(cca.share_percent, '100.00')::text AS share_percent,
        ${caps.allocPostingType ? sql`COALESCE(cca.posting_type, 'REAL')::text` : sql`'REAL'::text`} AS posting_type
      FROM cost_centre_allocation cca
      JOIN voucher v ON v.id = cca.voucher_id AND v.company_id = cca.company_id
      WHERE cca.company_id = ${scope.companyId}::uuid
        AND cca.superseded_by IS NULL
        AND cca.cost_centre_id IS NOT NULL
        AND v.status IN ('posted', 'reversed', 'amended')
        AND (v.is_cancelled = false OR v.status = 'reversed')
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
        ${
          !caps.allocPostingType || opts.postingType === "ALL"
            ? sql``
            : opts.postingType === "STATISTICAL"
              ? sql`AND COALESCE(cca.posting_type, 'REAL') = 'STATISTICAL'`
              : sql`AND COALESCE(cca.posting_type, 'REAL') = 'REAL'`
        }
    `),
    tx.execute<{ dimension_id: string; total_paise: string }>(sql`
      SELECT
        bl.dimension_id::text,
        COALESCE(SUM(bl.total_paise), 0)::text AS total_paise
      FROM budget_line bl
      JOIN budget b ON b.id = bl.budget_id AND b.company_id = bl.company_id
      WHERE bl.company_id = ${scope.companyId}::uuid
        AND b.id = (
          SELECT b2.id
          FROM budget b2
          WHERE b2.company_id = ${scope.companyId}::uuid
            AND b2.fiscal_year_name = ${targetFyName}
            AND b2.dimension = 'cost_centre'
            AND b2.status IN ('approved', 'locked')
          ORDER BY
            CASE b2.status WHEN 'locked' THEN 0 ELSE 1 END,
            b2.version DESC
          LIMIT 1
        )
      GROUP BY bl.dimension_id
    `),
    tx.execute<{
      voucher_id: string;
      stock_item_name: string;
      qty_text: string;
      unit_symbol: string | null;
      godown_name: string | null;
    }>(sql`
      SELECT
        vsl.voucher_id::text,
        vsl.stock_item_name,
        TRIM(TRAILING '0' FROM TRIM(TRAILING '.' FROM vsl.quantity::text)) AS qty_text,
        COALESCE(vsl.unit_symbol, si.base_unit) AS unit_symbol,
        COALESCE(gd.name, vsl.godown_name) AS godown_name
      FROM voucher_stock_line vsl
      JOIN voucher v ON v.id = vsl.voucher_id AND v.company_id = vsl.company_id
      LEFT JOIN stock_item si ON si.id = vsl.stock_item_id AND si.company_id = vsl.company_id
      LEFT JOIN godown gd ON gd.id = vsl.godown_id AND gd.company_id = vsl.company_id
      WHERE vsl.company_id = ${scope.companyId}::uuid
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
      ORDER BY vsl.created_at ASC
    `),
    tx.execute<{
      voucher_id: string;
      stock_item_name: string;
      qty_text: string;
      unit_symbol: string | null;
      godown_name: string | null;
      grn_number: string | null;
    }>(sql`
      SELECT
        sm.voucher_id::text,
        si.name AS stock_item_name,
        TRIM(TRAILING '0' FROM TRIM(TRAILING '.' FROM sm.quantity::text)) AS qty_text,
        si.base_unit AS unit_symbol,
        gd.name AS godown_name,
        grn.grn_number
      FROM stock_movement sm
      JOIN stock_item si ON si.id = sm.stock_item_id AND si.company_id = sm.company_id
      LEFT JOIN godown gd ON gd.id = sm.godown_id AND gd.company_id = sm.company_id
      LEFT JOIN goods_receipt_note grn ON grn.id = sm.grn_id AND grn.company_id = sm.company_id
      WHERE sm.company_id = ${scope.companyId}::uuid
        AND sm.voucher_id IS NOT NULL
        AND sm.occurred_on >= ${fromDate}::date
        AND sm.occurred_on <= ${toDate}::date
      ORDER BY sm.created_at ASC
    `),
  ]);

  let reclassRows: RawReclass[] = [];
  if (allocationMode === "post_allocation") {
    const rawRc = await tx.execute<{
      id: string;
      run_id: string;
      from_cost_centre_id: string;
      to_cost_centre_id: string;
      source_account_group_id: string | null;
      amount_paise: string | number;
      period_month: string;
      effective_date: string;
    }>(sql`
      SELECT
        cr.id::text,
        cr.run_id::text,
        cr.from_cost_centre_id::text,
        cr.to_cost_centre_id::text,
        cr.source_account_group_id::text,
        COALESCE(cr.amount_paise, 0)::bigint AS amount_paise,
        cr.period_month,
        cr.effective_date::text
      FROM cost_reclassification cr
      JOIN allocation_cycle_run acr ON acr.id = cr.run_id AND acr.company_id = cr.company_id
      WHERE cr.company_id = ${scope.companyId}::uuid
        AND acr.status = 'posted'
        AND cr.is_reversal = false
        AND cr.effective_date >= ${fromDate}::date
        AND cr.effective_date <= ${toDate}::date
    `);
    reclassRows = rawRc.map((r) => ({
      id: r.id,
      runId: r.run_id,
      fromCostCentreId: r.from_cost_centre_id,
      toCostCentreId: r.to_cost_centre_id,
      sourceAccountGroupId: r.source_account_group_id,
      amountPaise: toInt(r.amount_paise),
      periodMonth: r.period_month,
      effectiveDate: r.effective_date,
    }));
  }

  const costCentres: MasterCostCentre[] = ccMasterRows.map((c) => ({
    id: c.id,
    categoryId: c.category_id,
    parentId: c.parent_id,
    code: c.code,
    name: c.name,
    type: c.type,
    path: c.path,
    depth: c.depth,
    defaultProfitCentreId: c.default_profit_centre_id,
  }));
  const profitCentres: MasterProfitCentre[] = pcMasterRows.map((p) => ({
    id: p.id,
    parentId: p.parent_id,
    code: p.code,
    name: p.name,
    isSystem: p.is_system,
    path: p.path,
    depth: p.depth,
  }));
  const groupMap = new Map<string, AccountGroupAnalysisNode>(
    allGroupRows.map((g) => [
      g.id,
      {
        id: g.id,
        name: g.name,
        parentId: g.parent_id,
        nature: g.nature,
        reservedKey: g.reserved_key,
        costCentreMode:
          g.cost_centre_mode as AccountGroupAnalysisNode["costCentreMode"],
        profitCentreMode:
          g.profit_centre_mode as AccountGroupAnalysisNode["profitCentreMode"],
        defaultCostCentreId: g.default_cost_centre_id,
        defaultProfitCentreId: g.default_profit_centre_id,
      },
    ]),
  );
  const ccBudgetMap = new Map(
    ccBudgetRows.map((r) => [r.dimension_id, toInt(r.total_paise)]),
  );
  const pcSystemMap = new Map(profitCentres.map((p) => [p.id, p.isSystem]));
  const ccTypeMap = new Map(costCentres.map((c) => [c.id, c.type]));
  let allowedAccountGroupIds: Set<string> | null = null;
  if (opts.accountGroupId) {
    allowedAccountGroupIds = new Set([opts.accountGroupId]);
    let added = true;
    while (added) {
      added = false;
      for (const g of groupMap.values()) {
        if (
          g.parentId &&
          allowedAccountGroupIds.has(g.parentId) &&
          !allowedAccountGroupIds.has(g.id)
        ) {
          allowedAccountGroupIds.add(g.id);
          added = true;
        }
      }
    }
  }
  const filteredAccountRows = allowedAccountGroupIds
    ? allAccountRows.filter((a) =>
        allowedAccountGroupIds.has(a.account_group_id),
      )
    : allAccountRows;
  const allAccountMap = new Map(
    filteredAccountRows.map((a) => [a.account_id, a]),
  );
  const pnlAccountMap = new Map(
    filteredAccountRows
      .filter((a) => a.nature === "income" || a.nature === "expense")
      .map((a) => [a.account_id, a]),
  );

  // Build voucher-level stock summary & warehouse / GRN map
  const voucherStockMap = new Map<
    string,
    { items: string[]; qtys: string[]; warehouses: string[]; grns: string[] }
  >();
  const ensureVs = (vid: string) => {
    const existing = voucherStockMap.get(vid);
    if (existing) return existing;
    const created = { items: [], qtys: [], warehouses: [], grns: [] };
    voucherStockMap.set(vid, created);
    return created;
  };
  for (const r of vslSummaryRows) {
    const entry = ensureVs(r.voucher_id);
    if (!entry.items.includes(r.stock_item_name)) {
      entry.items.push(r.stock_item_name);
    }
    const qText = `${r.qty_text || "0"}${r.unit_symbol ? ` ${r.unit_symbol}` : ""}`;
    entry.qtys.push(qText);
    if (r.godown_name && !entry.warehouses.includes(r.godown_name)) {
      entry.warehouses.push(r.godown_name);
    }
  }
  const vouchersWithVsl = new Set(vslSummaryRows.map((v) => v.voucher_id));
  for (const r of movSummaryRows) {
    const entry = ensureVs(r.voucher_id);
    if (!vouchersWithVsl.has(r.voucher_id)) {
      if (!entry.items.includes(r.stock_item_name)) {
        entry.items.push(r.stock_item_name);
      }
      const qText = `${r.qty_text || "0"}${r.unit_symbol ? ` ${r.unit_symbol}` : ""}`;
      entry.qtys.push(qText);
      if (r.godown_name && !entry.warehouses.includes(r.godown_name)) {
        entry.warehouses.push(r.godown_name);
      }
    }
    if (r.grn_number && !entry.grns.includes(r.grn_number)) {
      entry.grns.push(r.grn_number);
    }
  }

  const allocs: RawCostAlloc[] = allocRows
    .filter((a) => a.cost_centre_id !== null)
    .map((a) => ({
      voucherLineId: a.voucher_line_id,
      costCategoryId: a.cost_category_id ?? primaryCat.id,
      costCentreId: a.cost_centre_id!,
      amountPaise: toInt(a.amount_paise),
      sharePercent: a.share_percent ?? "100.00",
      postingType: a.posting_type === "STATISTICAL" ? "STATISTICAL" : "REAL",
    }));

  const primaryCcTypeByLine = new Map<string, string>();
  for (const a of allocs) {
    if (
      a.costCategoryId === primaryCat.id &&
      !primaryCcTypeByLine.has(a.voucherLineId)
    ) {
      const t = ccTypeMap.get(a.costCentreId);
      if (t) primaryCcTypeByLine.set(a.voucherLineId, t);
    }
  }

  const reclassInput: Array<{
    voucherId: string;
    voucherType: string;
    voucherSubtype: string | null;
    referenceId: string | null;
    lineId: string;
    reservedKey: string | null;
    nature: string;
  }> = [];
  for (const r of postingRows) {
    const acct = allAccountMap.get(r.account_id);
    if (!acct) continue;
    reclassInput.push({
      voucherId: r.voucher_id,
      voucherType: r.voucher_type,
      voucherSubtype: r.voucher_subtype,
      referenceId: r.reference_id,
      lineId: r.line_id,
      reservedKey: acct.reserved_key,
      nature: acct.nature,
    });
  }
  const { reclassLineIds } =
    detectPerpetualInventoryReclassLineIds(reclassInput);

  const postings: RawPostingLine[] = [];
  const excludedPostings: RawPostingLine[] = [];
  for (const r of postingRows) {
    const acct = allAccountMap.get(r.account_id);
    if (!acct) continue;
    const debitPaise = toInt(r.debit_paise);
    const creditPaise = toInt(r.credit_paise);
    const vs =
      voucherStockMap.get(r.voucher_id) ??
      (r.reference_id ? voucherStockMap.get(r.reference_id) : undefined);

    const classified = classifyCpcTransactionLine(
      {
        voucherId: r.voucher_id,
        voucherType: r.voucher_type,
        voucherSubtype: r.voucher_subtype,
        referenceId: r.reference_id,
        lineId: r.line_id,
        accountGroupId: acct.account_group_id,
        reservedKey: acct.reserved_key,
        nature: acct.nature,
        debitPaise,
        creditPaise,
        ledgerName: r.ledger_name ?? acct.account_name,
        costCentreType: primaryCcTypeByLine.get(r.line_id) ?? null,
        postingType:
          opts.postingType === "STATISTICAL" ? "STATISTICAL" : "REAL",
        persistedTransactionClass: r.persisted_tx_class,
        persistedPnlImpactStatus: r.persisted_pnl_status,
      },
      { isInventoryReclassification: reclassLineIds.has(r.line_id) },
    );

    const rowObj: RawPostingLine = {
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      voucherType: r.voucher_type,
      voucherSubtype: r.voucher_subtype,
      voucherStatus: r.voucher_status,
      isCancelled: r.is_cancelled,
      referenceId: r.reference_id,
      sourceVoucherNumber: r.source_voucher_number ?? r.source_ref ?? null,
      grnNumber: r.grn_number ?? vs?.grns[0] ?? null,
      sourceRef: r.source_ref,
      stockItemSummary: vs && vs.items.length > 0 ? vs.items.join(", ") : null,
      qtyUomSummary: vs && vs.qtys.length > 0 ? vs.qtys.join(", ") : null,
      warehouseSummary:
        vs && vs.warehouses.length > 0 ? vs.warehouses.join(", ") : null,
      date: r.date,
      partyName: r.party_name,
      lineId: r.line_id,
      accountId: r.account_id,
      ledgerName: r.ledger_name ?? acct.account_name,
      accountGroupId: acct.account_group_id,
      accountGroupName: acct.account_group_name,
      reservedKey: acct.reserved_key,
      nature: acct.nature,
      debitPaise,
      creditPaise,
      signedPaise: creditPaise - debitPaise,
      profitCentreId: r.profit_centre_id,
      isSystemPc: r.profit_centre_id
        ? Boolean(pcSystemMap.get(r.profit_centre_id))
        : false,
      transactionClass: classified.transactionClass,
      pnlImpactStatus: classified.pnlImpactStatus,
      classified,
    };

    if (!classified.isExcludedFromPnl) {
      postings.push(rowObj);
    } else {
      excludedPostings.push(rowObj);
    }
  }

  return {
    fromDate: fromDate as IsoDate,
    toDate: toDate as IsoDate,
    allocationMode,
    settings,
    primaryCatId: primaryCat.id,
    unassignedPcId,
    categories: categoryRows.map((c) => ({
      id: c.id,
      name: c.name,
      isPrimary: c.is_primary,
    })),
    ccScope,
    pcScope,
    costCentres,
    profitCentres,
    groupMap,
    allAccountMap,
    pnlAccountMap,
    ccBudgetMap,
    postings,
    excludedPostings,
    reclassLineIds,
    allocs,
    reclassRows,
  };
}

function isDirectCostGroup(reservedKey: string | null): boolean {
  return (
    reservedKey === "purchase_accounts" ||
    reservedKey === "direct_expenses" ||
    reservedKey === "cost_of_goods_sold"
  );
}

/** 1. Cost Centre Summary (Double-Count-Proof Hierarchy Rollup + Nature-Strict Accounting) */
export async function getCostCentreSummaryReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const catId = opts.costCategoryId ?? snap.primaryCatId;
      const ccList = snap.costCentres.filter(
        (c) =>
          c.categoryId === catId &&
          (!snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id)),
      );
      const ccIdsSet = new Set(ccList.map((c) => c.id));
      const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
      const excludedMap = new Map(
        snap.excludedPostings.map((p) => [p.lineId, p]),
      );

      // Direct accumulations per CC using strict account-nature polarity
      const directRev = new Map<string, number>();
      const directCogs = new Map<string, number>();
      const directOpex = new Map<string, number>();
      const directCost = new Map<string, number>();
      const directExcludedReclass = new Map<string, number>();
      const directTxns = new Map<string, Set<string>>();
      const allocOffsetIn = new Map<string, number>();
      const allocOffsetOut = new Map<string, number>();
      const allocatedLineIds = new Set<string>();

      for (const a of snap.allocs) {
        if (a.costCategoryId !== catId) continue;
        const p = postingMap.get(a.voucherLineId);
        if (p) {
          allocatedLineIds.add(a.voucherLineId);
          if (!ccIdsSet.has(a.costCentreId)) continue;
          const tset = directTxns.get(a.costCentreId) ?? new Set<string>();
          tset.add(p.voucherId);
          directTxns.set(a.costCentreId, tset);

          if (p.nature === "income") {
            const revDelta =
              p.creditPaise >= p.debitPaise ? a.amountPaise : -a.amountPaise;
            directRev.set(
              a.costCentreId,
              (directRev.get(a.costCentreId) ?? 0) + revDelta,
            );
          } else {
            const costDelta =
              p.debitPaise >= p.creditPaise ? a.amountPaise : -a.amountPaise;
            directCost.set(
              a.costCentreId,
              (directCost.get(a.costCentreId) ?? 0) + costDelta,
            );
            if (
              isCogsVoucherLine({
                reservedKey: p.reservedKey,
                nature: p.nature,
                ledgerName: p.ledgerName,
                voucherSubtype: p.voucherSubtype,
              })
            ) {
              directCogs.set(
                a.costCentreId,
                (directCogs.get(a.costCentreId) ?? 0) + costDelta,
              );
            } else {
              directOpex.set(
                a.costCentreId,
                (directOpex.get(a.costCentreId) ?? 0) + costDelta,
              );
            }
          }
        } else {
          const ex = excludedMap.get(a.voucherLineId);
          if (
            ex &&
            ccIdsSet.has(a.costCentreId) &&
            ex.transactionClass === "INVENTORY_RECLASSIFICATION"
          ) {
            directExcludedReclass.set(
              a.costCentreId,
              (directExcludedReclass.get(a.costCentreId) ?? 0) + a.amountPaise,
            );
          }
        }
      }

      for (const rc of snap.reclassRows) {
        if (ccIdsSet.has(rc.fromCostCentreId)) {
          allocOffsetOut.set(
            rc.fromCostCentreId,
            (allocOffsetOut.get(rc.fromCostCentreId) ?? 0) + rc.amountPaise,
          );
        }
        if (ccIdsSet.has(rc.toCostCentreId)) {
          allocOffsetIn.set(
            rc.toCostCentreId,
            (allocOffsetIn.get(rc.toCostCentreId) ?? 0) + rc.amountPaise,
          );
        }
      }

      // Build hierarchy children map for bottom-up rollup
      const childrenByParent = new Map<string, MasterCostCentre[]>();
      for (const cc of ccList) {
        if (cc.parentId && ccIdsSet.has(cc.parentId)) {
          const arr = childrenByParent.get(cc.parentId) ?? [];
          arr.push(cc);
          childrenByParent.set(cc.parentId, arr);
        }
      }

      type RolledCc = {
        rev: number;
        cogs: number;
        opex: number;
        cost: number;
        allocIn: number;
        allocOut: number;
        exReclass: number;
        txns: Set<string>;
      };
      const rolled = new Map<string, RolledCc>();

      const computeRollup = (id: string): RolledCc => {
        const existing = rolled.get(id);
        if (existing) return existing;
        let rev = directRev.get(id) ?? 0;
        let cogs = directCogs.get(id) ?? 0;
        let opex = directOpex.get(id) ?? 0;
        let cost = directCost.get(id) ?? 0;
        let allocIn = allocOffsetIn.get(id) ?? 0;
        let allocOut = allocOffsetOut.get(id) ?? 0;
        let exReclass = directExcludedReclass.get(id) ?? 0;
        const txns = new Set<string>(directTxns.get(id) ?? []);
        for (const ch of childrenByParent.get(id) ?? []) {
          const sub = computeRollup(ch.id);
          rev += sub.rev;
          cogs += sub.cogs;
          opex += sub.opex;
          cost += sub.cost;
          allocIn += sub.allocIn;
          allocOut += sub.allocOut;
          exReclass += sub.exReclass;
          for (const vid of sub.txns) txns.add(vid);
        }
        const res: RolledCc = {
          rev,
          cogs,
          opex,
          cost,
          allocIn,
          allocOut,
          exReclass,
          txns,
        };
        rolled.set(id, res);
        return res;
      };
      for (const cc of ccList) computeRollup(cc.id);

      const ordered: MasterCostCentre[] = [];
      const visit = (parent: string | null) => {
        for (const cc of ccList) {
          const effParent =
            cc.parentId && ccIdsSet.has(cc.parentId) ? cc.parentId : null;
          if (effParent === parent) {
            ordered.push(cc);
            visit(cc.id);
          }
        }
      };
      visit(null);

      // Company Grand Totals sum ONLY roots (parents never double-count children!)
      let totalRootRev = 0;
      let totalRootCogs = 0;
      let totalRootOpex = 0;
      let totalRootCost = 0;
      let totalRootAllocIn = 0;
      let totalRootAllocOut = 0;
      let totalRootExcluded = 0;
      const totalAllTxns = new Set<string>();
      for (const cc of ccList) {
        const isRoot = !cc.parentId || !ccIdsSet.has(cc.parentId);
        if (isRoot) {
          const r = rolled.get(cc.id)!;
          totalRootRev += r.rev;
          totalRootCogs += r.cogs;
          totalRootOpex += r.opex;
          totalRootCost += r.cost;
          totalRootAllocIn += r.allocIn;
          totalRootAllocOut += r.allocOut;
          totalRootExcluded += r.exReclass;
          for (const vid of r.txns) totalAllTxns.add(vid);
        }
      }

      let unallocRev = 0;
      let unallocCogs = 0;
      let unallocOpex = 0;
      let unallocCost = 0;
      const unallocTxns = new Set<string>();
      if (!snap.ccScope.restricted && opts.includeUnassigned !== false) {
        for (const p of snap.postings) {
          if (!allocatedLineIds.has(p.lineId)) {
            unallocTxns.add(p.voucherId);
            if (p.nature === "income") {
              unallocRev += p.creditPaise - p.debitPaise;
            } else {
              const c = p.debitPaise - p.creditPaise;
              unallocCost += c;
              if (
                isCogsVoucherLine({
                  reservedKey: p.reservedKey,
                  nature: p.nature,
                  ledgerName: p.ledgerName,
                  voucherSubtype: p.voucherSubtype,
                })
              )
                unallocCogs += c;
              else unallocOpex += c;
            }
          }
        }
      }

      const totalRootAllocShift = totalRootAllocIn - totalRootAllocOut;
      const grandTotalCost = totalRootCost + unallocCost + totalRootAllocShift;
      const spendDenominator = Math.max(
        0,
        totalRootCost + unallocCost + totalRootAllocShift,
      );
      const rolledBudgetMap = new Map<string, number>();
      const computeBudgetRollup = (id: string): number => {
        const cached = rolledBudgetMap.get(id);
        if (cached !== undefined) return cached;
        const direct = snap.ccBudgetMap.get(id) ?? 0;
        const childrenSum = (childrenByParent.get(id) ?? []).reduce(
          (sum, ch) => sum + computeBudgetRollup(ch.id),
          0,
        );
        const effective = direct > 0 ? direct : childrenSum;
        rolledBudgetMap.set(id, effective);
        return effective;
      };
      let totalBudgetPaise = 0;
      for (const cc of ccList) {
        computeBudgetRollup(cc.id);
      }
      for (const cc of ccList) {
        if (!cc.parentId || !ccIdsSet.has(cc.parentId)) {
          totalBudgetPaise += rolledBudgetMap.get(cc.id) ?? 0;
        }
      }

      const rows: CpcGridRow[] = ordered.map((cc) => {
        const hasChildren = (childrenByParent.get(cc.id)?.length ?? 0) > 0;
        const nodeType: "GROUP_ROLLUP" | "POSTING_CENTRE" = hasChildren
          ? "GROUP_ROLLUP"
          : "POSTING_CENTRE";
        const dCost = directCost.get(cc.id) ?? 0;
        const r = rolled.get(cc.id)!;
        const allocShift = r.allocIn - r.allocOut;
        const netCostPaise = r.cost + allocShift;
        const grossProfitPaise = r.rev - r.cogs;
        const netPnlPaise = r.rev - netCostPaise;
        const grossExp = Math.max(0, netCostPaise);
        const sharePct =
          spendDenominator > 0
            ? `${formatFixed(D(grossExp).div(spendDenominator).times(100), 1)}%`
            : "0.0%";
        const budgetPaise = rolledBudgetMap.get(cc.id) ?? 0;
        const variancePaise = budgetPaise > 0 ? budgetPaise - netCostPaise : 0;
        return {
          id: cc.id,
          depth: cc.depth,
          parentId: cc.parentId,
          nodeType,
          href: `/reports/cc-voucher-register?costCentreId=${cc.id}`,
          meta: {
            nodeType,
            excludedReclassPaise: r.exReclass,
            allocatedInPaise: r.allocIn,
            allocatedOutPaise: r.allocOut,
          },
          cells: {
            name: {
              text: `${"  ".repeat(Math.max(0, cc.depth - 1))}${cc.name}`,
            },
            nodeType: {
              text: hasChildren ? "Roll-up Group" : "Posting Centre",
              value: nodeType,
            },
            revenue: formatMoneyCell(r.rev),
            cogs: formatMoneyCell(r.cogs),
            grossProfit: formatMoneyCell(grossProfitPaise),
            directOpex: formatMoneyCell(r.opex),
            expense: formatMoneyCell(r.cost),
            directExpense: formatMoneyCell(dCost),
            allocatedOffset: formatMoneyCell(allocShift),
            allocatedOverheadsIn: formatMoneyCell(r.allocIn),
            allocatedOverheadsOut: formatMoneyCell(r.allocOut),
            rolledNetCost: formatMoneyCell(netCostPaise),
            sharePercent: { text: sharePct },
            budget: formatMoneyCell(budgetPaise),
            variance: formatMoneyCell(variancePaise),
            txnCount: {
              text: String(r.txns.size),
              value: String(r.txns.size),
            },
            rolledNetPnl: formatMoneyCell(netPnlPaise, true),
            excludedReclass: formatMoneyCell(r.exReclass),
          },
        };
      });

      if (!snap.ccScope.restricted && (unallocCost !== 0 || unallocRev !== 0)) {
        const uSharePct =
          spendDenominator > 0
            ? `${formatFixed(D(Math.max(0, unallocCost)).div(spendDenominator).times(100), 1)}%`
            : "0.0%";
        const uNetPnl = unallocRev - unallocCost;
        rows.push({
          id: "unallocated",
          nodeType: "POSTING_CENTRE",
          cells: {
            name: { text: "Unallocated (P&L lines without Cost Centre)" },
            nodeType: { text: "Unallocated", value: "POSTING_CENTRE" },
            revenue: formatMoneyCell(unallocRev),
            cogs: formatMoneyCell(unallocCogs),
            grossProfit: formatMoneyCell(unallocRev - unallocCogs),
            directOpex: formatMoneyCell(unallocOpex),
            expense: formatMoneyCell(unallocCost),
            directExpense: formatMoneyCell(unallocCost),
            allocatedOffset: formatMoneyCell(0),
            allocatedOverheadsIn: formatMoneyCell(0),
            allocatedOverheadsOut: formatMoneyCell(0),
            rolledNetCost: formatMoneyCell(unallocCost),
            sharePercent: { text: uSharePct },
            budget: formatMoneyCell(0),
            variance: formatMoneyCell(0),
            txnCount: {
              text: String(unallocTxns.size),
              value: String(unallocTxns.size),
            },
            rolledNetPnl: formatMoneyCell(uNetPnl, true),
            excludedReclass: formatMoneyCell(0),
          },
        });
      }

      const grandRev = totalRootRev + unallocRev;
      const grandCogs = totalRootCogs + unallocCogs;
      const grandOpex = totalRootOpex + unallocOpex;
      const grandDirectCost = totalRootCost + unallocCost;
      const grandGrossProfit = grandRev - grandCogs;
      const grandNetPnl = grandRev - grandTotalCost;

      return {
        reportId: "cc-summary",
        title: "Cost Centre Summary",
        subtitle: `${snap.fromDate} to ${snap.toDate} (${snap.allocationMode === "post_allocation" ? "Post-allocation" : "Pre-allocation"})`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.ccScope.restricted,
        columns: [
          { key: "name", label: "Cost Centre" },
          { key: "nodeType", label: "Level" },
          { key: "revenue", label: "Revenue", numeric: true },
          { key: "cogs", label: "COGS", numeric: true },
          { key: "directOpex", label: "Direct OpEx", numeric: true },
          { key: "expense", label: "Direct Cost", numeric: true },
          { key: "allocatedOffset", label: "Cycle Alloc (Net)", numeric: true },
          { key: "rolledNetCost", label: "Total Net Cost", numeric: true },
          { key: "sharePercent", label: "% Spend", numeric: true },
          { key: "budget", label: "Budget", numeric: true },
          { key: "variance", label: "Variance", numeric: true },
          { key: "txnCount", label: "Txns", numeric: true },
          { key: "rolledNetPnl", label: "Net Contribution", numeric: true },
        ],
        rows,
        footer: {
          name: { text: "Company Total (Non-Duplicated)" },
          nodeType: { text: "Consolidated" },
          revenue: formatMoneyCell(grandRev),
          cogs: formatMoneyCell(grandCogs),
          grossProfit: formatMoneyCell(grandGrossProfit),
          directOpex: formatMoneyCell(grandOpex),
          expense: formatMoneyCell(grandDirectCost),
          directExpense: formatMoneyCell(grandDirectCost),
          allocatedOffset: formatMoneyCell(totalRootAllocShift),
          allocatedOverheadsIn: formatMoneyCell(totalRootAllocIn),
          allocatedOverheadsOut: formatMoneyCell(totalRootAllocOut),
          rolledNetCost: formatMoneyCell(grandTotalCost),
          sharePercent: { text: spendDenominator > 0 ? "100.0%" : "0.0%" },
          budget: formatMoneyCell(totalBudgetPaise),
          variance: formatMoneyCell(
            totalBudgetPaise > 0 ? totalBudgetPaise - grandTotalCost : 0,
          ),
          txnCount: {
            text: String(totalAllTxns.size + unallocTxns.size),
            value: String(totalAllTxns.size + unallocTxns.size),
          },
          rolledNetPnl: formatMoneyCell(grandNetPnl, true),
          excludedReclass: formatMoneyCell(totalRootExcluded),
        },
        stats: [
          { label: "Cost Centres", value: String(ccList.length) },
          {
            label: "P&L Revenue",
            value: formatInrText(paiseToMoney(grandRev)),
          },
          {
            label: "Total Net Cost",
            value: formatInrText(paiseToMoney(grandTotalCost)),
          },
          {
            label: "Excluded Reclass",
            value: formatInrText(paiseToMoney(totalRootExcluded)),
          },
        ],
        notice: snap.ccScope.restricted
          ? "Filtered to cost centres assigned to your user account."
          : totalRootExcluded > 0
            ? "Perpetual inventory reclassifications are excluded from P&L totals and audited in Voucher Register & GL Reconciliation."
            : null,
      };
    },
  );
}

/** 2. Cost Centre P&L Statement (Strict Account-Nature Polarity) */
export async function getCostCentrePnlReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const catId = opts.costCategoryId ?? snap.primaryCatId;
      const allowedCc = new Set(
        snap.costCentres
          .filter(
            (c) =>
              !snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id),
          )
          .map((c) => c.id),
      );
      const targetCcId = opts.costCentreId ?? null;
      if (targetCcId && !allowedCc.has(targetCcId)) {
        return {
          reportId: "cc-pnl",
          title: "Cost Centre Profit & Loss",
          subtitle: `${snap.fromDate} to ${snap.toDate}`,
          allocationMode: snap.allocationMode,
          restrictedScope: snap.ccScope.restricted,
          columns: [
            { key: "group", label: "Group / Ledger" },
            { key: "income", label: "Income", numeric: true },
            { key: "expense", label: "Expense", numeric: true },
            { key: "net", label: "Net", numeric: true },
          ],
          rows: [],
          stats: [],
          notice: "You do not have access to this cost centre.",
        };
      }

      const targetCcSubtreeIds = targetCcId
        ? new Set(
            snap.costCentres
              .filter(
                (c) =>
                  allowedCc.has(c.id) &&
                  (c.id === targetCcId || c.path.includes(`/${targetCcId}/`)),
              )
              .map((c) => c.id),
          )
        : null;

      const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
      const byKey = new Map<
        string,
        {
          nature: string;
          groupLabel: string;
          groupName: string;
          ledgerName: string;
          incPaise: number;
          expPaise: number;
        }
      >();

      for (const a of snap.allocs) {
        if (a.costCategoryId !== catId) continue;
        if (!allowedCc.has(a.costCentreId)) continue;
        if (targetCcSubtreeIds && !targetCcSubtreeIds.has(a.costCentreId))
          continue;
        const p = postingMap.get(a.voucherLineId);
        if (!p) continue;
        const key = `${p.nature}|${p.accountGroupId}|${p.accountId}`;
        const existing = byKey.get(key) ?? {
          nature: p.nature,
          groupLabel:
            p.nature === "income"
              ? "Revenue"
              : isCogsVoucherLine({
                    reservedKey: p.reservedKey,
                    nature: p.nature,
                    ledgerName: p.ledgerName,
                    voucherSubtype: p.voucherSubtype,
                  })
                ? "Cost of Goods Sold"
                : "Operating Expenses",
          groupName: p.accountGroupName,
          ledgerName: p.ledgerName,
          incPaise: 0,
          expPaise: 0,
        };
        if (p.nature === "income") {
          existing.incPaise +=
            p.creditPaise >= p.debitPaise ? a.amountPaise : -a.amountPaise;
        } else {
          existing.expPaise +=
            p.debitPaise >= p.creditPaise ? a.amountPaise : -a.amountPaise;
        }
        byKey.set(key, existing);
      }

      let cycleShiftExpPaise = 0;
      for (const rc of snap.reclassRows) {
        if (targetCcSubtreeIds) {
          if (targetCcSubtreeIds.has(rc.fromCostCentreId))
            cycleShiftExpPaise -= rc.amountPaise;
          if (targetCcSubtreeIds.has(rc.toCostCentreId))
            cycleShiftExpPaise += rc.amountPaise;
        } else {
          if (allowedCc.has(rc.fromCostCentreId))
            cycleShiftExpPaise -= rc.amountPaise;
          if (allowedCc.has(rc.toCostCentreId))
            cycleShiftExpPaise += rc.amountPaise;
        }
      }

      let totInc = 0;
      let totExp = 0;
      const rows: CpcGridRow[] = Array.from(byKey.entries()).map(([key, v]) => {
        totInc += v.incPaise;
        totExp += v.expPaise;
        return {
          id: key,
          group: v.groupLabel,
          cells: {
            group: { text: `${v.ledgerName} (${v.groupName})` },
            income: formatMoneyCell(v.incPaise),
            expense: formatMoneyCell(v.expPaise),
            net: formatMoneyCell(v.incPaise - v.expPaise, true),
          },
        };
      });

      if (cycleShiftExpPaise !== 0) {
        totExp += cycleShiftExpPaise;
        rows.push({
          id: "cycle-reclass",
          group: "Allocated Overheads",
          cells: {
            group: { text: "Internal overhead cycle allocations" },
            income: formatMoneyCell(0),
            expense: formatMoneyCell(cycleShiftExpPaise),
            net: formatMoneyCell(-cycleShiftExpPaise, true),
          },
        });
      }

      const ccTitle = targetCcId
        ? (snap.costCentres.find((c) => c.id === targetCcId)?.name ??
          "Selected Cost Centre")
        : "All Cost Centres";

      return {
        reportId: "cc-pnl",
        title: `Cost Centre P&L — ${ccTitle}`,
        subtitle: `${snap.fromDate} to ${snap.toDate}`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.ccScope.restricted,
        columns: [
          { key: "group", label: "Particulars" },
          { key: "income", label: "Revenue", numeric: true },
          { key: "expense", label: "Cost / Expense", numeric: true },
          { key: "net", label: "Net Impact", numeric: true },
        ],
        rows,
        footer: {
          group: { text: "Net Contribution" },
          income: formatMoneyCell(totInc),
          expense: formatMoneyCell(totExp),
          net: formatMoneyCell(totInc - totExp),
        },
        stats: [
          { label: "Total Revenue", value: paiseToMoney(totInc) },
          { label: "Total Cost", value: paiseToMoney(totExp) },
          { label: "Net Contribution", value: paiseToMoney(totInc - totExp) },
        ],
        notice: null,
      };
    },
  );
}

/** 3. Cost Centre Account Group Breakup (Dual Mode: Management Presentation vs Ledger Dr/Cr) */
export async function getCostCentreBreakupReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  const presentation: CpcBreakupPresentationMode =
    opts.breakupPresentation ?? "management";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const catId = opts.costCategoryId ?? snap.primaryCatId;
    const ccList = snap.costCentres.filter(
      (c) =>
        c.categoryId === catId &&
        (!snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id)),
    );
    const ccSet = new Set(ccList.map((c) => c.id));
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));

    type GroupBucket = {
      groupId: string;
      groupName: string;
      nature: string;
      reservedKey: string | null;
      sectionOrder: number;
      sectionLabel: string;
      // Positive natural management figure per CC:
      // - Revenue: +credit - debit
      // - COGS / Expense: +debit - credit
      // - Cycle alloc: +in -out (cost side)
      mgmtTotalPaise: number;
      mgmtByCc: Map<string, number>;
      // Ledger Dr - Cr signed (Credit > 0 for ledger view sign display)
      ledgerSignedTotalPaise: number;
      ledgerSignedByCc: Map<string, number>;
    };

    const matrix = new Map<string, GroupBucket>();
    const ensureGroup = (
      groupId: string,
      groupName: string,
      nature: string,
      reservedKey: string | null,
      ledgerName?: string | null,
      voucherSubtype?: string | null,
      isAlloc = false,
    ): GroupBucket => {
      const ex = matrix.get(groupId);
      if (ex) return ex;
      const isCogs =
        !isAlloc &&
        isCogsVoucherLine({
          reservedKey,
          nature,
          ledgerName,
          voucherSubtype,
        });
      const sectionOrder = isAlloc
        ? 4
        : nature === "income"
          ? 1
          : isCogs
            ? 2
            : 3;
      const sectionLabel = isAlloc
        ? "Allocated Overheads"
        : nature === "income"
          ? "Revenue"
          : isCogs
            ? "Cost of Goods Sold"
            : "Operating Expenses";
      const created: GroupBucket = {
        groupId,
        groupName,
        nature,
        reservedKey,
        sectionOrder,
        sectionLabel,
        mgmtTotalPaise: 0,
        mgmtByCc: new Map<string, number>(),
        ledgerSignedTotalPaise: 0,
        ledgerSignedByCc: new Map<string, number>(),
      };
      matrix.set(groupId, created);
      return created;
    };

    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId || !ccSet.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      const entry = ensureGroup(
        p.accountGroupId,
        p.accountGroupName,
        p.nature,
        p.reservedKey,
        p.ledgerName,
        p.voucherSubtype,
      );
      const isCredit = p.creditPaise >= p.debitPaise;
      const creditMinusDebit = isCredit ? a.amountPaise : -a.amountPaise;
      const mgmtVal =
        p.nature === "income" ? creditMinusDebit : -creditMinusDebit;

      entry.mgmtTotalPaise += mgmtVal;
      entry.mgmtByCc.set(
        a.costCentreId,
        (entry.mgmtByCc.get(a.costCentreId) ?? 0) + mgmtVal,
      );
      entry.ledgerSignedTotalPaise += creditMinusDebit;
      entry.ledgerSignedByCc.set(
        a.costCentreId,
        (entry.ledgerSignedByCc.get(a.costCentreId) ?? 0) + creditMinusDebit,
      );
    }

    const groupNameMap = new Map<string, string>();
    for (const g of snap.groupMap.values()) {
      groupNameMap.set(g.id, g.name);
    }
    for (const rc of snap.reclassRows) {
      const grpId = rc.sourceAccountGroupId
        ? `alloc::${rc.sourceAccountGroupId}`
        : "__cycle_alloc__";
      const grpName = rc.sourceAccountGroupId
        ? `${groupNameMap.get(rc.sourceAccountGroupId) ?? "Overhead"} (Allocated)`
        : "Allocated Overheads";
      const entry = ensureGroup(
        grpId,
        grpName,
        "expense",
        null,
        null,
        null,
        true,
      );
      if (ccSet.has(rc.fromCostCentreId)) {
        entry.mgmtTotalPaise -= rc.amountPaise;
        entry.mgmtByCc.set(
          rc.fromCostCentreId,
          (entry.mgmtByCc.get(rc.fromCostCentreId) ?? 0) - rc.amountPaise,
        );
        entry.ledgerSignedTotalPaise += rc.amountPaise;
        entry.ledgerSignedByCc.set(
          rc.fromCostCentreId,
          (entry.ledgerSignedByCc.get(rc.fromCostCentreId) ?? 0) +
            rc.amountPaise,
        );
      }
      if (ccSet.has(rc.toCostCentreId)) {
        entry.mgmtTotalPaise += rc.amountPaise;
        entry.mgmtByCc.set(
          rc.toCostCentreId,
          (entry.mgmtByCc.get(rc.toCostCentreId) ?? 0) + rc.amountPaise,
        );
        entry.ledgerSignedTotalPaise -= rc.amountPaise;
        entry.ledgerSignedByCc.set(
          rc.toCostCentreId,
          (entry.ledgerSignedByCc.get(rc.toCostCentreId) ?? 0) - rc.amountPaise,
        );
      }
    }

    const activeCcs = ccList.slice(0, 10);
    const overflowCcIds = new Set(ccList.slice(10).map((c) => c.id));
    const hasOverflowCcs = overflowCcIds.size > 0;
    const columns: CpcGridColumn[] = [
      { key: "accountGroup", label: "Account Group" },
      ...activeCcs.map((c) => ({ key: c.id, label: c.name, numeric: true })),
      ...(hasOverflowCcs
        ? [{ key: "__other__", label: "Other Centres", numeric: true }]
        : []),
      { key: "total", label: "Total", numeric: true },
    ];

    const formatDrCrCell = (
      creditMinusDebit: number,
      strong = false,
    ): CpcGridCell => {
      if (creditMinusDebit === 0) {
        return { text: "₹0.00", value: "0.00", paise: 0, side: "Even", strong };
      }
      if (creditMinusDebit > 0) {
        const m = paiseToMoney(creditMinusDebit);
        return {
          text: `${formatInrText(m)} Cr`,
          value: m,
          paise: creditMinusDebit,
          side: "Cr",
          strong,
        };
      }
      const m = paiseToMoney(-creditMinusDebit);
      return {
        text: `${formatInrText(m)} Dr`,
        value: paiseToMoney(creditMinusDebit),
        paise: creditMinusDebit,
        side: "Dr",
        strong,
      };
    };

    const sortedGroups = Array.from(matrix.values()).sort(
      (a, b) =>
        a.sectionOrder - b.sectionOrder ||
        a.groupName.localeCompare(b.groupName),
    );

    const revByCc = new Map<string, number>();
    const cogsByCc = new Map<string, number>();
    const expByCc = new Map<string, number>();
    let totRev = 0;
    let totCogs = 0;
    let totOtherExp = 0;
    let revOverflow = 0;
    let cogsOverflow = 0;
    let expOverflow = 0;

    const rows: CpcGridRow[] = [];
    let insertedGrossProfit = false;

    const pushGroupRow = (row: GroupBucket) => {
      const cells: CpcGridRow["cells"] = {
        accountGroup: { text: row.groupName },
        total:
          presentation === "management"
            ? formatMoneyCell(row.mgmtTotalPaise, true)
            : formatDrCrCell(row.ledgerSignedTotalPaise, true),
      };
      if (row.sectionOrder === 1) totRev += row.mgmtTotalPaise;
      else if (row.sectionOrder === 2) totCogs += row.mgmtTotalPaise;
      else totOtherExp += row.mgmtTotalPaise;

      for (const cc of activeCcs) {
        const mVal = row.mgmtByCc.get(cc.id) ?? 0;
        const lVal = row.ledgerSignedByCc.get(cc.id) ?? 0;
        cells[cc.id] =
          presentation === "management"
            ? formatMoneyCell(mVal)
            : formatDrCrCell(lVal);
        if (row.sectionOrder === 1)
          revByCc.set(cc.id, (revByCc.get(cc.id) ?? 0) + mVal);
        else if (row.sectionOrder === 2)
          cogsByCc.set(cc.id, (cogsByCc.get(cc.id) ?? 0) + mVal);
        else expByCc.set(cc.id, (expByCc.get(cc.id) ?? 0) + mVal);
      }
      if (hasOverflowCcs) {
        let otherM = 0;
        let otherL = 0;
        for (const oid of overflowCcIds) {
          otherM += row.mgmtByCc.get(oid) ?? 0;
          otherL += row.ledgerSignedByCc.get(oid) ?? 0;
        }
        cells.__other__ =
          presentation === "management"
            ? formatMoneyCell(otherM)
            : formatDrCrCell(otherL);
        if (row.sectionOrder === 1) revOverflow += otherM;
        else if (row.sectionOrder === 2) cogsOverflow += otherM;
        else expOverflow += otherM;
      }
      rows.push({ id: row.groupId, group: row.sectionLabel, cells });
    };

    const pushSummaryRow = (
      id: string,
      label: string,
      valByCc: (ccId: string) => number,
      overflowVal: number,
      totalVal: number,
    ) => {
      const cells: CpcGridRow["cells"] = {
        accountGroup: { text: label, strong: true },
        total:
          presentation === "management"
            ? formatMoneyCell(totalVal, true)
            : formatDrCrCell(totalVal, true),
      };
      for (const cc of activeCcs) {
        const v = valByCc(cc.id);
        cells[cc.id] =
          presentation === "management"
            ? formatMoneyCell(v, true)
            : formatDrCrCell(v, true);
      }
      if (hasOverflowCcs) {
        cells.__other__ =
          presentation === "management"
            ? formatMoneyCell(overflowVal, true)
            : formatDrCrCell(overflowVal, true);
      }
      rows.push({
        id,
        group: "Summary",
        meta: { isComputedSummary: true },
        cells,
      });
    };

    for (const grp of sortedGroups) {
      if (
        !insertedGrossProfit &&
        grp.sectionOrder >= 3 &&
        (totRev !== 0 || totCogs !== 0)
      ) {
        insertedGrossProfit = true;
        const gpTot = totRev - totCogs;
        const gpPct =
          totRev !== 0
            ? ` (${formatFixed(D(gpTot).div(totRev).times(100), 2)}%)`
            : "";
        pushSummaryRow(
          "__gross_profit__",
          `Gross Profit${gpPct}`,
          (id) => (revByCc.get(id) ?? 0) - (cogsByCc.get(id) ?? 0),
          revOverflow - cogsOverflow,
          gpTot,
        );
      }
      pushGroupRow(grp);
    }

    if (
      presentation === "management" &&
      !insertedGrossProfit &&
      (totRev !== 0 || totCogs !== 0)
    ) {
      const gpTot = totRev - totCogs;
      const gpPct =
        totRev !== 0
          ? ` (${formatFixed(D(gpTot).div(totRev).times(100), 2)}%)`
          : "";
      pushSummaryRow(
        "__gross_profit__",
        `Gross Profit${gpPct}`,
        (id) => (revByCc.get(id) ?? 0) - (cogsByCc.get(id) ?? 0),
        revOverflow - cogsOverflow,
        gpTot,
      );
    }

    const netContributionTotal = totRev - totCogs - totOtherExp;
    const footer: Record<string, CpcGridCell> = {
      accountGroup: { text: "Net Contribution", strong: true },
    };
    for (const cc of activeCcs) {
      const ccNet =
        (revByCc.get(cc.id) ?? 0) -
        (cogsByCc.get(cc.id) ?? 0) -
        (expByCc.get(cc.id) ?? 0);
      footer[cc.id] =
        presentation === "management"
          ? formatMoneyCell(ccNet, true)
          : formatDrCrCell(ccNet, true);
    }
    if (hasOverflowCcs) {
      const ovNet = revOverflow - cogsOverflow - expOverflow;
      footer.__other__ =
        presentation === "management"
          ? formatMoneyCell(ovNet, true)
          : formatDrCrCell(ovNet, true);
    }
    footer.total =
      presentation === "management"
        ? formatMoneyCell(netContributionTotal, true)
        : formatDrCrCell(netContributionTotal, true);

    return {
      reportId: "cc-breakup",
      title: "Cost Centre Breakup by Account Group",
      subtitle: `${snap.fromDate} to ${snap.toDate} (${presentation === "management" ? "Management View" : "Ledger Movement Dr/Cr"})`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted,
      columns,
      rows,
      footer,
      meta: { presentation },
      stats: [
        { label: "Groups Covered", value: String(sortedGroups.length) },
        { label: "Net Revenue", value: formatInrText(paiseToMoney(totRev)) },
        {
          label: "Gross Profit",
          value: formatInrText(paiseToMoney(totRev - totCogs)),
        },
        {
          label: "Net Contribution",
          value: formatInrText(paiseToMoney(netContributionTotal)),
        },
      ],
      notice:
        presentation === "management"
          ? "Showing Management Presentation (positive Revenue, COGS, and Expenses)."
          : "Showing Ledger Movement Polarity (Cr = Credit, Dr = Debit).",
    };
  });
}

/** 4. Cost Centre Voucher Register (Audit-Grade Enriched Register) */
export async function getCostCentreVoucherRegisterReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  const filterMode: CpcRegisterFilterMode = opts.registerFilter ?? "all";
  const includeExcluded = opts.includeExcluded !== false;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const ccMap = new Map(snap.costCentres.map((c) => [c.id, c]));
    const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));
    const allLineMap = new Map<string, RawPostingLine>();
    for (const p of snap.postings) allLineMap.set(p.lineId, p);
    for (const ex of snap.excludedPostings) allLineMap.set(ex.lineId, ex);

    type RegisterItem = {
      id: string;
      voucherId: string;
      date: string;
      voucherNumber: string;
      voucherType: string;
      sourceVoucherRef: string;
      grnRef: string;
      stockItem: string;
      qtyUom: string;
      warehouse: string;
      accountGroup: string;
      accountId: string;
      ledger: string;
      costCentreId: string | null;
      costCentre: string;
      profitCentreId: string | null;
      profitCentre: string;
      share: string;
      debitPaise: number;
      creditPaise: number;
      transactionClass: CpcTransactionClass;
      transactionClassLabel: string;
      pnlImpactStatus: PnlImpactStatus;
      pnlImpactLabel: string;
      isReversal: boolean;
    };

    const items: RegisterItem[] = [];
    const seenAllocatedLineIds = new Set<string>();

    for (const a of snap.allocs) {
      const p = allLineMap.get(a.voucherLineId);
      if (!p) continue;
      if (!includeExcluded && p.classified.isExcludedFromPnl) {
        continue;
      }
      if (
        p.classified.isExcludedFromPnl &&
        p.transactionClass !== "INVENTORY_RECLASSIFICATION" &&
        !opts.costCentreId
      ) {
        // Keep INVENTORY_RECLASSIFICATION visible by default; filter noisy BS control lines unless specifically selected
        continue;
      }
      if (
        snap.ccScope.restricted &&
        !snap.ccScope.allowedIds.has(a.costCentreId)
      ) {
        continue;
      }
      if (opts.costCentreId && a.costCentreId !== opts.costCentreId) continue;
      if (opts.costCategoryId && a.costCategoryId !== opts.costCategoryId)
        continue;
      if (opts.profitCentreId && p.profitCentreId !== opts.profitCentreId)
        continue;

      seenAllocatedLineIds.add(a.voucherLineId);
      const isCredit = p.creditPaise >= p.debitPaise;
      items.push({
        id: `${a.voucherLineId}-${a.costCentreId}-${items.length}`,
        voucherId: p.voucherId,
        date: p.date,
        voucherNumber: p.voucherNumber,
        voucherType: p.voucherType,
        sourceVoucherRef: p.sourceVoucherNumber ?? "—",
        grnRef: p.grnNumber ?? "—",
        stockItem: p.stockItemSummary ?? "—",
        qtyUom: p.qtyUomSummary ?? "—",
        warehouse: p.warehouseSummary ?? "—",
        accountGroup: p.accountGroupName,
        accountId: p.accountId,
        ledger: p.ledgerName,
        costCentreId: a.costCentreId,
        costCentre: ccMap.get(a.costCentreId)?.name ?? "Cost Centre",
        profitCentreId: p.profitCentreId,
        profitCentre:
          p.profitCentreId && !p.isSystemPc
            ? (pcMap.get(p.profitCentreId)?.name ?? "—")
            : "—",
        share: `${formatMoney(a.sharePercent || "0")}%`,
        debitPaise: isCredit ? 0 : a.amountPaise,
        creditPaise: isCredit ? a.amountPaise : 0,
        transactionClass: p.transactionClass,
        transactionClassLabel: p.classified.badgeLabel,
        pnlImpactStatus: p.pnlImpactStatus,
        pnlImpactLabel: p.classified.impactLabel,
        isReversal:
          p.voucherStatus === "reversed" ||
          p.isCancelled ||
          p.voucherType === "credit_note" ||
          p.voucherSubtype === "stock_perpetual_journal_reversal",
      });
    }

    // Also include unallocated INVENTORY_RECLASSIFICATION lines when no specific CC filter blocks them
    if (includeExcluded && !opts.costCentreId && !snap.ccScope.restricted) {
      for (const p of snap.excludedPostings) {
        if (seenAllocatedLineIds.has(p.lineId)) continue;
        if (p.transactionClass !== "INVENTORY_RECLASSIFICATION") continue;
        if (opts.profitCentreId && p.profitCentreId !== opts.profitCentreId)
          continue;
        items.push({
          id: `${p.lineId}-reclass-${items.length}`,
          voucherId: p.voucherId,
          date: p.date,
          voucherNumber: p.voucherNumber,
          voucherType: p.voucherType,
          sourceVoucherRef: p.sourceVoucherNumber ?? "—",
          grnRef: p.grnNumber ?? "—",
          stockItem: p.stockItemSummary ?? "—",
          qtyUom: p.qtyUomSummary ?? "—",
          warehouse: p.warehouseSummary ?? "—",
          accountGroup: p.accountGroupName,
          accountId: p.accountId,
          ledger: p.ledgerName,
          costCentreId: null,
          costCentre: "—",
          profitCentreId: p.profitCentreId,
          profitCentre:
            p.profitCentreId && !p.isSystemPc
              ? (pcMap.get(p.profitCentreId)?.name ?? "—")
              : "—",
          share: "—",
          debitPaise: p.debitPaise,
          creditPaise: p.creditPaise,
          transactionClass: p.transactionClass,
          transactionClassLabel: p.classified.badgeLabel,
          pnlImpactStatus: p.pnlImpactStatus,
          pnlImpactLabel: p.classified.impactLabel,
          isReversal:
            p.voucherStatus === "reversed" ||
            p.voucherSubtype === "stock_perpetual_journal_reversal",
        });
      }
    }

    // Also include Overhead Cycle Allocations in post_allocation mode
    for (const rc of snap.reclassRows) {
      const fromMatchesCc =
        !opts.costCentreId || rc.fromCostCentreId === opts.costCentreId;
      const toMatchesCc =
        !opts.costCentreId || rc.toCostCentreId === opts.costCentreId;
      const srcGrpName = rc.sourceAccountGroupId
        ? (snap.groupMap.get(rc.sourceAccountGroupId)?.name ?? "Overheads")
        : "Overheads";
      if (
        fromMatchesCc &&
        (!snap.ccScope.restricted ||
          snap.ccScope.allowedIds.has(rc.fromCostCentreId))
      ) {
        const fromCc = ccMap.get(rc.fromCostCentreId);
        const fromPc = fromCc?.defaultProfitCentreId
          ? (pcMap.get(fromCc.defaultProfitCentreId)?.name ?? "—")
          : "—";
        items.push({
          id: `cycle-out-${rc.id}`,
          voucherId: rc.runId,
          date: rc.effectiveDate,
          voucherNumber: `ALLOC/${rc.periodMonth}`,
          voucherType: "allocation_cycle",
          sourceVoucherRef: "Cycle Allocation",
          grnRef: "—",
          stockItem: "—",
          qtyUom: "—",
          warehouse: "—",
          accountGroup: srcGrpName,
          accountId: rc.sourceAccountGroupId ?? "alloc",
          ledger: "Overhead Recovery Out",
          costCentreId: rc.fromCostCentreId,
          costCentre: fromCc?.name ?? "Sender CC",
          profitCentreId: fromCc?.defaultProfitCentreId ?? null,
          profitCentre: fromPc,
          share: "100.00%",
          debitPaise: 0,
          creditPaise: rc.amountPaise,
          transactionClass: "OVERHEAD_ALLOCATION_OUT",
          transactionClassLabel: "Overhead Allocation Out",
          pnlImpactStatus: "INCLUDED_ALLOCATION",
          pnlImpactLabel: "Included (Allocation)",
          isReversal: false,
        });
      }
      if (
        toMatchesCc &&
        (!snap.ccScope.restricted ||
          snap.ccScope.allowedIds.has(rc.toCostCentreId))
      ) {
        const toCc = ccMap.get(rc.toCostCentreId);
        const toPc = toCc?.defaultProfitCentreId
          ? (pcMap.get(toCc.defaultProfitCentreId)?.name ?? "—")
          : "—";
        items.push({
          id: `cycle-in-${rc.id}`,
          voucherId: rc.runId,
          date: rc.effectiveDate,
          voucherNumber: `ALLOC/${rc.periodMonth}`,
          voucherType: "allocation_cycle",
          sourceVoucherRef: "Cycle Allocation",
          grnRef: "—",
          stockItem: "—",
          qtyUom: "—",
          warehouse: "—",
          accountGroup: srcGrpName,
          accountId: rc.sourceAccountGroupId ?? "alloc",
          ledger: "Overhead Allocation In",
          costCentreId: rc.toCostCentreId,
          costCentre: toCc?.name ?? "Receiver CC",
          profitCentreId: toCc?.defaultProfitCentreId ?? null,
          profitCentre: toPc,
          share: "100.00%",
          debitPaise: rc.amountPaise,
          creditPaise: 0,
          transactionClass: "OVERHEAD_ALLOCATION_IN",
          transactionClassLabel: "Overhead Allocation In",
          pnlImpactStatus: "INCLUDED_ALLOCATION",
          pnlImpactLabel: "Included (Allocation)",
          isReversal: false,
        });
      }
    }

    let filtered = items;
    if (filterMode === "pnl_active") {
      filtered = items.filter(
        (it) =>
          it.pnlImpactStatus === "INCLUDED_PNL" ||
          it.pnlImpactStatus === "INCLUDED_ALLOCATION",
      );
    } else if (filterMode === "excluded") {
      filtered = items.filter(
        (it) =>
          it.pnlImpactStatus === "EXCLUDED_INVENTORY_RECLASS" ||
          it.pnlImpactStatus === "EXCLUDED_BALANCE_SHEET" ||
          it.pnlImpactStatus === "EXCLUDED_STATISTICAL",
      );
    } else if (filterMode === "reversals") {
      filtered = items.filter((it) => it.isReversal);
    }

    if (opts.includeNetZeroPairs === false) {
      const netBalanceByKey = new Map<string, number>();
      for (const it of filtered) {
        const signed = it.creditPaise - it.debitPaise;
        const k = `${it.costCentreId ?? "none"}::${it.accountId}`;
        netBalanceByKey.set(k, (netBalanceByKey.get(k) ?? 0) + signed);
      }
      filtered = filtered.filter((it) => {
        const k = `${it.costCentreId ?? "none"}::${it.accountId}`;
        return (netBalanceByKey.get(k) ?? 0) !== 0;
      });
    }

    filtered.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.voucherNumber.localeCompare(a.voucherNumber),
    );

    let totalDr = 0;
    let totalCr = 0;
    let pnlActiveDr = 0;
    let pnlActiveCr = 0;
    let excludedCount = 0;

    const rows: CpcGridRow[] = filtered.map((it) => {
      totalDr += it.debitPaise;
      totalCr += it.creditPaise;
      if (
        it.pnlImpactStatus === "INCLUDED_PNL" ||
        it.pnlImpactStatus === "INCLUDED_ALLOCATION"
      ) {
        pnlActiveDr += it.debitPaise;
        pnlActiveCr += it.creditPaise;
      } else {
        excludedCount++;
      }
      return {
        id: it.id,
        href:
          it.voucherType === "allocation_cycle"
            ? "/accounting/cost-allocation"
            : `/vouchers/${it.voucherId}`,
        meta: {
          transactionClass: it.transactionClass,
          pnlImpactStatus: it.pnlImpactStatus,
        },
        cells: {
          date: { text: it.date },
          voucherNumber: { text: it.voucherNumber },
          voucherType: { text: it.voucherType },
          sourceVoucherRef: { text: it.sourceVoucherRef },
          grnRef: { text: it.grnRef },
          stockItem: { text: it.stockItem },
          qtyUom: { text: it.qtyUom },
          warehouse: { text: it.warehouse },
          accountGroup: { text: it.accountGroup },
          ledger: { text: it.ledger },
          costCentre: { text: it.costCentre },
          profitCentre: { text: it.profitCentre },
          share: { text: it.share },
          debit: formatMoneyCell(it.debitPaise),
          credit: formatMoneyCell(it.creditPaise),
          transactionClass: {
            text: it.transactionClassLabel,
            value: it.transactionClass,
          },
          pnlImpactIndicator: {
            text: it.pnlImpactLabel,
            value: it.pnlImpactStatus,
          },
        },
      };
    });

    return {
      reportId: "cc-voucher-register",
      title: "Cost & Profit Centre Audit Voucher Register",
      subtitle: `${snap.fromDate} to ${snap.toDate}`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted,
      columns: [
        { key: "date", label: "Date" },
        { key: "voucherNumber", label: "Voucher #" },
        { key: "voucherType", label: "Type" },
        { key: "sourceVoucherRef", label: "Source Ref" },
        { key: "grnRef", label: "GRN / DN Ref" },
        { key: "stockItem", label: "Stock Item" },
        { key: "qtyUom", label: "Qty & UOM", numeric: true },
        { key: "warehouse", label: "Warehouse" },
        { key: "accountGroup", label: "Account Group" },
        { key: "ledger", label: "Ledger" },
        { key: "costCentre", label: "Cost Centre" },
        { key: "profitCentre", label: "Profit Centre" },
        { key: "share", label: "Share %", numeric: true },
        { key: "debit", label: "Debit", numeric: true },
        { key: "credit", label: "Credit", numeric: true },
        { key: "transactionClass", label: "Classification" },
        { key: "pnlImpactIndicator", label: "P&L Impact" },
      ],
      rows,
      footer: {
        date: { text: `${rows.length} entries` },
        voucherNumber: { text: "" },
        voucherType: { text: "" },
        sourceVoucherRef: { text: "" },
        grnRef: { text: "" },
        stockItem: { text: "" },
        qtyUom: { text: "" },
        warehouse: { text: "" },
        accountGroup: { text: "" },
        ledger: { text: "" },
        costCentre: { text: "" },
        profitCentre: { text: "" },
        share: { text: "" },
        debit: formatMoneyCell(totalDr),
        credit: formatMoneyCell(totalCr),
        transactionClass: { text: `${excludedCount} excluded` },
        pnlImpactIndicator: {
          text: `P&L Net ${formatInrText(paiseToMoney(pnlActiveCr - pnlActiveDr))}`,
        },
      },
      stats: [
        { label: "Total Debits", value: paiseToMoney(totalDr) },
        { label: "Total Credits", value: paiseToMoney(totalCr) },
        {
          label: "P&L Active Net",
          value: formatInrText(paiseToMoney(pnlActiveCr - pnlActiveDr)),
        },
        { label: "Excluded Entries", value: String(excludedCount) },
      ],
      notice: null,
    };
  });
}

/** Helper to compute Profit Centre buckets */
function computeProfitCentreStats(
  snap: Awaited<ReturnType<typeof loadCpcReportSnapshotInTx>>,
) {
  const pcById = new Map(snap.profitCentres.map((p) => [p.id, p]));
  const ccById = new Map(snap.costCentres.map((c) => [c.id, c]));

  type Bucket = {
    id: string;
    name: string;
    isSystem: boolean;
    revenuePaise: number;
    directCostPaise: number;
    indirectExpensePaise: number;
    allocatedOverheadPaise: number;
  };
  const buckets = new Map<string, Bucket>();
  const ensureBucket = (pcId: string | null): Bucket => {
    const normalizedId = pcId ?? snap.unassignedPcId;
    const ex = buckets.get(normalizedId);
    if (ex) return ex;
    const pc = pcById.get(normalizedId);
    const b: Bucket = {
      id: normalizedId,
      name: pc ? pc.name : "Unallocated (No Profit Centre)",
      isSystem: pc?.isSystem ?? true,
      revenuePaise: 0,
      directCostPaise: 0,
      indirectExpensePaise: 0,
      allocatedOverheadPaise: 0,
    };
    buckets.set(normalizedId, b);
    return b;
  };

  // Seed user PCs so they always appear in structured comparisons
  for (const pc of snap.profitCentres) {
    if (!pc.isSystem) ensureBucket(pc.id);
  }

  for (const p of snap.postings) {
    const b = ensureBucket(p.profitCentreId);
    if (p.nature === "income") {
      b.revenuePaise += p.creditPaise - p.debitPaise;
    } else {
      const exp = p.debitPaise - p.creditPaise;
      if (isDirectCostGroup(p.reservedKey)) {
        b.directCostPaise += exp;
      } else {
        b.indirectExpensePaise += exp;
      }
    }
  }

  for (const rc of snap.reclassRows) {
    const fromPcId =
      ccById.get(rc.fromCostCentreId)?.defaultProfitCentreId ??
      snap.unassignedPcId;
    const toPcId =
      ccById.get(rc.toCostCentreId)?.defaultProfitCentreId ??
      snap.unassignedPcId;
    const fromB = ensureBucket(fromPcId);
    const toB = ensureBucket(toPcId);
    fromB.allocatedOverheadPaise -= rc.amountPaise;
    toB.allocatedOverheadPaise += rc.amountPaise;
  }

  return Array.from(buckets.values()).filter(
    (b) =>
      (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(b.id)) &&
      (!b.isSystem ||
        b.revenuePaise !== 0 ||
        b.directCostPaise !== 0 ||
        b.indirectExpensePaise !== 0 ||
        b.allocatedOverheadPaise !== 0),
  );
}

/** 5. Profit Centre P&L Statement */
export async function getProfitCentrePnlReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const allBuckets = computeProfitCentreStats(snap);
      const bucketById = new Map(allBuckets.map((b) => [b.id, b]));
      const pcMasterById = new Map(snap.profitCentres.map((p) => [p.id, p]));

      const userPcs = snap.profitCentres.filter(
        (p) =>
          !p.isSystem &&
          (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(p.id)),
      );
      const userPcIds = new Set(userPcs.map((p) => p.id));

      const childrenByParent = new Map<string, MasterProfitCentre[]>();
      for (const pc of userPcs) {
        if (pc.parentId && userPcIds.has(pc.parentId)) {
          const arr = childrenByParent.get(pc.parentId) ?? [];
          arr.push(pc);
          childrenByParent.set(pc.parentId, arr);
        }
      }

      type RolledPc = {
        rev: number;
        direct: number;
        indirect: number;
        alloc: number;
      };
      const rolledById = new Map<string, RolledPc>();
      const roll = (id: string): RolledPc => {
        if (rolledById.has(id)) return rolledById.get(id)!;
        const b = bucketById.get(id);
        let rev = b?.revenuePaise ?? 0;
        let direct = b?.directCostPaise ?? 0;
        let indirect = b?.indirectExpensePaise ?? 0;
        let alloc = b?.allocatedOverheadPaise ?? 0;
        for (const ch of childrenByParent.get(id) ?? []) {
          const sub = roll(ch.id);
          rev += sub.rev;
          direct += sub.direct;
          indirect += sub.indirect;
          alloc += sub.alloc;
        }
        const res = { rev, direct, indirect, alloc };
        rolledById.set(id, res);
        return res;
      };
      for (const pc of userPcs) roll(pc.id);

      const orderedUserPcs: MasterProfitCentre[] = [];
      const visitPc = (parentId: string | null) => {
        for (const pc of userPcs) {
          const effParent =
            pc.parentId && userPcIds.has(pc.parentId) ? pc.parentId : null;
          if (effParent === parentId) {
            orderedUserPcs.push(pc);
            visitPc(pc.id);
          }
        }
      };
      visitPc(null);

      const unallocBuckets = allBuckets.filter((b) => b.isSystem);
      let displayPcs = orderedUserPcs;
      let displayUnalloc = unallocBuckets;
      if (opts.profitCentreId) {
        displayPcs = orderedUserPcs.filter(
          (p) =>
            p.id === opts.profitCentreId ||
            p.path.includes(`/${opts.profitCentreId}/`),
        );
        displayUnalloc = unallocBuckets.filter(
          (b) => b.id === opts.profitCentreId,
        );
      }

      let totRev = 0;
      let totDirect = 0;
      let totIndirect = 0;
      let totAlloc = 0;
      const rows: CpcGridRow[] = [];

      for (const pc of displayPcs) {
        const r = rolledById.get(pc.id)!;
        const grossProfit = r.rev - r.direct;
        const netProfit = grossProfit - r.indirect - r.alloc;
        const marginPct =
          r.rev > 0
            ? `${formatFixed(D(netProfit).div(r.rev).times(100), 1)}%`
            : "0.0%";
        const isRootInSelection = opts.profitCentreId
          ? pc.id === opts.profitCentreId
          : !pc.parentId || !userPcIds.has(pc.parentId);
        if (isRootInSelection) {
          totRev += r.rev;
          totDirect += r.direct;
          totIndirect += r.indirect;
          totAlloc += r.alloc;
        }
        rows.push({
          id: pc.id,
          depth: pc.depth,
          parentId: pc.parentId,
          href: `/reports/pc-breakup?profitCentreId=${pc.id}`,
          cells: {
            profitCentre: {
              text: `${"  ".repeat(Math.max(0, pc.depth - 1))}${pc.name}`,
            },
            revenue: formatMoneyCell(r.rev),
            directCost: formatMoneyCell(r.direct),
            grossProfit: formatMoneyCell(grossProfit),
            indirectExpense: formatMoneyCell(r.indirect),
            allocatedOverhead: formatMoneyCell(r.alloc),
            netProfit: formatMoneyCell(netProfit, true),
            margin: { text: marginPct },
          },
        });
      }

      for (const b of displayUnalloc) {
        const grossProfit = b.revenuePaise - b.directCostPaise;
        const netProfit =
          grossProfit - b.indirectExpensePaise - b.allocatedOverheadPaise;
        const marginPct =
          b.revenuePaise > 0
            ? `${formatFixed(D(netProfit).div(b.revenuePaise).times(100), 1)}%`
            : "0.0%";
        totRev += b.revenuePaise;
        totDirect += b.directCostPaise;
        totIndirect += b.indirectExpensePaise;
        totAlloc += b.allocatedOverheadPaise;
        const pcMaster = pcMasterById.get(b.id);
        rows.push({
          id: b.id,
          depth: pcMaster?.depth ?? 1,
          parentId: null,
          href: `/reports/pc-breakup?profitCentreId=${b.id}`,
          cells: {
            profitCentre: { text: b.name },
            revenue: formatMoneyCell(b.revenuePaise),
            directCost: formatMoneyCell(b.directCostPaise),
            grossProfit: formatMoneyCell(grossProfit),
            indirectExpense: formatMoneyCell(b.indirectExpensePaise),
            allocatedOverhead: formatMoneyCell(b.allocatedOverheadPaise),
            netProfit: formatMoneyCell(netProfit, true),
            margin: { text: marginPct },
          },
        });
      }

      const grandGross = totRev - totDirect;
      const grandNet = grandGross - totIndirect - totAlloc;

      return {
        reportId: "pc-pnl",
        title: "Profit Centre P&L Statement",
        subtitle: `${snap.fromDate} to ${snap.toDate} (${snap.allocationMode === "post_allocation" ? "Post-allocation" : "Pre-allocation"})`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.pcScope.restricted,
        columns: [
          { key: "profitCentre", label: "Profit Centre" },
          { key: "revenue", label: "Revenue", numeric: true },
          { key: "directCost", label: "Direct / COGS", numeric: true },
          { key: "grossProfit", label: "Gross Profit", numeric: true },
          { key: "indirectExpense", label: "Direct OpEx", numeric: true },
          { key: "allocatedOverhead", label: "Allocated OH", numeric: true },
          { key: "netProfit", label: "Net Profit", numeric: true },
          { key: "margin", label: "Net Margin %", numeric: true },
        ],
        rows,
        footer: {
          profitCentre: { text: "Company Total" },
          revenue: formatMoneyCell(totRev),
          directCost: formatMoneyCell(totDirect),
          grossProfit: formatMoneyCell(grandGross),
          indirectExpense: formatMoneyCell(totIndirect),
          allocatedOverhead: formatMoneyCell(totAlloc),
          netProfit: formatMoneyCell(grandNet),
          margin: {
            text:
              totRev > 0
                ? `${formatFixed(D(grandNet).div(totRev).times(100), 1)}%`
                : "0.0%",
          },
        },
        stats: [
          { label: "Total Revenue", value: paiseToMoney(totRev) },
          { label: "Gross Profit", value: paiseToMoney(grandGross) },
          { label: "Net Profit", value: paiseToMoney(grandNet) },
        ],
        notice: null,
      };
    },
  );
}

function shiftIsoDays(iso: string, deltaDays: number): IsoDate {
  const [y, m, d] = iso.split("-").map((x) => parseInt(x, 10));
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10) as IsoDate;
}

function shiftIsoYears(iso: string, deltaYears: number): IsoDate {
  const [y, m, d] = iso.split("-").map((x) => parseInt(x, 10));
  const dt = new Date(Date.UTC((y || 2026) + deltaYears, (m || 1) - 1, d || 1));
  return dt.toISOString().slice(0, 10) as IsoDate;
}

function indianFyQuarterKey(iso: string): string {
  const [yStr, mStr] = iso.split("-");
  const y = parseInt(yStr || "2026", 10);
  const m = parseInt(mStr || "4", 10);
  const fyStart = m >= 4 ? y : y - 1;
  const fyLabel = `FY${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
  if (m >= 4 && m <= 6) return `${fyLabel} Q1 (Apr-Jun)`;
  if (m >= 7 && m <= 9) return `${fyLabel} Q2 (Jul-Sep)`;
  if (m >= 10 && m <= 12) return `${fyLabel} Q3 (Oct-Dec)`;
  return `${fyLabel} Q4 (Jan-Mar)`;
}

/** 6. Profit Centre Comparison (Single / PoP / MoM / QoQ / YoY / Budget) */
export async function getProfitCentreComparisonReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const mode: PcComparisonMode = opts.comparisonMode ?? "single";
  if (mode === "single") {
    const res = await getProfitCentrePnlReport(scope, opts, customClient);
    return {
      ...res,
      reportId: "pc-comparison",
      title: "Branch / Profit Centre Comparison",
      meta: { comparisonMode: mode },
    };
  }

  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const currBuckets = computeProfitCentreStats(snap);
      const currById = new Map(currBuckets.map((b) => [b.id, b]));
      const userPcs = snap.profitCentres.filter(
        (p) =>
          !p.isSystem &&
          (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(p.id)),
      );
      const userPcIds = new Set(userPcs.map((p) => p.id));
      const childrenByParent = new Map<string, MasterProfitCentre[]>();
      for (const pc of userPcs) {
        if (pc.parentId && userPcIds.has(pc.parentId)) {
          const arr = childrenByParent.get(pc.parentId) ?? [];
          arr.push(pc);
          childrenByParent.set(pc.parentId, arr);
        }
      }
      const orderedUserPcs: MasterProfitCentre[] = [];
      const visitPc = (parentId: string | null) => {
        for (const pc of userPcs) {
          const effParent =
            pc.parentId && userPcIds.has(pc.parentId) ? pc.parentId : null;
          if (effParent === parentId) {
            orderedUserPcs.push(pc);
            visitPc(pc.id);
          }
        }
      };
      visitPc(null);
      const systemPcs = snap.profitCentres.filter(
        (p) => p.isSystem && currById.has(p.id),
      );
      const pcList = [...orderedUserPcs, ...systemPcs];

      const rollMetric = (
        id: string,
        leafVal: (pcId: string) => number,
        memo = new Map<string, number>(),
      ): number => {
        const hit = memo.get(id);
        if (hit !== undefined) return hit;
        let total = leafVal(id);
        for (const ch of childrenByParent.get(id) ?? []) {
          total += rollMetric(ch.id, leafVal, memo);
        }
        memo.set(id, total);
        return total;
      };
      const isRootPc = (pc: MasterProfitCentre) =>
        pc.isSystem || !pc.parentId || !userPcIds.has(pc.parentId);

      const netOf = (b: {
        revenuePaise: number;
        directCostPaise: number;
        indirectExpensePaise: number;
        allocatedOverheadPaise: number;
      }) =>
        b.revenuePaise -
        b.directCostPaise -
        b.indirectExpensePaise -
        b.allocatedOverheadPaise;

      if (mode === "budget") {
        const targetFyName = fiscalYearInfoForDate(
          snap.toDate as IsoDate,
        ).fiscalYearName;
        const pcBudgetRows = await tx.execute<{
          dimension_id: string;
          total_paise: string;
        }>(sql`
        SELECT
          bl.dimension_id::text,
          COALESCE(SUM(bl.total_paise), 0)::text AS total_paise
        FROM budget_line bl
        JOIN budget b ON b.id = bl.budget_id AND b.company_id = bl.company_id
        WHERE bl.company_id = ${scope.companyId}::uuid
          AND b.id = (
            SELECT b2.id
            FROM budget b2
            WHERE b2.company_id = ${scope.companyId}::uuid
              AND b2.fiscal_year_name = ${targetFyName}
              AND b2.dimension = 'profit_centre'
              AND b2.status IN ('approved', 'locked')
            ORDER BY
              CASE b2.status WHEN 'locked' THEN 0 ELSE 1 END,
              b2.version DESC
            LIMIT 1
          )
        GROUP BY bl.dimension_id
      `);
        const budgetByPc = new Map(
          pcBudgetRows.map((r) => [r.dimension_id, toInt(r.total_paise)]),
        );
        const revMemo = new Map<string, number>();
        const netMemo = new Map<string, number>();
        const budMemo = new Map<string, number>();
        const rollBudget = (id: string): number => {
          const hit = budMemo.get(id);
          if (hit !== undefined) return hit;
          const direct = budgetByPc.get(id) ?? 0;
          const chSum = (childrenByParent.get(id) ?? []).reduce(
            (s, ch) => s + rollBudget(ch.id),
            0,
          );
          const eff = direct > 0 ? direct : chSum;
          budMemo.set(id, eff);
          return eff;
        };

        let totRev = 0;
        let totNet = 0;
        let totBudget = 0;
        const rows: CpcGridRow[] = pcList.map((pc) => {
          const rev = rollMetric(
            pc.id,
            (id) => currById.get(id)?.revenuePaise ?? 0,
            revMemo,
          );
          const net = rollMetric(
            pc.id,
            (id) => {
              const b = currById.get(id);
              return b ? netOf(b) : 0;
            },
            netMemo,
          );
          const bud = pc.isSystem ? 0 : rollBudget(pc.id);
          const varPaise = net - bud;
          const varPct =
            bud !== 0
              ? `${formatFixed(D(varPaise).div(Math.abs(bud)).times(100), 1)}%`
              : "0.0%";
          if (isRootPc(pc)) {
            totRev += rev;
            totNet += net;
            totBudget += bud;
          }
          return {
            id: pc.id,
            depth: pc.depth,
            parentId: pc.parentId,
            cells: {
              profitCentre: {
                text: `${"  ".repeat(Math.max(0, pc.depth - 1))}${pc.name}`,
              },
              revenue: formatMoneyCell(rev),
              actualNet: formatMoneyCell(net, true),
              budgetNet: formatMoneyCell(bud),
              variance: formatMoneyCell(varPaise),
              variancePct: { text: varPct },
              status: {
                text:
                  bud === 0
                    ? "No Budget"
                    : varPaise >= 0
                      ? "Favorable"
                      : "Unfavorable",
              },
            },
          };
        });

        return {
          reportId: "pc-comparison",
          title: "Profit Centre Comparison — Actual vs Budget",
          subtitle: `${snap.fromDate} to ${snap.toDate}`,
          allocationMode: snap.allocationMode,
          restrictedScope: snap.pcScope.restricted,
          meta: { comparisonMode: mode },
          columns: [
            { key: "profitCentre", label: "Profit Centre" },
            { key: "revenue", label: "Actual Revenue", numeric: true },
            { key: "actualNet", label: "Actual Net Profit", numeric: true },
            { key: "budgetNet", label: "Budget Target", numeric: true },
            { key: "variance", label: "Variance", numeric: true },
            { key: "variancePct", label: "Variance %", numeric: true },
            { key: "status", label: "Budget Status" },
          ],
          rows,
          footer: {
            profitCentre: { text: "Total" },
            revenue: formatMoneyCell(totRev),
            actualNet: formatMoneyCell(totNet),
            budgetNet: formatMoneyCell(totBudget),
            variance: formatMoneyCell(totNet - totBudget),
            variancePct: {
              text:
                totBudget !== 0
                  ? `${formatFixed(
                      D(totNet - totBudget)
                        .div(Math.abs(totBudget))
                        .times(100),
                      1,
                    )}%`
                  : "0.0%",
            },
            status: {
              text: totNet - totBudget >= 0 ? "Favorable" : "Unfavorable",
            },
          },
          stats: [
            { label: "Actual Net", value: formatInrText(paiseToMoney(totNet)) },
            {
              label: "Total Budget",
              value: formatInrText(paiseToMoney(totBudget)),
            },
          ],
          notice: null,
        };
      }

      if (mode === "pop" || mode === "yoy") {
        const fromMs = Date.parse(`${snap.fromDate}T00:00:00Z`);
        const toMs = Date.parse(`${snap.toDate}T00:00:00Z`);
        const spanDays = D(toMs - fromMs)
          .div(86400000)
          .floor()
          .toNumber();
        const prevFrom =
          mode === "yoy"
            ? shiftIsoYears(snap.fromDate, -1)
            : shiftIsoDays(snap.fromDate, -(spanDays + 1));
        const prevTo =
          mode === "yoy"
            ? shiftIsoYears(snap.toDate, -1)
            : shiftIsoDays(snap.fromDate, -1);

        const prevSnap = await loadCpcReportSnapshotInTx(tx, scope, {
          ...opts,
          fromDate: prevFrom,
          toDate: prevTo,
        });
        const prevById = new Map(
          computeProfitCentreStats(prevSnap).map((b) => [b.id, b]),
        );

        const cRevMemo = new Map<string, number>();
        const pRevMemo = new Map<string, number>();
        const cNetMemo = new Map<string, number>();
        const pNetMemo = new Map<string, number>();

        let totCurrRev = 0;
        let totPrevRev = 0;
        let totCurrNet = 0;
        let totPrevNet = 0;

        const rows: CpcGridRow[] = pcList.map((pc) => {
          const cRev = rollMetric(
            pc.id,
            (id) => currById.get(id)?.revenuePaise ?? 0,
            cRevMemo,
          );
          const pRev = rollMetric(
            pc.id,
            (id) => prevById.get(id)?.revenuePaise ?? 0,
            pRevMemo,
          );
          const cNet = rollMetric(
            pc.id,
            (id) => {
              const cb = currById.get(id);
              return cb ? netOf(cb) : 0;
            },
            cNetMemo,
          );
          const pNet = rollMetric(
            pc.id,
            (id) => {
              const pb = prevById.get(id);
              return pb ? netOf(pb) : 0;
            },
            pNetMemo,
          );
          const deltaNet = cNet - pNet;
          const deltaPct =
            pNet !== 0
              ? `${formatFixed(D(deltaNet).div(Math.abs(pNet)).times(100), 1)}%`
              : cNet !== 0
                ? "New"
                : "0.0%";
          if (isRootPc(pc)) {
            totCurrRev += cRev;
            totPrevRev += pRev;
            totCurrNet += cNet;
            totPrevNet += pNet;
          }
          return {
            id: pc.id,
            depth: pc.depth,
            parentId: pc.parentId,
            cells: {
              profitCentre: {
                text: `${"  ".repeat(Math.max(0, pc.depth - 1))}${pc.name}`,
              },
              prevRevenue: formatMoneyCell(pRev),
              currRevenue: formatMoneyCell(cRev),
              prevNetProfit: formatMoneyCell(pNet),
              currNetProfit: formatMoneyCell(cNet, true),
              variance: formatMoneyCell(deltaNet),
              variancePct: { text: deltaPct },
            },
          };
        });

        const labelPrefix = mode === "yoy" ? "Prior Year" : "Previous Period";
        return {
          reportId: "pc-comparison",
          title: `Profit Centre Comparison — ${mode === "yoy" ? "Year-over-Year (YoY)" : "Period-over-Period (PoP)"}`,
          subtitle: `${snap.fromDate}..${snap.toDate} vs ${prevFrom}..${prevTo}`,
          allocationMode: snap.allocationMode,
          restrictedScope: snap.pcScope.restricted,
          meta: { comparisonMode: mode, prevFrom, prevTo },
          columns: [
            { key: "profitCentre", label: "Profit Centre" },
            { key: "prevRevenue", label: `${labelPrefix} Rev`, numeric: true },
            { key: "currRevenue", label: "Current Rev", numeric: true },
            {
              key: "prevNetProfit",
              label: `${labelPrefix} Net`,
              numeric: true,
            },
            { key: "currNetProfit", label: "Current Net", numeric: true },
            { key: "variance", label: "Variance", numeric: true },
            { key: "variancePct", label: "Change %", numeric: true },
          ],
          rows,
          footer: {
            profitCentre: { text: "Total" },
            prevRevenue: formatMoneyCell(totPrevRev),
            currRevenue: formatMoneyCell(totCurrRev),
            prevNetProfit: formatMoneyCell(totPrevNet),
            currNetProfit: formatMoneyCell(totCurrNet),
            variance: formatMoneyCell(totCurrNet - totPrevNet),
            variancePct: {
              text:
                totPrevNet !== 0
                  ? `${formatFixed(
                      D(totCurrNet - totPrevNet)
                        .div(Math.abs(totPrevNet))
                        .times(100),
                      1,
                    )}%`
                  : "0.0%",
            },
          },
          stats: [
            {
              label: "Current Net Profit",
              value: formatInrText(paiseToMoney(totCurrNet)),
            },
            {
              label: `${labelPrefix} Net`,
              value: formatInrText(paiseToMoney(totPrevNet)),
            },
          ],
          notice: null,
        };
      }

      // "mom" or "qoq"
      const ccById = new Map(snap.costCentres.map((c) => [c.id, c]));
      const periodKeysSet = new Set<string>();
      const cellNet = new Map<string, number>();

      const addBucketNet = (pcId: string, pKey: string, netDelta: number) => {
        periodKeysSet.add(pKey);
        const k = `${pcId}::${pKey}`;
        cellNet.set(k, (cellNet.get(k) ?? 0) + netDelta);
      };

      for (const p of snap.postings) {
        const normalizedPcId = p.profitCentreId ?? snap.unassignedPcId;
        if (
          snap.pcScope.restricted &&
          !snap.pcScope.allowedIds.has(normalizedPcId)
        ) {
          continue;
        }
        const pKey =
          mode === "mom" ? p.date.slice(0, 7) : indianFyQuarterKey(p.date);
        const netDelta =
          p.nature === "income"
            ? p.creditPaise - p.debitPaise
            : -(p.debitPaise - p.creditPaise);
        addBucketNet(normalizedPcId, pKey, netDelta);
      }
      for (const rc of snap.reclassRows) {
        const pKey =
          mode === "mom"
            ? rc.periodMonth
            : indianFyQuarterKey(rc.effectiveDate);
        const fromPcId =
          ccById.get(rc.fromCostCentreId)?.defaultProfitCentreId ??
          snap.unassignedPcId;
        const toPcId =
          ccById.get(rc.toCostCentreId)?.defaultProfitCentreId ??
          snap.unassignedPcId;
        if (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(fromPcId)) {
          addBucketNet(fromPcId, pKey, rc.amountPaise);
        }
        if (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(toPcId)) {
          addBucketNet(toPcId, pKey, -rc.amountPaise);
        }
      }

      const periodKeys = Array.from(periodKeysSet).sort();
      const colTotals = new Map<string, number>();
      let grandTotal = 0;

      const momQtrMemoByPeriod = new Map<string, Map<string, number>>();
      for (const pk of periodKeys) {
        momQtrMemoByPeriod.set(pk, new Map<string, number>());
      }

      const rows: CpcGridRow[] = pcList.map((pc) => {
        const cells: CpcGridRow["cells"] = {
          profitCentre: {
            text: `${"  ".repeat(Math.max(0, pc.depth - 1))}${pc.name}`,
          },
        };
        let rowTotal = 0;
        const root = isRootPc(pc);
        for (const pk of periodKeys) {
          const val = rollMetric(
            pc.id,
            (id) => cellNet.get(`${id}::${pk}`) ?? 0,
            momQtrMemoByPeriod.get(pk),
          );
          cells[pk] = formatMoneyCell(val);
          if (root) {
            colTotals.set(pk, (colTotals.get(pk) ?? 0) + val);
          }
          rowTotal += val;
        }
        if (root) {
          grandTotal += rowTotal;
        }
        cells.total = formatMoneyCell(rowTotal, true);
        return {
          id: pc.id,
          depth: pc.depth,
          parentId: pc.parentId,
          cells,
        };
      });

      const footer: Record<string, CpcGridCell> = {
        profitCentre: { text: "Total Net Profit" },
      };
      for (const pk of periodKeys) {
        footer[pk] = formatMoneyCell(colTotals.get(pk) ?? 0);
      }
      footer.total = formatMoneyCell(grandTotal);

      return {
        reportId: "pc-comparison",
        title: `Profit Centre Comparison — ${mode === "mom" ? "Month-over-Month (MoM)" : "Quarter-over-Quarter (Indian FY QoQ)"}`,
        subtitle: `${snap.fromDate} to ${snap.toDate}`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.pcScope.restricted,
        meta: { comparisonMode: mode, periodKeys },
        columns: [
          { key: "profitCentre", label: "Profit Centre" },
          ...periodKeys.map((pk) => ({ key: pk, label: pk, numeric: true })),
          { key: "total", label: "Total Net Profit", numeric: true },
        ],
        rows,
        footer,
        stats: [
          { label: "Periods", value: String(periodKeys.length) },
          {
            label: "Total Net Profit",
            value: formatInrText(paiseToMoney(grandTotal)),
          },
        ],
        notice: null,
      };
    },
  );
}

/** 7. Profit Centre Breakup by Account Group */
export async function getProfitCentreBreakupReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));
      const allowedPc = new Set(
        snap.profitCentres
          .filter(
            (p) =>
              !snap.pcScope.restricted || snap.pcScope.allowedIds.has(p.id),
          )
          .map((p) => p.id),
      );
      const targetPcSubtreeIds = opts.profitCentreId
        ? new Set(
            snap.profitCentres
              .filter(
                (p) =>
                  p.id === opts.profitCentreId ||
                  p.path.includes(`/${opts.profitCentreId}/`),
              )
              .map((p) => p.id),
          )
        : null;

      const byKey = new Map<
        string,
        { pcName: string; nature: string; groupName: string; paise: number }
      >();
      let netTotal = 0;

      for (const p of snap.postings) {
        const effPcId = p.profitCentreId ?? snap.unassignedPcId;
        if (snap.pcScope.restricted && !allowedPc.has(effPcId)) continue;
        if (targetPcSubtreeIds && !targetPcSubtreeIds.has(effPcId)) continue;
        const pcName = p.profitCentreId
          ? (pcMap.get(p.profitCentreId)?.name ?? "Profit Centre")
          : "Unallocated";
        const key = `${p.profitCentreId ?? "null"}|${p.accountGroupId}`;
        const cur = byKey.get(key) ?? {
          pcName,
          nature: p.nature,
          groupName: p.accountGroupName,
          paise: 0,
        };
        cur.paise += p.signedPaise;
        byKey.set(key, cur);
        netTotal += p.signedPaise;
      }

      const ccById = new Map(snap.costCentres.map((c) => [c.id, c]));
      for (const rc of snap.reclassRows) {
        const fromPcId =
          ccById.get(rc.fromCostCentreId)?.defaultProfitCentreId ??
          snap.unassignedPcId;
        const toPcId =
          ccById.get(rc.toCostCentreId)?.defaultProfitCentreId ??
          snap.unassignedPcId;
        const grpName = rc.sourceAccountGroupId
          ? (snap.groupMap.get(rc.sourceAccountGroupId)?.name ??
            "Allocated Overheads")
          : "Allocated Overheads";
        const grpId = rc.sourceAccountGroupId ?? "__cycle_alloc__";
        const applyShift = (pcId: string, deltaSignedPaise: number) => {
          if (snap.pcScope.restricted && !allowedPc.has(pcId)) return;
          if (targetPcSubtreeIds && !targetPcSubtreeIds.has(pcId)) return;
          const pcName = pcMap.get(pcId)?.name ?? "Profit Centre";
          const key = `${pcId}|${grpId}`;
          const cur = byKey.get(key) ?? {
            pcName,
            nature: "expense",
            groupName: grpName,
            paise: 0,
          };
          cur.paise += deltaSignedPaise;
          byKey.set(key, cur);
          netTotal += deltaSignedPaise;
        };
        applyShift(fromPcId, rc.amountPaise); // expense removed => +P&L
        applyShift(toPcId, -rc.amountPaise); // expense added => -P&L
      }

      const rows: CpcGridRow[] = Array.from(byKey.entries()).map(([id, v]) => ({
        id,
        group: v.pcName,
        cells: {
          profitCentre: { text: v.pcName },
          accountGroup: { text: v.groupName },
          nature: { text: v.nature === "income" ? "Income" : "Expense" },
          netAmount: formatMoneyCell(v.paise, true),
        },
      }));

      return {
        reportId: "pc-breakup",
        title: "Profit Centre Account Group Breakup",
        subtitle: `${snap.fromDate} to ${snap.toDate}`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.pcScope.restricted,
        columns: [
          { key: "profitCentre", label: "Profit Centre" },
          { key: "accountGroup", label: "Account Group" },
          { key: "nature", label: "Nature" },
          { key: "netAmount", label: "Net P&L Effect", numeric: true },
        ],
        rows,
        footer: {
          profitCentre: { text: "Total" },
          accountGroup: { text: "" },
          nature: { text: "" },
          netAmount: formatMoneyCell(netTotal),
        },
        stats: [{ label: "Net P&L Impact", value: paiseToMoney(netTotal) }],
        notice: null,
      };
    },
  );
}

function finalizeCellMeasures(raw: {
  rev: number;
  cogs: number;
  directOpex: number;
  allocOh: number;
}): CpcMatrixCellMeasures {
  const gp = raw.rev - raw.cogs;
  const np = gp - raw.directOpex - raw.allocOh;
  const gpPct =
    raw.rev !== 0
      ? `${formatFixed(D(gp).div(raw.rev).times(100), 2)}%`
      : "0.00%";
  const npPct =
    raw.rev !== 0
      ? `${formatFixed(D(np).div(raw.rev).times(100), 2)}%`
      : "0.00%";
  return {
    revenuePaise: raw.rev,
    cogsPaise: raw.cogs,
    grossProfitPaise: gp,
    directExpensesPaise: raw.directOpex,
    allocatedOverheadsPaise: raw.allocOh,
    netProfitPaise: np,
    revenue: paiseToMoney(raw.rev),
    cogs: paiseToMoney(raw.cogs),
    grossProfit: paiseToMoney(gp),
    grossMarginPct: gpPct,
    directExpenses: paiseToMoney(raw.directOpex),
    allocatedOverheads: paiseToMoney(raw.allocOh),
    netProfit: paiseToMoney(np),
    netMarginPct: npPct,
  };
}

function pickMatrixMeasurePaise(
  m: CpcMatrixCellMeasures,
  measure: CpcMatrixMeasure,
): number {
  switch (measure) {
    case "revenue":
      return m.revenuePaise;
    case "cogs":
      return m.cogsPaise;
    case "gross_profit":
      return m.grossProfitPaise;
    case "direct_expenses":
      return m.directExpensesPaise;
    case "allocated_overheads":
      return m.allocatedOverheadsPaise;
    case "net_profit":
    case "all":
      return m.netProfitPaise;
  }
}

/** 8. Profit Centre x Cost Centre Matrix (Multi-Measure Cross-Tab + Drilldown Metadata) */
export async function getProfitCentreCostCentreMatrixReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  const measure: CpcMatrixMeasure = opts.matrixMeasure ?? "all";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const catId = opts.costCategoryId ?? snap.primaryCatId;
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
    const ccList = snap.costCentres.filter(
      (c) =>
        c.categoryId === catId &&
        (!snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id)),
    );
    const ccMap = new Map(ccList.map((c) => [c.id, c]));

    const userPcs = snap.profitCentres.filter(
      (p) =>
        !p.isSystem &&
        (!snap.pcScope.restricted || snap.pcScope.allowedIds.has(p.id)),
    );

    type RawMeasures = {
      rev: number;
      cogs: number;
      directOpex: number;
      allocOh: number;
    };
    const matrix = new Map<string, Map<string, RawMeasures>>();
    let hasUnallocatedPcCol = false;

    const getCell = (ccId: string, pcKey: string): RawMeasures => {
      let row = matrix.get(ccId);
      if (!row) {
        row = new Map<string, RawMeasures>();
        matrix.set(ccId, row);
      }
      let cell = row.get(pcKey);
      if (!cell) {
        cell = { rev: 0, cogs: 0, directOpex: 0, allocOh: 0 };
        row.set(pcKey, cell);
      }
      return cell;
    };

    const allocatedLineIds = new Set<string>();
    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      if (!ccMap.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      allocatedLineIds.add(a.voucherLineId);
      if (
        snap.pcScope.restricted &&
        (!p.profitCentreId || !snap.pcScope.allowedIds.has(p.profitCentreId))
      ) {
        continue;
      }
      const isUserPc = Boolean(p.profitCentreId && !p.isSystemPc);
      const pcKey = isUserPc ? p.profitCentreId! : "__unallocated__";
      if (!isUserPc) hasUnallocatedPcCol = true;

      const cell = getCell(a.costCentreId, pcKey);
      if (p.nature === "income") {
        cell.rev +=
          p.creditPaise >= p.debitPaise ? a.amountPaise : -a.amountPaise;
      } else {
        const costAmt =
          p.debitPaise >= p.creditPaise ? a.amountPaise : -a.amountPaise;
        if (
          isCogsVoucherLine({
            reservedKey: p.reservedKey,
            nature: p.nature,
            ledgerName: p.ledgerName,
            voucherSubtype: p.voucherSubtype,
          })
        ) {
          cell.cogs += costAmt;
        } else {
          cell.directOpex += costAmt;
        }
      }
    }

    let hasUnallocatedCcRow = false;
    if (
      !opts.costCentreId &&
      !snap.ccScope.restricted &&
      opts.includeUnassigned !== false
    ) {
      for (const p of snap.postings) {
        if (allocatedLineIds.has(p.lineId)) continue;
        if (
          snap.pcScope.restricted &&
          (!p.profitCentreId || !snap.pcScope.allowedIds.has(p.profitCentreId))
        ) {
          continue;
        }
        const isUserPc = Boolean(p.profitCentreId && !p.isSystemPc);
        const pcKey = isUserPc ? p.profitCentreId! : "__unallocated__";
        if (!isUserPc) hasUnallocatedPcCol = true;
        hasUnallocatedCcRow = true;

        const cell = getCell("__unallocated_cc__", pcKey);
        if (p.nature === "income") {
          cell.rev += p.creditPaise - p.debitPaise;
        } else {
          const costAmt = p.debitPaise - p.creditPaise;
          if (
            isCogsVoucherLine({
              reservedKey: p.reservedKey,
              nature: p.nature,
              ledgerName: p.ledgerName,
              voucherSubtype: p.voucherSubtype,
            })
          ) {
            cell.cogs += costAmt;
          } else {
            cell.directOpex += costAmt;
          }
        }
      }
    }

    for (const rc of snap.reclassRows) {
      const fromPc = ccMap.get(rc.fromCostCentreId)?.defaultProfitCentreId;
      const toPc = ccMap.get(rc.toCostCentreId)?.defaultProfitCentreId;
      const fromKey =
        fromPc && userPcs.some((p) => p.id === fromPc)
          ? fromPc
          : "__unallocated__";
      const toKey =
        toPc && userPcs.some((p) => p.id === toPc) ? toPc : "__unallocated__";
      if (fromKey === "__unallocated__" || toKey === "__unallocated__") {
        hasUnallocatedPcCol = true;
      }
      if (ccMap.has(rc.fromCostCentreId)) {
        const fromCell = getCell(rc.fromCostCentreId, fromKey);
        fromCell.allocOh -= rc.amountPaise;
      }
      if (ccMap.has(rc.toCostCentreId)) {
        const toCell = getCell(rc.toCostCentreId, toKey);
        toCell.allocOh += rc.amountPaise;
      }
    }

    const pcCols = [
      ...userPcs.map((p) => ({ key: p.id, label: p.name })),
      ...(hasUnallocatedPcCol
        ? [{ key: "__unallocated__", label: "Unallocated / Corporate" }]
        : []),
    ];

    const colRawTotals = new Map<string, RawMeasures>();
    const grandRaw: RawMeasures = {
      rev: 0,
      cogs: 0,
      directOpex: 0,
      allocOh: 0,
    };
    const rows: CpcGridRow[] = [];

    for (const cc of ccList) {
      const cellMap = matrix.get(cc.id);
      if (!cellMap && ccList.length > 25) continue;
      const cells: CpcGridRow["cells"] = {
        costCentre: {
          text: `${"  ".repeat(Math.max(0, cc.depth - 1))}${cc.name}`,
        },
      };
      const rowRaw: RawMeasures = {
        rev: 0,
        cogs: 0,
        directOpex: 0,
        allocOh: 0,
      };
      for (const col of pcCols) {
        const raw = cellMap?.get(col.key) ?? {
          rev: 0,
          cogs: 0,
          directOpex: 0,
          allocOh: 0,
        };
        const m = finalizeCellMeasures(raw);
        const valPaise = pickMatrixMeasurePaise(m, measure);
        cells[col.key] = {
          ...formatMoneyCell(valPaise),
          measures: m,
        };
        const cTot = colRawTotals.get(col.key) ?? {
          rev: 0,
          cogs: 0,
          directOpex: 0,
          allocOh: 0,
        };
        cTot.rev += raw.rev;
        cTot.cogs += raw.cogs;
        cTot.directOpex += raw.directOpex;
        cTot.allocOh += raw.allocOh;
        colRawTotals.set(col.key, cTot);

        rowRaw.rev += raw.rev;
        rowRaw.cogs += raw.cogs;
        rowRaw.directOpex += raw.directOpex;
        rowRaw.allocOh += raw.allocOh;

        grandRaw.rev += raw.rev;
        grandRaw.cogs += raw.cogs;
        grandRaw.directOpex += raw.directOpex;
        grandRaw.allocOh += raw.allocOh;
      }
      const rowMeasures = finalizeCellMeasures(rowRaw);
      const rowDisplayPaise = pickMatrixMeasurePaise(rowMeasures, measure);
      cells.rowTotal = {
        ...formatMoneyCell(rowDisplayPaise, true),
        measures: rowMeasures,
      };
      rows.push({
        id: cc.id,
        depth: cc.depth,
        parentId: cc.parentId,
        meta: { rowMeasures },
        cells,
      });
    }

    if (hasUnallocatedCcRow) {
      const cellMap = matrix.get("__unallocated_cc__");
      const cells: CpcGridRow["cells"] = {
        costCentre: { text: "Unallocated / Direct to Profit Centre" },
      };
      const rowRaw: RawMeasures = {
        rev: 0,
        cogs: 0,
        directOpex: 0,
        allocOh: 0,
      };
      for (const col of pcCols) {
        const raw = cellMap?.get(col.key) ?? {
          rev: 0,
          cogs: 0,
          directOpex: 0,
          allocOh: 0,
        };
        const m = finalizeCellMeasures(raw);
        cells[col.key] = {
          ...formatMoneyCell(pickMatrixMeasurePaise(m, measure)),
          measures: m,
        };
        const cTot = colRawTotals.get(col.key) ?? {
          rev: 0,
          cogs: 0,
          directOpex: 0,
          allocOh: 0,
        };
        cTot.rev += raw.rev;
        cTot.cogs += raw.cogs;
        cTot.directOpex += raw.directOpex;
        cTot.allocOh += raw.allocOh;
        colRawTotals.set(col.key, cTot);

        rowRaw.rev += raw.rev;
        rowRaw.cogs += raw.cogs;
        rowRaw.directOpex += raw.directOpex;
        rowRaw.allocOh += raw.allocOh;

        grandRaw.rev += raw.rev;
        grandRaw.cogs += raw.cogs;
        grandRaw.directOpex += raw.directOpex;
        grandRaw.allocOh += raw.allocOh;
      }
      const rowMeasures = finalizeCellMeasures(rowRaw);
      cells.rowTotal = {
        ...formatMoneyCell(pickMatrixMeasurePaise(rowMeasures, measure), true),
        measures: rowMeasures,
      };
      rows.push({
        id: "__unallocated_cc__",
        depth: 1,
        parentId: null,
        meta: { rowMeasures },
        cells,
      });
    }

    const footer: Record<string, CpcGridCell> = {
      costCentre: { text: "Column Total" },
    };
    for (const col of pcCols) {
      const m = finalizeCellMeasures(
        colRawTotals.get(col.key) ?? {
          rev: 0,
          cogs: 0,
          directOpex: 0,
          allocOh: 0,
        },
      );
      footer[col.key] = {
        ...formatMoneyCell(pickMatrixMeasurePaise(m, measure), true),
        measures: m,
      };
    }
    const grandMeasures = finalizeCellMeasures(grandRaw);
    const grandValPaise = pickMatrixMeasurePaise(grandMeasures, measure);
    footer.rowTotal = {
      ...formatMoneyCell(grandValPaise, true),
      measures: grandMeasures,
    };

    return {
      reportId: "pc-cc-cross",
      title: "Cost Centre x Profit Centre Multi-Measure Matrix",
      subtitle: `${snap.fromDate} to ${snap.toDate} (${snap.allocationMode === "post_allocation" ? "Post-allocation" : "Pre-allocation"})`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted || snap.pcScope.restricted,
      meta: { matrixMeasure: measure, grandMeasures },
      columns: [
        { key: "costCentre", label: "Cost Centre" },
        ...pcCols.map((c) => ({ key: c.key, label: c.label, numeric: true })),
        { key: "rowTotal", label: "Row Total", numeric: true },
      ],
      rows,
      footer,
      stats: [
        { label: "Revenue", value: formatInrText(grandMeasures.revenue) },
        { label: "COGS", value: formatInrText(grandMeasures.cogs) },
        {
          label: "Gross Profit",
          value: formatInrText(grandMeasures.grossProfit),
        },
        { label: "Net Profit", value: formatInrText(grandMeasures.netProfit) },
      ],
      notice: null,
    };
  });
}

export interface MatrixCellDrilldownRow {
  voucherId: string;
  voucherLineId: string;
  voucherNumber: string;
  voucherType: string;
  sourceVoucherRef: string | null;
  date: IsoDate;
  ledgerName: string;
  accountGroupName: string;
  stockItemSummary: string | null;
  qtyUomSummary: string | null;
  costCentreName: string;
  profitCentreName: string;
  measureBucket: "Revenue" | "COGS" | "Direct OpEx" | "Allocated Overheads";
  amount: Money;
  amountPaise: number;
}

export async function getMatrixCellDrilldownVouchers(
  scope: ReportScope,
  opts: {
    costCentreId: string;
    profitCentreId: string; // "__unallocated__" for null/unassigned
    fromDate?: IsoDate;
    toDate?: IsoDate;
    costCategoryId?: string | null;
    allocationMode?: AllocationViewMode;
  },
  customClient?: Sql,
): Promise<MatrixCellDrilldownRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<MatrixCellDrilldownRow[]> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const catId = opts.costCategoryId ?? snap.primaryCatId;
      const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
      const ccMap = new Map(snap.costCentres.map((c) => [c.id, c]));
      const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));
      const targetIsUnallocPc = opts.profitCentreId === "__unallocated__";

      const isUnallocCc = opts.costCentreId === "__unallocated_cc__";
      if (
        snap.ccScope.restricted &&
        (isUnallocCc || !snap.ccScope.allowedIds.has(opts.costCentreId))
      ) {
        return [];
      }
      if (
        !targetIsUnallocPc &&
        snap.pcScope.restricted &&
        !snap.pcScope.allowedIds.has(opts.profitCentreId)
      ) {
        return [];
      }

      const out: MatrixCellDrilldownRow[] = [];
      if (isUnallocCc) {
        const allocatedLineIds = new Set(
          snap.allocs
            .filter((a) => a.costCategoryId === catId)
            .map((a) => a.voucherLineId),
        );
        for (const p of snap.postings) {
          if (allocatedLineIds.has(p.lineId)) continue;
          const isUserPc = Boolean(p.profitCentreId && !p.isSystemPc);
          const linePcKey = isUserPc ? p.profitCentreId! : "__unallocated__";
          if (linePcKey !== opts.profitCentreId) continue;

          const measureBucket: MatrixCellDrilldownRow["measureBucket"] =
            p.nature === "income"
              ? "Revenue"
              : isCogsVoucherLine({
                    reservedKey: p.reservedKey,
                    nature: p.nature,
                    ledgerName: p.ledgerName,
                    voucherSubtype: p.voucherSubtype,
                  })
                ? "COGS"
                : "Direct OpEx";
          const amtPaise =
            p.nature === "income"
              ? p.creditPaise - p.debitPaise
              : p.debitPaise - p.creditPaise;

          out.push({
            voucherId: p.voucherId,
            voucherLineId: p.lineId,
            voucherNumber: p.voucherNumber,
            voucherType: p.voucherType,
            sourceVoucherRef: p.sourceVoucherNumber,
            date: p.date as IsoDate,
            ledgerName: p.ledgerName,
            accountGroupName: p.accountGroupName,
            stockItemSummary: p.stockItemSummary,
            qtyUomSummary: p.qtyUomSummary,
            costCentreName: "Unallocated / Direct to Profit Centre",
            profitCentreName: targetIsUnallocPc
              ? "Unallocated / Corporate"
              : (pcMap.get(opts.profitCentreId)?.name ?? "Profit Centre"),
            measureBucket,
            amount: paiseToMoney(amtPaise),
            amountPaise: amtPaise,
          });
        }
        return out;
      }

      for (const a of snap.allocs) {
        if (a.costCategoryId !== catId) continue;
        if (a.costCentreId !== opts.costCentreId) continue;
        const p = postingMap.get(a.voucherLineId);
        if (!p) continue;
        const isUserPc = Boolean(p.profitCentreId && !p.isSystemPc);
        const linePcKey = isUserPc ? p.profitCentreId! : "__unallocated__";
        if (linePcKey !== opts.profitCentreId) continue;

        const measureBucket: MatrixCellDrilldownRow["measureBucket"] =
          p.nature === "income"
            ? "Revenue"
            : isCogsVoucherLine({
                  reservedKey: p.reservedKey,
                  nature: p.nature,
                  ledgerName: p.ledgerName,
                  voucherSubtype: p.voucherSubtype,
                })
              ? "COGS"
              : "Direct OpEx";
        const amtPaise =
          p.nature === "income"
            ? p.creditPaise >= p.debitPaise
              ? a.amountPaise
              : -a.amountPaise
            : p.debitPaise >= p.creditPaise
              ? a.amountPaise
              : -a.amountPaise;

        out.push({
          voucherId: p.voucherId,
          voucherLineId: p.lineId,
          voucherNumber: p.voucherNumber,
          voucherType: p.voucherType,
          sourceVoucherRef: p.sourceVoucherNumber,
          date: p.date as IsoDate,
          ledgerName: p.ledgerName,
          accountGroupName: p.accountGroupName,
          stockItemSummary: p.stockItemSummary,
          qtyUomSummary: p.qtyUomSummary,
          costCentreName: ccMap.get(a.costCentreId)?.name ?? "Cost Centre",
          profitCentreName: targetIsUnallocPc
            ? "Unallocated / Corporate"
            : (pcMap.get(opts.profitCentreId)?.name ?? "Profit Centre"),
          measureBucket,
          amount: paiseToMoney(amtPaise),
          amountPaise: amtPaise,
        });
      }

      for (const rc of snap.reclassRows) {
        const ccObj = ccMap.get(opts.costCentreId);
        if (!ccObj) continue;
        if (
          rc.fromCostCentreId !== opts.costCentreId &&
          rc.toCostCentreId !== opts.costCentreId
        ) {
          continue;
        }
        const mappedPc =
          ccObj.defaultProfitCentreId &&
          !pcMap.get(ccObj.defaultProfitCentreId)?.isSystem
            ? ccObj.defaultProfitCentreId
            : "__unallocated__";
        if (mappedPc !== opts.profitCentreId) continue;
        const delta =
          rc.toCostCentreId === opts.costCentreId
            ? rc.amountPaise
            : -rc.amountPaise;
        out.push({
          voucherId: rc.runId,
          voucherLineId: rc.id,
          voucherNumber: `ALLOC/${rc.periodMonth}`,
          voucherType: "allocation_cycle",
          sourceVoucherRef: null,
          date: rc.effectiveDate as IsoDate,
          ledgerName:
            delta >= 0 ? "Overhead Allocation In" : "Overhead Recovery Out",
          accountGroupName: rc.sourceAccountGroupId
            ? (snap.groupMap.get(rc.sourceAccountGroupId)?.name ?? "Overheads")
            : "Overheads",
          stockItemSummary: null,
          qtyUomSummary: null,
          costCentreName: ccObj.name,
          profitCentreName: targetIsUnallocPc
            ? "Unallocated / Corporate"
            : (pcMap.get(opts.profitCentreId)?.name ?? "Profit Centre"),
          measureBucket: "Allocated Overheads",
          amount: paiseToMoney(delta),
          amountPaise: delta,
        });
      }

      return out;
    },
  );
}

/** 9. Unallocated & Exceptions Report */
export async function getUnallocatedExceptionsReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcReportResult> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
      const catId = opts.costCategoryId ?? snap.primaryCatId;
      const allocatedLines = new Set(
        snap.allocs
          .filter((a) => a.costCategoryId === catId)
          .map((a) => a.voucherLineId),
      );
      const applyFrom = snap.settings.cpcApplyFromDate;

      const rows: CpcGridRow[] = [];
      let unallocPaise = 0;

      for (const p of snap.postings) {
        if (applyFrom && p.date < applyFrom) continue;
        if (
          snap.pcScope.restricted &&
          p.profitCentreId &&
          !snap.pcScope.allowedIds.has(p.profitCentreId)
        ) {
          continue;
        }
        const acctMeta = snap.pnlAccountMap.get(p.accountId);
        const eff = acctMeta
          ? resolveEffectiveAnalysisMode(
              {
                accountId: acctMeta.account_id,
                accountName: acctMeta.account_name,
                accountGroupId: acctMeta.account_group_id,
                nature: acctMeta.nature,
                isParty: acctMeta.is_party,
                isSystem: acctMeta.is_system,
                costCentreModeOverride:
                  (acctMeta.cost_centre_mode_override as AnalysisMode | null) ??
                  null,
                profitCentreModeOverride:
                  (acctMeta.profit_centre_mode_override as AnalysisMode | null) ??
                  null,
                defaultCostCentreId: acctMeta.default_cost_centre_id,
                defaultProfitCentreId: acctMeta.default_profit_centre_id,
              },
              snap.groupMap,
            )
          : null;
        if (eff?.isControlLedger) continue;

        const missingCc =
          snap.settings.trackCostCentres &&
          (eff ? eff.costCentreMode !== "none" : true) &&
          !allocatedLines.has(p.lineId);
        const missingPc =
          snap.settings.trackProfitCentres &&
          (eff ? eff.profitCentreMode !== "none" : true) &&
          (!p.profitCentreId || p.isSystemPc);
        if (!missingCc && !missingPc) continue;
        const absPaise = Math.abs(p.signedPaise);
        unallocPaise += absPaise;
        rows.push({
          id: p.lineId,
          href: `/vouchers/${p.voucherId}`,
          cells: {
            date: { text: p.date },
            voucherNumber: { text: p.voucherNumber },
            ledger: { text: p.ledgerName },
            issue: {
              text:
                missingCc && missingPc
                  ? "Missing CC & PC"
                  : missingCc
                    ? "Missing Cost Centre"
                    : "Missing Profit Centre",
            },
            amount: formatMoneyCell(absPaise),
          },
        });
      }

      return {
        reportId: "cpc-unallocated",
        title: "Unallocated Entries & Exceptions",
        subtitle: `${snap.fromDate} to ${snap.toDate}`,
        allocationMode: snap.allocationMode,
        restrictedScope: snap.ccScope.restricted || snap.pcScope.restricted,
        columns: [
          { key: "date", label: "Date" },
          { key: "voucherNumber", label: "Voucher #" },
          { key: "ledger", label: "Ledger" },
          { key: "issue", label: "Missing Dimension" },
          { key: "amount", label: "Amount", numeric: true },
        ],
        rows,
        footer: {
          date: { text: `${rows.length} exceptions` },
          voucherNumber: { text: "" },
          ledger: { text: "" },
          issue: { text: "" },
          amount: formatMoneyCell(unallocPaise),
        },
        stats: [
          { label: "Exception Lines", value: String(rows.length) },
          { label: "Unallocated Volume", value: paiseToMoney(unallocPaise) },
        ],
        notice: null,
      };
    },
  );
}

async function verifyCpcGlReconciliationInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  scope: ReportScope,
  opts: CpcReportOptions = {},
): Promise<GlReconciliationResult> {
  const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);

  let glIncomePaise = 0;
  let glExpensePaise = 0;
  for (const p of snap.postings) {
    if (p.nature === "income") glIncomePaise += p.creditPaise - p.debitPaise;
    else glExpensePaise += p.debitPaise - p.creditPaise;
  }
  // Verify unmatched perpetual reclass residual (0 when PUR + JRN balance)
  for (const ex of snap.excludedPostings) {
    if (ex.transactionClass === "INVENTORY_RECLASSIFICATION") {
      if (ex.nature === "income")
        glIncomePaise += ex.creditPaise - ex.debitPaise;
      else if (ex.nature === "expense")
        glExpensePaise += ex.debitPaise - ex.creditPaise;
    }
  }
  const glNetProfitPaise = glIncomePaise - glExpensePaise;
  const postingByLine = new Map(snap.postings.map((p) => [p.lineId, p]));

  const checks: GlReconciliationCheck[] = [];

  // Per Cost Category check: Allocated SUM + Unallocated Lines === GL Net P&L
  for (const cat of snap.categories) {
    let allocSignedPaise = 0;
    const allocLineIds = new Set<string>();
    for (const a of snap.allocs) {
      if (a.costCategoryId !== cat.id) continue;
      const p = postingByLine.get(a.voucherLineId);
      if (!p) continue;
      allocLineIds.add(a.voucherLineId);
      allocSignedPaise +=
        p.creditPaise >= p.debitPaise ? a.amountPaise : -a.amountPaise;
    }

    let unallocSignedPaise = 0;
    for (const p of snap.postings) {
      if (!allocLineIds.has(p.lineId)) {
        unallocSignedPaise += p.signedPaise;
      }
    }

    const cpcTotalPaise = allocSignedPaise + unallocSignedPaise;
    const diffPaise = cpcTotalPaise - glNetProfitPaise;
    checks.push({
      dimension: `Cost Category: ${cat.name}`,
      allocatedPaise: allocSignedPaise,
      allocated: paiseToMoney(allocSignedPaise),
      unallocatedPaise: unallocSignedPaise,
      unallocated: paiseToMoney(unallocSignedPaise),
      cpcTotalPaise,
      cpcTotal: paiseToMoney(cpcTotalPaise),
      glTotalPaise: glNetProfitPaise,
      glTotal: paiseToMoney(glNetProfitPaise),
      diffPaise,
      diff: paiseToMoney(diffPaise),
      reconciled: diffPaise === 0,
    });
  }

  // Profit Centre check: Active PCs + Unassigned/Null === GL Net P&L
  let pcAssignedPaise = 0;
  let pcUnassignedPaise = 0;
  for (const p of snap.postings) {
    if (p.profitCentreId && !p.isSystemPc) {
      pcAssignedPaise += p.signedPaise;
    } else {
      pcUnassignedPaise += p.signedPaise;
    }
  }
  const pcTotalPaise = pcAssignedPaise + pcUnassignedPaise;
  const pcDiffPaise = pcTotalPaise - glNetProfitPaise;
  checks.push({
    dimension: "Profit Centres (Branches / Segments)",
    allocatedPaise: pcAssignedPaise,
    allocated: paiseToMoney(pcAssignedPaise),
    unallocatedPaise: pcUnassignedPaise,
    unallocated: paiseToMoney(pcUnassignedPaise),
    cpcTotalPaise: pcTotalPaise,
    cpcTotal: paiseToMoney(pcTotalPaise),
    glTotalPaise: glNetProfitPaise,
    glTotal: paiseToMoney(glNetProfitPaise),
    diffPaise: pcDiffPaise,
    diff: paiseToMoney(pcDiffPaise),
    reconciled: pcDiffPaise === 0,
  });

  // Allocation cycle zero-net check: SUM(+to -from across all centres) === 0
  const deltaByCc = new Map<string, number>();
  for (const rc of snap.reclassRows) {
    deltaByCc.set(
      rc.fromCostCentreId,
      (deltaByCc.get(rc.fromCostCentreId) ?? 0) - rc.amountPaise,
    );
    deltaByCc.set(
      rc.toCostCentreId,
      (deltaByCc.get(rc.toCostCentreId) ?? 0) + rc.amountPaise,
    );
  }
  let cycleNetPaise = 0;
  for (const d of deltaByCc.values()) {
    cycleNetPaise += d;
  }

  // Section A: Account Group & Ledger Reconciliation Table
  const primaryCatAllocs = new Map<string, number>();
  for (const a of snap.allocs) {
    if (a.costCategoryId !== snap.primaryCatId) continue;
    const p = postingByLine.get(a.voucherLineId);
    if (!p) continue;
    const signed =
      p.creditPaise >= p.debitPaise ? a.amountPaise : -a.amountPaise;
    primaryCatAllocs.set(
      a.voucherLineId,
      (primaryCatAllocs.get(a.voucherLineId) ?? 0) + signed,
    );
  }

  type AcctAcc = {
    accountGroupId: string;
    accountGroupName: string;
    accountId: string;
    accountName: string;
    nature: string;
    glNet: number;
    allocCc: number;
    unallocCc: number;
    allocPc: number;
    unallocPc: number;
  };
  const byLedger = new Map<string, AcctAcc>();
  const ensureLedgerAcc = (p: RawPostingLine): AcctAcc => {
    const k = `${p.accountGroupId}::${p.accountId}`;
    const ex = byLedger.get(k);
    if (ex) return ex;
    const created: AcctAcc = {
      accountGroupId: p.accountGroupId,
      accountGroupName: p.accountGroupName,
      accountId: p.accountId,
      accountName: p.ledgerName,
      nature: p.nature,
      glNet: 0,
      allocCc: 0,
      unallocCc: 0,
      allocPc: 0,
      unallocPc: 0,
    };
    byLedger.set(k, created);
    return created;
  };

  for (const p of snap.postings) {
    const acc = ensureLedgerAcc(p);
    acc.glNet += p.signedPaise;
    const ccVal = primaryCatAllocs.get(p.lineId);
    if (ccVal !== undefined) acc.allocCc += ccVal;
    else acc.unallocCc += p.signedPaise;
    if (p.profitCentreId && !p.isSystemPc) acc.allocPc += p.signedPaise;
    else acc.unallocPc += p.signedPaise;
  }
  for (const ex of snap.excludedPostings) {
    if (ex.transactionClass !== "INVENTORY_RECLASSIFICATION") continue;
    const acc = ensureLedgerAcc(ex);
    acc.glNet += ex.signedPaise;
  }

  const accountGroupRows: CpcGlAccountGroupReconRow[] = Array.from(
    byLedger.values(),
  ).map((a) => {
    const varCc = a.glNet - (a.allocCc + a.unallocCc);
    const varPc = a.glNet - (a.allocPc + a.unallocPc);
    const maxVar = Math.abs(varCc) >= Math.abs(varPc) ? varCc : varPc;
    return {
      accountGroupId: a.accountGroupId,
      accountGroupName: a.accountGroupName,
      accountId: a.accountId,
      accountName: a.accountName,
      nature: a.nature,
      glNetPnlPaise: a.glNet,
      glNetPnl: paiseToMoney(a.glNet),
      allocatedCcPaise: a.allocCc,
      allocatedCc: paiseToMoney(a.allocCc),
      unallocatedCcPaise: a.unallocCc,
      unallocatedCc: paiseToMoney(a.unallocCc),
      allocatedPcPaise: a.allocPc,
      allocatedPc: paiseToMoney(a.allocPc),
      unallocatedPcPaise: a.unallocPc,
      unallocatedPc: paiseToMoney(a.unallocPc),
      variancePaise: maxVar,
      variance: paiseToMoney(maxVar),
    };
  });

  // Section B: Excluded Balance Sheet & Inventory Reclassification Schedule
  type ExAcc = {
    category: ExcludedScheduleRow["category"];
    label: string;
    description: string;
    vouchers: Set<string>;
    lines: number;
    dr: number;
    cr: number;
  };
  const exMap = new Map<ExcludedScheduleRow["category"], ExAcc>([
    [
      "INVENTORY_RECLASSIFICATION",
      {
        category: "INVENTORY_RECLASSIFICATION",
        label: "Inventory Reclassifications",
        description:
          "Perpetual inventory capitalization & purchase-to-stock clearing pairs",
        vouchers: new Set(),
        lines: 0,
        dr: 0,
        cr: 0,
      },
    ],
    [
      "TAX_AND_DUTIES",
      {
        category: "TAX_AND_DUTIES",
        label: "GST / Duties & Taxes Control",
        description:
          "CGST/SGST/IGST Input & Output and statutory TDS/TCS ledgers",
        vouchers: new Set(),
        lines: 0,
        dr: 0,
        cr: 0,
      },
    ],
    [
      "BALANCE_SHEET_CONTROL",
      {
        category: "BALANCE_SHEET_CONTROL",
        label: "Balance Sheet Control Accounts",
        description:
          "Inventory Asset, AR, AP, Cash/Bank, GRN Clearing & Assets",
        vouchers: new Set(),
        lines: 0,
        dr: 0,
        cr: 0,
      },
    ],
  ]);

  for (const ex of snap.excludedPostings) {
    const cat: ExcludedScheduleRow["category"] =
      ex.transactionClass === "INVENTORY_RECLASSIFICATION"
        ? "INVENTORY_RECLASSIFICATION"
        : ex.reservedKey === "duties_taxes"
          ? "TAX_AND_DUTIES"
          : "BALANCE_SHEET_CONTROL";
    const bucket = exMap.get(cat)!;
    bucket.vouchers.add(ex.voucherId);
    bucket.lines++;
    bucket.dr += ex.debitPaise;
    bucket.cr += ex.creditPaise;
  }

  const excludedSchedule: ExcludedScheduleRow[] = Array.from(exMap.values())
    .filter((b) => b.lines > 0)
    .map((b) => ({
      category: b.category,
      label: b.label,
      description: b.description,
      voucherCount: b.vouchers.size,
      lineCount: b.lines,
      grossDebitPaise: b.dr,
      grossDebit: paiseToMoney(b.dr),
      grossCreditPaise: b.cr,
      grossCredit: paiseToMoney(b.cr),
      netMovementPaise: b.dr - b.cr,
      netMovement: paiseToMoney(b.dr - b.cr),
    }));

  // Section C: Mapping & Close Health Diagnostics
  const diagnostics: CpcMappingDiagnostic[] = [];
  const directCostByCc = new Map<string, number>();
  const hasAllocOutByCc = new Set<string>(
    snap.reclassRows.map((r) => r.fromCostCentreId),
  );
  for (const a of snap.allocs) {
    if (a.costCategoryId !== snap.primaryCatId) continue;
    const p = postingByLine.get(a.voucherLineId);
    if (!p || p.nature !== "expense") continue;
    const costAmt =
      p.debitPaise >= p.creditPaise ? a.amountPaise : -a.amountPaise;
    directCostByCc.set(
      a.costCentreId,
      (directCostByCc.get(a.costCentreId) ?? 0) + costAmt,
    );
  }
  for (const cc of snap.costCentres) {
    const isSupport =
      cc.type === "administration" ||
      cc.type === "service" ||
      cc.type === "other" ||
      cc.name.toLowerCase().includes("warehouse") ||
      cc.name.toLowerCase().includes("admin");
    const bal = directCostByCc.get(cc.id) ?? 0;
    if (isSupport && bal > 0 && !hasAllocOutByCc.has(cc.id)) {
      diagnostics.push({
        id: `unalloc-oh-${cc.id}`,
        severity: "action",
        title: `Unallocated shared overhead in ${cc.name}`,
        detail: `${formatInrText(paiseToMoney(bal))} sits in ${cc.name} without a period-end overhead allocation cycle.`,
        href: "/accounting/cost-allocation",
      });
    }
  }

  const reconciled = checks.every((c) => c.reconciled) && cycleNetPaise === 0;
  const variancePaise = checks.reduce(
    (max, c) => (Math.abs(c.diffPaise) > Math.abs(max) ? c.diffPaise : max),
    cycleNetPaise,
  );

  return {
    fromDate: snap.fromDate,
    toDate: snap.toDate,
    glIncomePaise,
    glIncome: paiseToMoney(glIncomePaise),
    glExpensePaise,
    glExpense: paiseToMoney(glExpensePaise),
    glNetProfitPaise,
    glNetProfit: paiseToMoney(glNetProfitPaise),
    cycleReclassNetPaise: cycleNetPaise,
    variancePaise,
    variance: paiseToMoney(Math.abs(variancePaise)),
    reconciled,
    restrictedScope: snap.ccScope.restricted || snap.pcScope.restricted,
    checks,
    accountGroupRows,
    excludedSchedule,
    diagnostics,
  };
}

/** 10. Mathematical Proof: Three-Section Statutory GL Reconciliation */
export async function verifyCpcGlReconciliation(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<GlReconciliationResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<GlReconciliationResult> =>
      verifyCpcGlReconciliationInTx(tx, scope, opts),
  );
}

export async function getCpcGlReconciliationReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const recon = await verifyCpcGlReconciliation(scope, opts, customClient);
  const rows: CpcGridRow[] = recon.checks.map((c, idx) => ({
    id: `check-${idx}`,
    cells: {
      dimension: { text: c.dimension },
      allocated: formatMoneyCell(c.allocatedPaise),
      unallocated: formatMoneyCell(c.unallocatedPaise),
      cpcTotal: formatMoneyCell(c.cpcTotalPaise, true),
      glTotal: formatMoneyCell(c.glTotalPaise, true),
      diff: formatMoneyCell(c.diffPaise),
      status: { text: c.reconciled ? "Reconciled" : "Mismatch" },
    },
  }));

  return {
    reportId: "cpc-gl-reconciliation",
    title: "CPC vs GL P&L Reconciliation (3-Section Statutory Schedule)",
    subtitle: `${recon.fromDate} to ${recon.toDate}`,
    allocationMode: opts.allocationMode ?? "post_allocation",
    restrictedScope: recon.restrictedScope,
    meta: {
      accountGroupRows: recon.accountGroupRows ?? [],
      excludedSchedule: recon.excludedSchedule ?? [],
      diagnostics: recon.diagnostics ?? [],
    },
    columns: [
      { key: "dimension", label: "Dimension" },
      { key: "allocated", label: "Allocated", numeric: true },
      { key: "unallocated", label: "Unallocated", numeric: true },
      { key: "cpcTotal", label: "CPC Total", numeric: true },
      { key: "glTotal", label: "GL Net P&L", numeric: true },
      { key: "diff", label: "Difference", numeric: true },
      { key: "status", label: "Status" },
    ],
    rows,
    stats: [
      { label: "GL Net P&L", value: recon.glNetProfit },
      {
        label: "Reconciliation Status",
        value: recon.reconciled ? "Balanced (0.00 diff)" : "Variance detected",
      },
      {
        label: "Excluded Categories",
        value: String(recon.excludedSchedule?.length ?? 0),
      },
      {
        label: "Health Advisories",
        value: String(recon.diagnostics?.length ?? 0),
      },
    ],
    notice: recon.reconciled
      ? null
      : "A variance was detected between allocated cost/profit centres and General Ledger totals.",
  };
}

export async function runCpcReport(
  scope: ReportScope,
  reportId: CpcReportId,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  switch (reportId) {
    case "cc-summary":
      return getCostCentreSummaryReport(scope, opts, customClient);
    case "cc-pnl":
      return getCostCentrePnlReport(scope, opts, customClient);
    case "cc-breakup":
      return getCostCentreBreakupReport(scope, opts, customClient);
    case "cc-voucher-register":
      return getCostCentreVoucherRegisterReport(scope, opts, customClient);
    case "pc-pnl":
      return getProfitCentrePnlReport(scope, opts, customClient);
    case "pc-comparison":
      return getProfitCentreComparisonReport(scope, opts, customClient);
    case "pc-breakup":
      return getProfitCentreBreakupReport(scope, opts, customClient);
    case "pc-cc-cross":
      return getProfitCentreCostCentreMatrixReport(scope, opts, customClient);
    case "cpc-unallocated":
      return getUnallocatedExceptionsReport(scope, opts, customClient);
    case "cpc-gl-reconciliation":
      return getCpcGlReconciliationReport(scope, opts, customClient);
  }
}

export async function getCpcDashboardWidgets(
  scope: ReportScope,
  customClient?: Sql,
): Promise<CpcDashboardWidgets> {
  const client = customClient ?? pgClient;
  return withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx): Promise<CpcDashboardWidgets> => {
      const snap = await loadCpcReportSnapshotInTx(tx, scope, {
        allocationMode: "post_allocation",
      });
      if (!snap.settings.effectiveEnabled) {
        return {
          enabled: false,
          fromDate: snap.fromDate,
          toDate: snap.toDate,
          unallocatedCount: 0,
          unallocatedAmount: "0.00" as Money,
          topProfitCentres: [],
          topCostCentres: [],
          latestCycleRun: null,
        };
      }

      const pcStats = computeProfitCentreStats(snap)
        .filter((b) => !b.isSystem)
        .map((b) => {
          const netPaise =
            b.revenuePaise -
            b.directCostPaise -
            b.indirectExpensePaise -
            b.allocatedOverheadPaise;
          return {
            id: b.id,
            name: b.name,
            revenuePaise: b.revenuePaise,
            netPaise,
            revenue: paiseToMoney(b.revenuePaise),
            netProfit: paiseToMoney(netPaise),
            marginPercent:
              b.revenuePaise > 0
                ? formatFixed(D(netPaise).div(b.revenuePaise).times(100), 1)
                : "0.0",
          };
        })
        .sort((a, b) => b.netPaise - a.netPaise)
        .slice(0, 5)
        .map(({ id, name, revenue, netProfit, marginPercent }) => ({
          id,
          name,
          revenue,
          netProfit,
          marginPercent,
        }));

      // Top Cost Centres by Expense (strict nature === 'expense', excluding inventory reclassifications)
      const ccExp = new Map<string, number>();
      const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
      const allocatedLines = new Set<string>();
      for (const a of snap.allocs) {
        if (a.costCategoryId !== snap.primaryCatId) continue;
        const p = postingMap.get(a.voucherLineId);
        if (!p) continue;
        allocatedLines.add(a.voucherLineId);
        if (p.nature !== "expense") continue;
        const expDelta =
          p.debitPaise >= p.creditPaise ? a.amountPaise : -a.amountPaise;
        ccExp.set(a.costCentreId, (ccExp.get(a.costCentreId) ?? 0) + expDelta);
      }
      const ccNameMap = new Map(snap.costCentres.map((c) => [c.id, c.name]));
      const totalCcSpend = Array.from(ccExp.values()).reduce(
        (a, b) => a + b,
        0,
      );
      const topCostCentres = Array.from(ccExp.entries())
        .filter(
          ([id]) => !snap.ccScope.restricted || snap.ccScope.allowedIds.has(id),
        )
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([id, expPaise]) => ({
          id,
          name: ccNameMap.get(id) ?? "Cost Centre",
          expense: paiseToMoney(expPaise),
          sharePercent:
            totalCcSpend > 0
              ? formatFixed(D(expPaise).div(totalCcSpend).times(100), 1)
              : "0.0",
        }));

      const applyFrom = snap.settings.cpcApplyFromDate;
      let unallocCount = 0;
      let unallocPaise = 0;
      for (const p of snap.postings) {
        if (applyFrom && p.date < applyFrom) continue;
        const acct = snap.pnlAccountMap.get(p.accountId);
        if (!acct) continue;
        const eff = resolveEffectiveAnalysisMode(
          {
            accountId: acct.account_id,
            accountName: acct.account_name,
            accountGroupId: acct.account_group_id,
            nature: acct.nature,
            isParty: acct.is_party,
            isSystem: acct.is_system,
            costCentreModeOverride:
              (acct.cost_centre_mode_override as AnalysisMode | null) ?? null,
            profitCentreModeOverride:
              (acct.profit_centre_mode_override as AnalysisMode | null) ?? null,
            defaultCostCentreId: acct.default_cost_centre_id,
            defaultProfitCentreId: acct.default_profit_centre_id,
          },
          snap.groupMap,
        );
        if (eff.isControlLedger) continue;
        const ccApplicable =
          eff.costCentreMode !== "none" &&
          eff.ccApplicability !== "not_applicable" &&
          eff.ccApplicability !== "excluded";
        const pcApplicable =
          eff.profitCentreMode !== "none" &&
          eff.pcApplicability !== "not_applicable" &&
          eff.pcApplicability !== "excluded";
        const missingCc =
          snap.settings.trackCostCentres &&
          ccApplicable &&
          !allocatedLines.has(p.lineId);
        const missingPc =
          snap.settings.trackProfitCentres &&
          pcApplicable &&
          (!p.profitCentreId || p.isSystemPc);
        if (missingCc || missingPc) {
          unallocCount++;
          unallocPaise += Math.abs(p.signedPaise);
        }
      }

      const glRecon = await verifyCpcGlReconciliationInTx(tx, scope, {
        fromDate: snap.fromDate,
        toDate: snap.toDate,
      });

      const latestRunRows = await tx.execute<{
        name: string;
        period_month: string;
        total_allocated_paise: number;
        status: string;
      }>(sql`
      SELECT ac.name, acr.period_month,
        COALESCE(acr.total_allocated_paise, 0)::int AS total_allocated_paise,
        acr.status
      FROM allocation_cycle_run acr
      JOIN allocation_cycle ac ON ac.id = acr.cycle_id
      WHERE acr.company_id = ${scope.companyId}::uuid
        AND acr.status = 'posted'
      ORDER BY acr.created_at DESC
      LIMIT 1
    `);
      const lr = latestRunRows[0];

      return {
        enabled: true,
        fromDate: snap.fromDate,
        toDate: snap.toDate,
        unallocatedCount: unallocCount,
        unallocatedAmount: paiseToMoney(unallocPaise),
        glReconciliation: {
          reconciled: glRecon.reconciled,
          variance: glRecon.variance,
          variancePaise: glRecon.variancePaise,
        },
        topProfitCentres: pcStats,
        topCostCentres,
        latestCycleRun: lr
          ? {
              cycleName: lr.name,
              periodMonth: lr.period_month,
              totalAllocated: paiseToMoney(toInt(lr.total_allocated_paise)),
              status: lr.status,
            }
          : null,
      };
    },
  );
}

export interface CostCentreDrilldownRow {
  voucherId: string;
  voucherLineId: string;
  voucherNumber: string;
  voucherType: string;
  date: IsoDate;
  partyName: string | null;
  ledgerName: string;
  costCentreName: string;
  profitCentreName: string | null;
  sharePercent: string;
  amount: Money;
  amountPaise: number;
  isCredit: boolean;
}

/**
 * Returns underlying Vouchers & Purchase Bills for a Cost Centre (rolling up descendants),
 * or unallocated lines when costCentreId === "unallocated".
 */
export async function getCostCentreDrilldownVouchers(
  scope: ReportScope,
  opts: {
    costCentreId: string;
    fromDate?: IsoDate;
    toDate?: IsoDate;
    costCategoryId?: string | null;
    limit?: number;
  },
  customClient?: Sql,
): Promise<CostCentreDrilldownRow[]> {
  const client = customClient ?? pgClient;
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, {
      fromDate: opts.fromDate,
      toDate: opts.toDate,
      costCategoryId: opts.costCategoryId,
    });
    const catId = opts.costCategoryId ?? snap.primaryCatId;
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
    const ccMap = new Map(snap.costCentres.map((c) => [c.id, c]));
    const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));

    if (opts.costCentreId === "unallocated") {
      if (snap.ccScope.restricted) return [];
      const allocatedLineIds = new Set(
        snap.allocs
          .filter((a) => a.costCategoryId === catId)
          .map((a) => a.voucherLineId),
      );
      const out: CostCentreDrilldownRow[] = [];
      for (const p of snap.postings) {
        if (allocatedLineIds.has(p.lineId)) continue;
        const absPaise = Math.abs(p.signedPaise);
        out.push({
          voucherId: p.voucherId,
          voucherLineId: p.lineId,
          voucherNumber: p.voucherNumber,
          voucherType: p.voucherType,
          date: p.date as IsoDate,
          partyName: p.partyName,
          ledgerName: p.ledgerName,
          costCentreName: "Unallocated",
          profitCentreName:
            p.profitCentreId && !p.isSystemPc
              ? (pcMap.get(p.profitCentreId)?.name ?? null)
              : null,
          sharePercent: "100.00",
          amount: paiseToMoney(absPaise),
          amountPaise: absPaise,
          isCredit: p.signedPaise >= 0,
        });
        if (out.length >= limit) break;
      }
      return out;
    }

    const subtreeIds = new Set(
      snap.costCentres
        .filter(
          (c) =>
            (c.id === opts.costCentreId ||
              c.path.includes(`/${opts.costCentreId}/`)) &&
            (!snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id)),
        )
        .map((c) => c.id),
    );
    if (subtreeIds.size === 0) return [];

    const out: CostCentreDrilldownRow[] = [];
    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      if (!subtreeIds.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      out.push({
        voucherId: p.voucherId,
        voucherLineId: p.lineId,
        voucherNumber: p.voucherNumber,
        voucherType: p.voucherType,
        date: p.date as IsoDate,
        partyName: p.partyName,
        ledgerName: p.ledgerName,
        costCentreName: ccMap.get(a.costCentreId)?.name ?? "Cost Centre",
        profitCentreName:
          p.profitCentreId && !p.isSystemPc
            ? (pcMap.get(p.profitCentreId)?.name ?? null)
            : null,
        sharePercent: formatMoney(a.sharePercent || "0"),
        amount: paiseToMoney(a.amountPaise),
        amountPaise: a.amountPaise,
        isCredit: p.signedPaise >= 0,
      });
      if (out.length >= limit) break;
    }
    return out;
  });
}
