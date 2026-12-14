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
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
} from "./derivation";
import type { AnalysisMode } from "./types";
import { paiseToMoney } from "./split-rounding";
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
}

export interface CpcGridColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export interface CpcGridRow {
  id: string;
  group?: string;
  depth?: number;
  parentId?: string | null;
  href?: string;
  cells: Record<
    string,
    { text: string; value?: string; paise?: number; strong?: boolean }
  >;
}

export interface CpcReportResult {
  reportId: CpcReportId;
  title: string;
  subtitle: string;
  allocationMode: AllocationViewMode;
  restrictedScope: boolean;
  columns: CpcGridColumn[];
  rows: CpcGridRow[];
  footer?: Record<string, { text: string; value?: string; paise?: number }>;
  stats: Array<{ label: string; value: string }>;
  notice: string | null;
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
  date: string;
  partyName: string | null;
  lineId: string;
  accountId: string;
  ledgerName: string;
  accountGroupId: string;
  accountGroupName: string;
  reservedKey: string | null;
  nature: string; // 'income' | 'expense'
  debitPaise: number;
  creditPaise: number;
  signedPaise: number; // credit - debit (+ = income, - = expense)
  profitCentreId: string | null;
  isSystemPc: boolean;
}

interface RawCostAlloc {
  voucherLineId: string;
  costCategoryId: string;
  costCentreId: string;
  amountPaise: number;
  sharePercent: string;
}

interface RawReclass {
  fromCostCentreId: string;
  toCostCentreId: string;
  sourceAccountGroupId: string | null;
  amountPaise: number;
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
  const [
    ccMasterRows,
    pcMasterRows,
    categoryRows,
    allGroupRows,
    pnlAccountRows,
    postingRows,
    allocRows,
    ccBudgetRows,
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
        AND g.nature IN ('income', 'expense')
        ${opts.accountGroupId ? sql`AND g.id = ${opts.accountGroupId}::uuid` : sql``}
    `),
    tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      date: string;
      party_name: string | null;
      line_id: string;
      account_id: string;
      ledger_name: string | null;
      debit_paise: string | number;
      credit_paise: string | number;
      profit_centre_id: string | null;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_number,
        v.voucher_type,
        v.date::text,
        v.party_name,
        vl.id::text AS line_id,
        vl.account_id::text AS account_id,
        vl.ledger_name,
        ROUND(vl.debit * 100)::bigint AS debit_paise,
        ROUND(vl.credit * 100)::bigint AS credit_paise,
        vl.profit_centre_id::text
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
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
    }>(sql`
      SELECT
        cca.voucher_line_id::text,
        cca.cost_category_id::text,
        cca.cost_centre_id::text,
        COALESCE(cca.amount_paise, 0)::bigint AS amount_paise,
        COALESCE(cca.share_percent, '100.00')::text AS share_percent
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
        AND b.dimension = 'cost_centre'
        AND b.status IN ('approved', 'locked')
      GROUP BY bl.dimension_id
    `),
  ]);

  let reclassRows: RawReclass[] = [];
  if (allocationMode === "post_allocation") {
    const rawRc = await tx.execute<{
      from_cost_centre_id: string;
      to_cost_centre_id: string;
      source_account_group_id: string | null;
      amount_paise: number;
    }>(sql`
      SELECT
        cr.from_cost_centre_id::text,
        cr.to_cost_centre_id::text,
        cr.source_account_group_id::text,
        COALESCE(cr.amount_paise, 0)::int AS amount_paise
      FROM cost_reclassification cr
      JOIN allocation_cycle_run acr ON acr.id = cr.run_id AND acr.company_id = cr.company_id
      WHERE cr.company_id = ${scope.companyId}::uuid
        AND acr.status = 'posted'
        AND cr.is_reversal = false
        AND cr.effective_date >= ${fromDate}::date
        AND cr.effective_date <= ${toDate}::date
    `);
    reclassRows = rawRc.map((r) => ({
      fromCostCentreId: r.from_cost_centre_id,
      toCostCentreId: r.to_cost_centre_id,
      sourceAccountGroupId: r.source_account_group_id,
      amountPaise: toInt(r.amount_paise),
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
  const pnlAccountMap = new Map(pnlAccountRows.map((a) => [a.account_id, a]));

  const postings: RawPostingLine[] = [];
  for (const r of postingRows) {
    const acct = pnlAccountMap.get(r.account_id);
    if (!acct) continue;
    const debitPaise = toInt(r.debit_paise);
    const creditPaise = toInt(r.credit_paise);
    postings.push({
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      voucherType: r.voucher_type,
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
    });
  }

  const allocs: RawCostAlloc[] = allocRows
    .filter((a) => a.cost_centre_id !== null)
    .map((a) => ({
      voucherLineId: a.voucher_line_id,
      costCategoryId: a.cost_category_id ?? primaryCat.id,
      costCentreId: a.cost_centre_id!,
      amountPaise: toInt(a.amount_paise),
      sharePercent: a.share_percent ?? "100.00",
    }));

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
    pnlAccountMap,
    ccBudgetMap,
    postings,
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

/** 1. Cost Centre Summary (Hierarchy Rollup) */
export async function getCostCentreSummaryReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const catId = opts.costCategoryId ?? snap.primaryCatId;
    const ccList = snap.costCentres.filter(
      (c) =>
        c.categoryId === catId &&
        (!snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id)),
    );
    const ccIdsSet = new Set(ccList.map((c) => c.id));
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));

    // Direct accumulations per CC
    const directDr = new Map<string, number>();
    const directCr = new Map<string, number>();
    const directTxns = new Map<string, Set<string>>();
    const allocOffsetExpense = new Map<string, number>(); // + = allocated in (expense increase), - = allocated out
    const allocatedLineIds = new Set<string>();

    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      allocatedLineIds.add(a.voucherLineId);
      if (!ccIdsSet.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      const tset = directTxns.get(a.costCentreId) ?? new Set<string>();
      tset.add(p.voucherId);
      directTxns.set(a.costCentreId, tset);
      const isCredit = p.signedPaise >= 0;
      if (isCredit) {
        directCr.set(
          a.costCentreId,
          (directCr.get(a.costCentreId) ?? 0) + a.amountPaise,
        );
      } else {
        directDr.set(
          a.costCentreId,
          (directDr.get(a.costCentreId) ?? 0) + a.amountPaise,
        );
      }
    }

    for (const rc of snap.reclassRows) {
      if (ccIdsSet.has(rc.fromCostCentreId)) {
        allocOffsetExpense.set(
          rc.fromCostCentreId,
          (allocOffsetExpense.get(rc.fromCostCentreId) ?? 0) - rc.amountPaise,
        );
      }
      if (ccIdsSet.has(rc.toCostCentreId)) {
        allocOffsetExpense.set(
          rc.toCostCentreId,
          (allocOffsetExpense.get(rc.toCostCentreId) ?? 0) + rc.amountPaise,
        );
      }
    }

    // Build hierarchy children map for safe bottom-up rollup
    const childrenByParent = new Map<string, MasterCostCentre[]>();
    for (const cc of ccList) {
      if (cc.parentId && ccIdsSet.has(cc.parentId)) {
        const arr = childrenByParent.get(cc.parentId) ?? [];
        arr.push(cc);
        childrenByParent.set(cc.parentId, arr);
      }
    }

    const rolledDr = new Map<string, number>();
    const rolledCr = new Map<string, number>();
    const rolledAlloc = new Map<string, number>();
    const rolledTxns = new Map<string, Set<string>>();

    const computeRollup = (
      id: string,
    ): { dr: number; cr: number; alloc: number; txns: Set<string> } => {
      if (rolledDr.has(id)) {
        return {
          dr: rolledDr.get(id)!,
          cr: rolledCr.get(id)!,
          alloc: rolledAlloc.get(id)!,
          txns: rolledTxns.get(id)!,
        };
      }
      let dr = directDr.get(id) ?? 0;
      let cr = directCr.get(id) ?? 0;
      let alloc = allocOffsetExpense.get(id) ?? 0;
      const txns = new Set<string>(directTxns.get(id) ?? []);
      for (const ch of childrenByParent.get(id) ?? []) {
        const sub = computeRollup(ch.id);
        dr += sub.dr;
        cr += sub.cr;
        alloc += sub.alloc;
        for (const vid of sub.txns) txns.add(vid);
      }
      rolledDr.set(id, dr);
      rolledCr.set(id, cr);
      rolledAlloc.set(id, alloc);
      rolledTxns.set(id, txns);
      return { dr, cr, alloc, txns };
    };
    for (const cc of ccList) computeRollup(cc.id);

    // Order depth-first so parents precede children cleanly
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

    let totalRootDr = 0;
    let totalRootCr = 0;
    let totalRootAlloc = 0;
    const totalAllTxns = new Set<string>();
    for (const cc of ccList) {
      const isRoot = !cc.parentId || !ccIdsSet.has(cc.parentId);
      if (isRoot) {
        totalRootDr += rolledDr.get(cc.id) ?? 0;
        totalRootCr += rolledCr.get(cc.id) ?? 0;
        totalRootAlloc += rolledAlloc.get(cc.id) ?? 0;
        for (const vid of rolledTxns.get(cc.id) ?? []) totalAllTxns.add(vid);
      }
    }

    let unallocDr = 0;
    let unallocCr = 0;
    const unallocTxns = new Set<string>();
    if (!snap.ccScope.restricted && opts.includeUnassigned !== false) {
      for (const p of snap.postings) {
        if (!allocatedLineIds.has(p.lineId)) {
          unallocTxns.add(p.voucherId);
          if (p.signedPaise >= 0) unallocCr += p.signedPaise;
          else unallocDr += -p.signedPaise;
        }
      }
    }

    const totalNetExpense =
      totalRootDr - totalRootCr + unallocDr - unallocCr + totalRootAlloc;
    const spendDenominator = Math.max(
      0,
      totalRootDr + unallocDr + totalRootAlloc,
    );
    let totalBudgetPaise = 0;
    for (const cc of ccList) {
      if (!cc.parentId || !ccIdsSet.has(cc.parentId)) {
        totalBudgetPaise += snap.ccBudgetMap.get(cc.id) ?? 0;
      }
    }

    const rows: CpcGridRow[] = ordered.map((cc) => {
      const dDr = directDr.get(cc.id) ?? 0;
      const dCr = directCr.get(cc.id) ?? 0;
      const rDr = rolledDr.get(cc.id) ?? 0;
      const rCr = rolledCr.get(cc.id) ?? 0;
      const allocShift = rolledAlloc.get(cc.id) ?? 0;
      const netCostPaise = rDr - rCr + allocShift;
      const netPnlPaise = -netCostPaise;
      const grossExp = Math.max(0, rDr + allocShift);
      const sharePct =
        spendDenominator > 0
          ? `${formatFixed(D(grossExp).div(spendDenominator).times(100), 1)}%`
          : "0.0%";
      const budgetPaise = snap.ccBudgetMap.get(cc.id) ?? 0;
      const variancePaise = budgetPaise > 0 ? budgetPaise - netCostPaise : 0;
      const txnCount = rolledTxns.get(cc.id)?.size ?? 0;
      return {
        id: cc.id,
        depth: cc.depth,
        parentId: cc.parentId,
        href: `/reports/cc-voucher-register?costCentreId=${cc.id}`,
        cells: {
          name: { text: `${"  ".repeat(Math.max(0, cc.depth - 1))}${cc.name}` },
          expense: formatMoneyCell(rDr),
          revenue: formatMoneyCell(rCr),
          directExpense: formatMoneyCell(dDr - dCr),
          allocatedOffset: formatMoneyCell(allocShift),
          rolledNetCost: formatMoneyCell(netCostPaise),
          sharePercent: { text: sharePct },
          budget: formatMoneyCell(budgetPaise),
          variance: formatMoneyCell(variancePaise),
          txnCount: { text: String(txnCount), value: String(txnCount) },
          rolledNetPnl: formatMoneyCell(netPnlPaise, true),
        },
      };
    });

    if (!snap.ccScope.restricted && (unallocDr > 0 || unallocCr > 0)) {
      const uNetCost = unallocDr - unallocCr;
      const uSharePct =
        spendDenominator > 0
          ? `${formatFixed(D(unallocDr).div(spendDenominator).times(100), 1)}%`
          : "0.0%";
      rows.push({
        id: "unallocated",
        cells: {
          name: { text: "Unallocated (P&L lines without Cost Centre)" },
          expense: formatMoneyCell(unallocDr),
          revenue: formatMoneyCell(unallocCr),
          directExpense: formatMoneyCell(uNetCost),
          allocatedOffset: formatMoneyCell(0),
          rolledNetCost: formatMoneyCell(uNetCost),
          sharePercent: { text: uSharePct },
          budget: formatMoneyCell(0),
          variance: formatMoneyCell(0),
          txnCount: {
            text: String(unallocTxns.size),
            value: String(unallocTxns.size),
          },
          rolledNetPnl: formatMoneyCell(-uNetCost, true),
        },
      });
    }

    const grandNetCost = totalNetExpense;
    return {
      reportId: "cc-summary",
      title: "Cost Centre Summary",
      subtitle: `${snap.fromDate} to ${snap.toDate} (${snap.allocationMode === "post_allocation" ? "Post-allocation" : "Pre-allocation"})`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted,
      columns: [
        { key: "name", label: "Cost Centre" },
        { key: "expense", label: "Expense", numeric: true },
        { key: "revenue", label: "Revenue", numeric: true },
        { key: "directExpense", label: "Direct Net Cost", numeric: true },
        { key: "allocatedOffset", label: "Cycle Allocations", numeric: true },
        { key: "rolledNetCost", label: "Total Net Cost", numeric: true },
        { key: "sharePercent", label: "% Spend", numeric: true },
        { key: "budget", label: "Budget", numeric: true },
        { key: "variance", label: "Variance", numeric: true },
        { key: "txnCount", label: "Txns", numeric: true },
        { key: "rolledNetPnl", label: "Net P&L Effect", numeric: true },
      ],
      rows,
      footer: {
        name: { text: "Total (Roots + Unallocated)" },
        expense: formatMoneyCell(totalRootDr + unallocDr),
        revenue: formatMoneyCell(totalRootCr + unallocCr),
        directExpense: formatMoneyCell(
          totalRootDr - totalRootCr + unallocDr - unallocCr,
        ),
        allocatedOffset: formatMoneyCell(totalRootAlloc),
        rolledNetCost: formatMoneyCell(grandNetCost),
        sharePercent: { text: spendDenominator > 0 ? "100.0%" : "0.0%" },
        budget: formatMoneyCell(totalBudgetPaise),
        variance: formatMoneyCell(
          totalBudgetPaise > 0 ? totalBudgetPaise - grandNetCost : 0,
        ),
        txnCount: {
          text: String(totalAllTxns.size + unallocTxns.size),
          value: String(totalAllTxns.size + unallocTxns.size),
        },
        rolledNetPnl: formatMoneyCell(-grandNetCost),
      },
      stats: [
        { label: "Cost Centres", value: String(ccList.length) },
        {
          label: "Allocated Spend",
          value: formatInrText(paiseToMoney(totalRootDr)),
        },
        {
          label: "Unallocated Spend",
          value: formatInrText(paiseToMoney(unallocDr)),
        },
      ],
      notice: snap.ccScope.restricted
        ? "Filtered to cost centres assigned to your user account."
        : null,
    };
  });
}

/** 2. Cost Centre P&L Statement */
export async function getCostCentrePnlReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const catId = opts.costCategoryId ?? snap.primaryCatId;
    const allowedCc = new Set(
      snap.costCentres
        .filter(
          (c) => !snap.ccScope.restricted || snap.ccScope.allowedIds.has(c.id),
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
        groupName: p.accountGroupName,
        ledgerName: p.ledgerName,
        incPaise: 0,
        expPaise: 0,
      };
      if (p.signedPaise >= 0) existing.incPaise += a.amountPaise;
      else existing.expPaise += a.amountPaise;
      byKey.set(key, existing);
    }

    // Add allocation cycle shift row if filtered/present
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
        group: v.nature === "income" ? "Income" : "Expenses",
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
        { key: "income", label: "Income", numeric: true },
        { key: "expense", label: "Expense", numeric: true },
        { key: "net", label: "Net Impact", numeric: true },
      ],
      rows,
      footer: {
        group: { text: "Net Total" },
        income: formatMoneyCell(totInc),
        expense: formatMoneyCell(totExp),
        net: formatMoneyCell(totInc - totExp),
      },
      stats: [
        { label: "Total Income", value: paiseToMoney(totInc) },
        { label: "Total Expense", value: paiseToMoney(totExp) },
        { label: "Net P&L", value: paiseToMoney(totInc - totExp) },
      ],
      notice: null,
    };
  });
}

/** 3. Cost Centre Category Breakup Matrix (Cost Centres x Account Groups) */
export async function getCostCentreBreakupReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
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

    const matrix = new Map<
      string,
      {
        groupId: string;
        groupName: string;
        totalPaise: number;
        byCc: Map<string, number>;
      }
    >();
    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId || !ccSet.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      const entry = matrix.get(p.accountGroupId) ?? {
        groupId: p.accountGroupId,
        groupName: p.accountGroupName,
        totalPaise: 0,
        byCc: new Map<string, number>(),
      };
      const val = p.signedPaise >= 0 ? -a.amountPaise : a.amountPaise; // net cost
      entry.totalPaise += val;
      entry.byCc.set(
        a.costCentreId,
        (entry.byCc.get(a.costCentreId) ?? 0) + val,
      );
      matrix.set(p.accountGroupId, entry);
    }

    const groupNameMap = new Map<string, string>();
    for (const g of snap.groupMap.values()) {
      groupNameMap.set(g.id, g.name);
    }
    for (const rc of snap.reclassRows) {
      const grpId = rc.sourceAccountGroupId ?? "__cycle_alloc__";
      const grpName = rc.sourceAccountGroupId
        ? (groupNameMap.get(rc.sourceAccountGroupId) ?? "Allocated Overheads")
        : "Allocated Overheads";
      const entry = matrix.get(grpId) ?? {
        groupId: grpId,
        groupName: grpName,
        totalPaise: 0,
        byCc: new Map<string, number>(),
      };
      if (ccSet.has(rc.fromCostCentreId)) {
        entry.totalPaise -= rc.amountPaise;
        entry.byCc.set(
          rc.fromCostCentreId,
          (entry.byCc.get(rc.fromCostCentreId) ?? 0) - rc.amountPaise,
        );
      }
      if (ccSet.has(rc.toCostCentreId)) {
        entry.totalPaise += rc.amountPaise;
        entry.byCc.set(
          rc.toCostCentreId,
          (entry.byCc.get(rc.toCostCentreId) ?? 0) + rc.amountPaise,
        );
      }
      matrix.set(grpId, entry);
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

    const footer: Record<
      string,
      { text: string; value?: string; paise?: number }
    > = {
      accountGroup: { text: "Total" },
    };
    const ccTotals = new Map<string, number>();
    let otherTotal = 0;
    let grandTotal = 0;

    const rows: CpcGridRow[] = Array.from(matrix.values()).map((row) => {
      const cells: CpcGridRow["cells"] = {
        accountGroup: { text: row.groupName },
        total: formatMoneyCell(row.totalPaise, true),
      };
      grandTotal += row.totalPaise;
      for (const cc of activeCcs) {
        const val = row.byCc.get(cc.id) ?? 0;
        cells[cc.id] = formatMoneyCell(val);
        ccTotals.set(cc.id, (ccTotals.get(cc.id) ?? 0) + val);
      }
      if (hasOverflowCcs) {
        let otherVal = 0;
        for (const oid of overflowCcIds) {
          otherVal += row.byCc.get(oid) ?? 0;
        }
        cells.__other__ = formatMoneyCell(otherVal);
        otherTotal += otherVal;
      }
      return { id: row.groupId, cells };
    });

    for (const cc of activeCcs) {
      footer[cc.id] = formatMoneyCell(ccTotals.get(cc.id) ?? 0);
    }
    if (hasOverflowCcs) {
      footer.__other__ = formatMoneyCell(otherTotal);
    }
    footer.total = formatMoneyCell(grandTotal);

    return {
      reportId: "cc-breakup",
      title: "Cost Centre Breakup by Account Group",
      subtitle: `${snap.fromDate} to ${snap.toDate}`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted,
      columns,
      rows,
      footer,
      stats: [
        { label: "Groups Covered", value: String(rows.length) },
        { label: "Total Net Spend", value: paiseToMoney(grandTotal) },
      ],
      notice: null,
    };
  });
}

/** 4. Cost Centre Voucher Register */
export async function getCostCentreVoucherRegisterReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const ccMap = new Map(snap.costCentres.map((c) => [c.id, c]));
    const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));

    let filteredAllocs = snap.allocs.filter((a) => {
      if (
        snap.ccScope.restricted &&
        !snap.ccScope.allowedIds.has(a.costCentreId)
      ) {
        return false;
      }
      if (opts.costCentreId && a.costCentreId !== opts.costCentreId)
        return false;
      if (opts.costCategoryId && a.costCategoryId !== opts.costCategoryId)
        return false;
      return true;
    });

    if (opts.includeNetZeroPairs === false) {
      // Group by (costCentreId, accountId, amountPaise) and cancel matching Dr/Cr pairs
      const netBalanceByKey = new Map<string, number>();
      for (const a of filteredAllocs) {
        const p = postingMap.get(a.voucherLineId);
        if (!p) continue;
        const signed = p.signedPaise >= 0 ? a.amountPaise : -a.amountPaise;
        const k = `${a.costCentreId}::${p.accountId}`;
        netBalanceByKey.set(k, (netBalanceByKey.get(k) ?? 0) + signed);
      }
      filteredAllocs = filteredAllocs.filter((a) => {
        const p = postingMap.get(a.voucherLineId);
        if (!p) return false;
        const k = `${a.costCentreId}::${p.accountId}`;
        return (netBalanceByKey.get(k) ?? 0) !== 0;
      });
    }

    let totalDr = 0;
    let totalCr = 0;
    const rows: CpcGridRow[] = [];

    for (let i = 0; i < filteredAllocs.length; i++) {
      const a = filteredAllocs[i]!;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      if (opts.profitCentreId && p.profitCentreId !== opts.profitCentreId)
        continue;
      const isCr = p.signedPaise >= 0;
      if (isCr) totalCr += a.amountPaise;
      else totalDr += a.amountPaise;
      const ccName = ccMap.get(a.costCentreId)?.name ?? "Cost Centre";
      const pcName =
        p.profitCentreId && !p.isSystemPc
          ? (pcMap.get(p.profitCentreId)?.name ?? "—")
          : "—";

      rows.push({
        id: `${a.voucherLineId}-${a.costCentreId}-${i}`,
        href: `/vouchers/${p.voucherId}`,
        cells: {
          date: { text: p.date },
          voucherNumber: { text: p.voucherNumber },
          costCentre: { text: ccName },
          ledger: { text: p.ledgerName },
          profitCentre: { text: pcName },
          share: { text: `${formatMoney(a.sharePercent || "0")}%` },
          debit: formatMoneyCell(isCr ? 0 : a.amountPaise),
          credit: formatMoneyCell(isCr ? a.amountPaise : 0),
        },
      });
    }

    return {
      reportId: "cc-voucher-register",
      title: "Cost Centre Voucher Register",
      subtitle: `${snap.fromDate} to ${snap.toDate}`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted,
      columns: [
        { key: "date", label: "Date" },
        { key: "voucherNumber", label: "Voucher #" },
        { key: "costCentre", label: "Cost Centre" },
        { key: "ledger", label: "Ledger" },
        { key: "profitCentre", label: "Profit Centre" },
        { key: "share", label: "Share %", numeric: true },
        { key: "debit", label: "Debit", numeric: true },
        { key: "credit", label: "Credit", numeric: true },
      ],
      rows,
      footer: {
        date: { text: `${rows.length} allocations` },
        voucherNumber: { text: "" },
        costCentre: { text: "" },
        ledger: { text: "" },
        profitCentre: { text: "" },
        share: { text: "" },
        debit: formatMoneyCell(totalDr),
        credit: formatMoneyCell(totalCr),
      },
      stats: [
        { label: "Total Debits", value: paiseToMoney(totalDr) },
        { label: "Total Credits", value: paiseToMoney(totalCr) },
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
    const key = pcId ?? "__null__";
    const ex = buckets.get(key);
    if (ex) return ex;
    const pc = pcId ? pcById.get(pcId) : undefined;
    const b: Bucket = {
      id: key,
      name: pc ? pc.name : "Unallocated (No Profit Centre)",
      isSystem: pc?.isSystem ?? true,
      revenuePaise: 0,
      directCostPaise: 0,
      indirectExpensePaise: 0,
      allocatedOverheadPaise: 0,
    };
    buckets.set(key, b);
    return b;
  };

  // Seed user PCs so they always appear in structured comparisons
  for (const pc of snap.profitCentres) {
    if (!pc.isSystem) ensureBucket(pc.id);
  }

  for (const p of snap.postings) {
    const b = ensureBucket(p.profitCentreId);
    if (p.nature === "income") {
      b.revenuePaise += p.signedPaise; // credit - debit
    } else {
      const exp = -p.signedPaise; // debit - credit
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
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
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
  });
}

/** 6. Profit Centre Comparison */
export async function getProfitCentreComparisonReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const res = await getProfitCentrePnlReport(scope, opts, customClient);
  return {
    ...res,
    reportId: "pc-comparison",
    title: "Branch / Profit Centre Comparison",
  };
}

/** 7. Profit Centre Breakup by Account Group */
export async function getProfitCentreBreakupReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);
    const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));
    const allowedPc = new Set(
      snap.profitCentres
        .filter(
          (p) => !snap.pcScope.restricted || snap.pcScope.allowedIds.has(p.id),
        )
        .map((p) => p.id),
    );

    const byKey = new Map<
      string,
      { pcName: string; nature: string; groupName: string; paise: number }
    >();
    let netTotal = 0;

    for (const p of snap.postings) {
      if (p.profitCentreId && !allowedPc.has(p.profitCentreId)) continue;
      if (opts.profitCentreId && p.profitCentreId !== opts.profitCentreId)
        continue;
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
        if (!allowedPc.has(pcId)) return;
        if (opts.profitCentreId && pcId !== opts.profitCentreId) return;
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
  });
}

/** 8. Profit Centre x Cost Centre Matrix (True Cross-Tab) */
export async function getProfitCentreCostCentreMatrixReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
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

    const matrix = new Map<string, Map<string, number>>();
    let hasUnallocatedPcCol = false;
    let totPaise = 0;

    const addCell = (ccId: string, pcKey: string, signedPaise: number) => {
      if (!ccMap.has(ccId)) return;
      const row = matrix.get(ccId) ?? new Map<string, number>();
      row.set(pcKey, (row.get(pcKey) ?? 0) + signedPaise);
      matrix.set(ccId, row);
      totPaise += signedPaise;
    };

    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      if (!ccMap.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      if (
        snap.pcScope.restricted &&
        p.profitCentreId &&
        !snap.pcScope.allowedIds.has(p.profitCentreId)
      ) {
        continue;
      }
      const isUserPc = Boolean(p.profitCentreId && !p.isSystemPc);
      const pcKey = isUserPc ? p.profitCentreId! : "__unallocated__";
      if (!isUserPc) hasUnallocatedPcCol = true;
      const signed = p.signedPaise >= 0 ? a.amountPaise : -a.amountPaise;
      addCell(a.costCentreId, pcKey, signed);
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
        addCell(rc.fromCostCentreId, fromKey, rc.amountPaise); // expense moved out
      }
      if (ccMap.has(rc.toCostCentreId)) {
        addCell(rc.toCostCentreId, toKey, -rc.amountPaise); // expense moved in
      }
    }

    const pcCols = [
      ...userPcs.map((p) => ({ key: p.id, label: p.name })),
      ...(hasUnallocatedPcCol
        ? [{ key: "__unallocated__", label: "Unallocated" }]
        : []),
    ];

    const colTotals = new Map<string, number>();
    const rows: CpcGridRow[] = [];

    for (const cc of ccList) {
      const cellMap = matrix.get(cc.id);
      if (!cellMap && ccList.length > 25) continue;
      const cells: CpcGridRow["cells"] = {
        costCentre: {
          text: `${"  ".repeat(Math.max(0, cc.depth - 1))}${cc.name}`,
        },
      };
      let rowTotal = 0;
      for (const col of pcCols) {
        const val = cellMap?.get(col.key) ?? 0;
        cells[col.key] = formatMoneyCell(val);
        colTotals.set(col.key, (colTotals.get(col.key) ?? 0) + val);
        rowTotal += val;
      }
      cells.rowTotal = formatMoneyCell(rowTotal, true);
      rows.push({
        id: cc.id,
        depth: cc.depth,
        parentId: cc.parentId,
        cells,
      });
    }

    const footer: Record<
      string,
      { text: string; value?: string; paise?: number }
    > = {
      costCentre: { text: "Column Total" },
    };
    for (const col of pcCols) {
      footer[col.key] = formatMoneyCell(colTotals.get(col.key) ?? 0);
    }
    footer.rowTotal = formatMoneyCell(totPaise);

    return {
      reportId: "pc-cc-cross",
      title: "Cost Centre x Profit Centre Allocation Matrix",
      subtitle: `${snap.fromDate} to ${snap.toDate} (${snap.allocationMode === "post_allocation" ? "Post-allocation" : "Pre-allocation"})`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted || snap.pcScope.restricted,
      columns: [
        { key: "costCentre", label: "Cost Centre" },
        ...pcCols.map((c) => ({ key: c.key, label: c.label, numeric: true })),
        { key: "rowTotal", label: "Row Total", numeric: true },
      ],
      rows,
      footer,
      stats: [
        { label: "Cost Centres", value: String(rows.length) },
        { label: "Profit Centres", value: String(userPcs.length) },
        { label: "Allocated Total", value: paiseToMoney(totPaise) },
      ],
      notice: null,
    };
  });
}

/** 9. Unallocated & Exceptions Report */
export async function getUnallocatedExceptionsReport(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<CpcReportResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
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
  });
}

/** 10. Mathematical Proof: SUM(Allocated Centres) + Unallocated === GL P&L Net (exact paise) */
export async function verifyCpcGlReconciliation(
  scope: ReportScope,
  opts: CpcReportOptions = {},
  customClient?: Sql,
): Promise<GlReconciliationResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const snap = await loadCpcReportSnapshotInTx(tx, scope, opts);

    let glIncomePaise = 0;
    let glExpensePaise = 0;
    for (const p of snap.postings) {
      if (p.nature === "income") glIncomePaise += p.signedPaise;
      else glExpensePaise += -p.signedPaise;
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
        allocSignedPaise += p.signedPaise >= 0 ? a.amountPaise : -a.amountPaise;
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
    };
  });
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
    title: "CPC vs GL P&L Reconciliation",
    subtitle: `${recon.fromDate} to ${recon.toDate}`,
    allocationMode: opts.allocationMode ?? "post_allocation",
    restrictedScope: recon.restrictedScope,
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
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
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

    // Top Cost Centres by Expense
    const ccExp = new Map<string, number>();
    const postingMap = new Map(snap.postings.map((p) => [p.lineId, p]));
    const allocatedLines = new Set<string>();
    for (const a of snap.allocs) {
      if (a.costCategoryId !== snap.primaryCatId) continue;
      allocatedLines.add(a.voucherLineId);
      const p = postingMap.get(a.voucherLineId);
      if (!p || p.signedPaise >= 0) continue;
      ccExp.set(
        a.costCentreId,
        (ccExp.get(a.costCentreId) ?? 0) + a.amountPaise,
      );
    }
    const ccNameMap = new Map(snap.costCentres.map((c) => [c.id, c.name]));
    const totalCcSpend = Array.from(ccExp.values()).reduce((a, b) => a + b, 0);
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

    const glRecon = await verifyCpcGlReconciliation(
      scope,
      { fromDate: snap.fromDate, toDate: snap.toDate },
      client,
    );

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
  });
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
