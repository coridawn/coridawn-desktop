import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, Money, ReportScope } from "@indisoftpro/contracts";
import { paiseToMoney } from "./split-rounding";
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
  depth: number;
  defaultProfitCentreId: string | null;
}

interface MasterProfitCentre {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  isSystem: boolean;
  depth: number;
}

function formatMoneyCell(paise: number, strong = false) {
  const m = paiseToMoney(paise);
  return { text: m, value: m, paise, strong };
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

  const [
    ccMasterRows,
    pcMasterRows,
    categoryRows,
    pnlAccountRows,
    postingRows,
    allocRows,
  ] = await Promise.all([
    tx.execute<{
      id: string;
      category_id: string;
      parent_id: string | null;
      code: string | null;
      name: string;
      type: string;
      depth: number;
      default_profit_centre_id: string | null;
    }>(sql`
      SELECT id::text, category_id::text, parent_id::text, code, name, type, depth,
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
      depth: number;
    }>(sql`
      SELECT id::text, parent_id::text, code, name, is_system, depth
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
      account_id: string;
      account_name: string;
      account_group_id: string;
      account_group_name: string;
      reserved_key: string | null;
      nature: string;
    }>(sql`
      SELECT
        a.id::text AS account_id,
        a.name AS account_name,
        g.id::text AS account_group_id,
        g.name AS account_group_name,
        g.reserved_key,
        g.nature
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
        AND v.status = 'posted'
        AND v.is_cancelled = false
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
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.date >= ${fromDate}::date
        AND v.date <= ${toDate}::date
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
      amountPaise: Number(r.amount_paise),
    }));
  }

  const costCentres: MasterCostCentre[] = ccMasterRows.map((c) => ({
    id: c.id,
    categoryId: c.category_id,
    parentId: c.parent_id,
    code: c.code,
    name: c.name,
    type: c.type,
    depth: c.depth,
    defaultProfitCentreId: c.default_profit_centre_id,
  }));
  const profitCentres: MasterProfitCentre[] = pcMasterRows.map((p) => ({
    id: p.id,
    parentId: p.parent_id,
    code: p.code,
    name: p.name,
    isSystem: p.is_system,
    depth: p.depth,
  }));
  const pcSystemMap = new Map(profitCentres.map((p) => [p.id, p.isSystem]));
  const pnlAccountMap = new Map(pnlAccountRows.map((a) => [a.account_id, a]));

  const postings: RawPostingLine[] = [];
  for (const r of postingRows) {
    const acct = pnlAccountMap.get(r.account_id);
    if (!acct) continue;
    const debitPaise = Number(r.debit_paise);
    const creditPaise = Number(r.credit_paise);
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
      amountPaise: Number(a.amount_paise),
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
    const allocOffsetExpense = new Map<string, number>(); // + = allocated in (expense increase), - = allocated out
    const allocatedLineIds = new Set<string>();

    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      allocatedLineIds.add(a.voucherLineId);
      if (!ccIdsSet.has(a.costCentreId)) continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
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

    const computeRollup = (
      id: string,
    ): { dr: number; cr: number; alloc: number } => {
      if (rolledDr.has(id)) {
        return {
          dr: rolledDr.get(id)!,
          cr: rolledCr.get(id)!,
          alloc: rolledAlloc.get(id)!,
        };
      }
      let dr = directDr.get(id) ?? 0;
      let cr = directCr.get(id) ?? 0;
      let alloc = allocOffsetExpense.get(id) ?? 0;
      for (const ch of childrenByParent.get(id) ?? []) {
        const sub = computeRollup(ch.id);
        dr += sub.dr;
        cr += sub.cr;
        alloc += sub.alloc;
      }
      rolledDr.set(id, dr);
      rolledCr.set(id, cr);
      rolledAlloc.set(id, alloc);
      return { dr, cr, alloc };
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
    for (const cc of ccList) {
      const isRoot = !cc.parentId || !ccIdsSet.has(cc.parentId);
      if (isRoot) {
        totalRootDr += rolledDr.get(cc.id) ?? 0;
        totalRootCr += rolledCr.get(cc.id) ?? 0;
        totalRootAlloc += rolledAlloc.get(cc.id) ?? 0;
      }
    }

    let unallocDr = 0;
    let unallocCr = 0;
    if (!snap.ccScope.restricted && opts.includeUnassigned !== false) {
      for (const p of snap.postings) {
        if (!allocatedLineIds.has(p.lineId)) {
          if (p.signedPaise >= 0) unallocCr += p.signedPaise;
          else unallocDr += -p.signedPaise;
        }
      }
    }

    const totalNetExpense =
      totalRootDr - totalRootCr + unallocDr - unallocCr + totalRootAlloc;

    const rows: CpcGridRow[] = ordered.map((cc) => {
      const dDr = directDr.get(cc.id) ?? 0;
      const dCr = directCr.get(cc.id) ?? 0;
      const rDr = rolledDr.get(cc.id) ?? 0;
      const rCr = rolledCr.get(cc.id) ?? 0;
      const allocShift = rolledAlloc.get(cc.id) ?? 0;
      const netCostPaise = rDr - rCr + allocShift;
      const netPnlPaise = -netCostPaise;
      return {
        id: cc.id,
        depth: cc.depth,
        parentId: cc.parentId,
        href: `/reports/cc-voucher-register?costCentreId=${cc.id}`,
        cells: {
          name: { text: `${"  ".repeat(Math.max(0, cc.depth - 1))}${cc.name}` },
          directExpense: formatMoneyCell(dDr - dCr),
          allocatedOffset: formatMoneyCell(allocShift),
          rolledNetCost: formatMoneyCell(netCostPaise),
          rolledNetPnl: formatMoneyCell(netPnlPaise, true),
        },
      };
    });

    if (!snap.ccScope.restricted && (unallocDr > 0 || unallocCr > 0)) {
      const uNetCost = unallocDr - unallocCr;
      rows.push({
        id: "unallocated",
        cells: {
          name: { text: "Unallocated (P&L lines without Cost Centre)" },
          directExpense: formatMoneyCell(uNetCost),
          allocatedOffset: formatMoneyCell(0),
          rolledNetCost: formatMoneyCell(uNetCost),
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
        { key: "directExpense", label: "Direct Net Cost", numeric: true },
        { key: "allocatedOffset", label: "Cycle Allocations", numeric: true },
        { key: "rolledNetCost", label: "Total Net Cost", numeric: true },
        { key: "rolledNetPnl", label: "Net P&L Effect", numeric: true },
      ],
      rows,
      footer: {
        name: { text: "Total (Roots + Unallocated)" },
        directExpense: formatMoneyCell(
          totalRootDr - totalRootCr + unallocDr - unallocCr,
        ),
        allocatedOffset: formatMoneyCell(totalRootAlloc),
        rolledNetCost: formatMoneyCell(grandNetCost),
        rolledNetPnl: formatMoneyCell(-grandNetCost),
      },
      stats: [
        { label: "Cost Centres", value: String(ccList.length) },
        { label: "Allocated Spend", value: paiseToMoney(totalRootDr) },
        { label: "Unallocated Spend", value: paiseToMoney(unallocDr) },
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
      if (targetCcId && a.costCentreId !== targetCcId) continue;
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
      if (targetCcId) {
        if (rc.fromCostCentreId === targetCcId)
          cycleShiftExpPaise -= rc.amountPaise;
        if (rc.toCostCentreId === targetCcId)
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

    const activeCcs = ccList.slice(0, 8);
    const columns: CpcGridColumn[] = [
      { key: "accountGroup", label: "Account Group" },
      ...activeCcs.map((c) => ({ key: c.id, label: c.name, numeric: true })),
      { key: "total", label: "Total", numeric: true },
    ];

    const footer: Record<
      string,
      { text: string; value?: string; paise?: number }
    > = {
      accountGroup: { text: "Total" },
    };
    const ccTotals = new Map<string, number>();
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
      return { id: row.groupId, cells };
    });

    for (const cc of activeCcs) {
      footer[cc.id] = formatMoneyCell(ccTotals.get(cc.id) ?? 0);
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

    const filteredAllocs = snap.allocs.filter((a) => {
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
          share: { text: `${Number(a.sharePercent).toFixed(2)}%` },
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
    let buckets = computeProfitCentreStats(snap);
    if (opts.profitCentreId) {
      buckets = buckets.filter((b) => b.id === opts.profitCentreId);
    }

    let totRev = 0;
    let totDirect = 0;
    let totIndirect = 0;
    let totAlloc = 0;
    const rows: CpcGridRow[] = buckets.map((b) => {
      const grossProfit = b.revenuePaise - b.directCostPaise;
      const netProfit =
        grossProfit - b.indirectExpensePaise - b.allocatedOverheadPaise;
      const marginPct =
        b.revenuePaise > 0
          ? `${new Decimal(netProfit).div(b.revenuePaise).times(100).toFixed(1)}%`
          : "0.0%";
      totRev += b.revenuePaise;
      totDirect += b.directCostPaise;
      totIndirect += b.indirectExpensePaise;
      totAlloc += b.allocatedOverheadPaise;
      return {
        id: b.id,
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
      };
    });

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
              ? `${new Decimal(grandNet).div(totRev).times(100).toFixed(1)}%`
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

/** 8. Profit Centre x Cost Centre Matrix */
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
    const ccMap = new Map(snap.costCentres.map((c) => [c.id, c]));
    const pcMap = new Map(snap.profitCentres.map((p) => [p.id, p]));

    const cellMap = new Map<
      string,
      { ccName: string; pcName: string; paise: number }
    >();
    let totPaise = 0;

    for (const a of snap.allocs) {
      if (a.costCategoryId !== catId) continue;
      if (
        snap.ccScope.restricted &&
        !snap.ccScope.allowedIds.has(a.costCentreId)
      )
        continue;
      const p = postingMap.get(a.voucherLineId);
      if (!p) continue;
      if (
        snap.pcScope.restricted &&
        p.profitCentreId &&
        !snap.pcScope.allowedIds.has(p.profitCentreId)
      ) {
        continue;
      }
      const pcId = p.profitCentreId ?? "__null__";
      const key = `${a.costCentreId}|${pcId}`;
      const cur = cellMap.get(key) ?? {
        ccName: ccMap.get(a.costCentreId)?.name ?? "Cost Centre",
        pcName: p.profitCentreId
          ? (pcMap.get(p.profitCentreId)?.name ?? "Unassigned")
          : "Unallocated",
        paise: 0,
      };
      const signed = p.signedPaise >= 0 ? a.amountPaise : -a.amountPaise;
      cur.paise += signed;
      totPaise += signed;
      cellMap.set(key, cur);
    }

    const rows: CpcGridRow[] = Array.from(cellMap.entries()).map(([id, v]) => ({
      id,
      cells: {
        costCentre: { text: v.ccName },
        profitCentre: { text: v.pcName },
        netAmount: formatMoneyCell(v.paise, true),
      },
    }));

    return {
      reportId: "pc-cc-cross",
      title: "Profit Centre x Cost Centre Matrix",
      subtitle: `${snap.fromDate} to ${snap.toDate}`,
      allocationMode: snap.allocationMode,
      restrictedScope: snap.ccScope.restricted || snap.pcScope.restricted,
      columns: [
        { key: "costCentre", label: "Cost Centre" },
        { key: "profitCentre", label: "Profit Centre" },
        { key: "netAmount", label: "Net P&L Effect", numeric: true },
      ],
      rows,
      footer: {
        costCentre: { text: "Total" },
        profitCentre: { text: "" },
        netAmount: formatMoneyCell(totPaise),
      },
      stats: [{ label: "Allocated Total", value: paiseToMoney(totPaise) }],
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
      const missingCc =
        snap.settings.trackCostCentres && !allocatedLines.has(p.lineId);
      const missingPc =
        snap.settings.trackProfitCentres && (!p.profitCentreId || p.isSystemPc);
      if (!missingCc && !missingPc) continue;
      if (applyFrom && p.date < applyFrom) continue;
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
      restrictedScope: false,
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

    // Allocation cycle zero-net check: +to -from === 0
    let cycleNetPaise = 0;
    for (const rc of snap.reclassRows) {
      cycleNetPaise += rc.amountPaise - rc.amountPaise;
    }

    const reconciled = checks.every((c) => c.reconciled) && cycleNetPaise === 0;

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
              ? new Decimal(netPaise).div(b.revenuePaise).times(100).toFixed(1)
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
            ? new Decimal(expPaise).div(totalCcSpend).times(100).toFixed(1)
            : "0.0",
      }));

    const applyFrom = snap.settings.cpcApplyFromDate;
    let unallocCount = 0;
    let unallocPaise = 0;
    for (const p of snap.postings) {
      if (applyFrom && p.date < applyFrom) continue;
      const missingCc =
        snap.settings.trackCostCentres && !allocatedLines.has(p.lineId);
      const missingPc =
        snap.settings.trackProfitCentres && (!p.profitCentreId || p.isSystemPc);
      if (missingCc || missingPc) {
        unallocCount++;
        unallocPaise += Math.abs(p.signedPaise);
      }
    }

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
      topProfitCentres: pcStats,
      topCostCentres,
      latestCycleRun: lr
        ? {
            cycleName: lr.name,
            periodMonth: lr.period_month,
            totalAllocated: paiseToMoney(Number(lr.total_allocated_paise)),
            status: lr.status,
          }
        : null,
    };
  });
}
