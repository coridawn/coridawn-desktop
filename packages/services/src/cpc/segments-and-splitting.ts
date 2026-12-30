import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import { paiseToMoney, splitAmountPaise } from "./split-rounding";
import { assertCpcPermission, getUserAllowedCentreScope } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

export interface PcSplitRatio {
  profitCentreId: string;
  weightPaise: number;
}

export interface SplitLineOutput {
  accountId: string;
  profitCentreId: string;
  debitPaise: number;
  creditPaise: number;
  isSplitGenerated: boolean;
  narration?: string | null;
}

/**
 * Module 3.1a: Active Document Splitting.
 * Proportionally splits Balance Sheet / Tax / Party lines across Profit Centres
 * of the underlying Sales/Purchase lines using exact largest-remainder paise splitting.
 */
export function splitAmountAcrossProfitCentres(
  totalPaise: number,
  ratios: ReadonlyArray<PcSplitRatio>,
): Array<{ profitCentreId: string; amountPaise: number }> {
  const valid = ratios.filter((r) => r.profitCentreId && r.weightPaise > 0);
  if (valid.length === 0 || totalPaise === 0) return [];
  const absPaise = Math.abs(totalPaise);
  const split = splitAmountPaise(
    absPaise,
    valid.map((r, idx) => ({
      costCentreId: r.profitCentreId,
      costCentreName: r.profitCentreId,
      weight: String(r.weightPaise),
      sortOrder: idx,
    })),
  );
  return split.map((s) => ({
    profitCentreId: s.costCentreId,
    amountPaise: totalPaise >= 0 ? s.amountPaise : -s.amountPaise,
  }));
}

/**
 * Module 3.1b: Passive Document Splitting.
 * Reads the Profit Centre split ratios from an already-posted invoice
 * so a Payment / Receipt / Settlement inherits the exact same PC ratios.
 */
export async function getInvoiceProfitCentreRatios(
  scope: ReportScope,
  invoiceVoucherId: string,
  customClient?: Sql,
): Promise<PcSplitRatio[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      profit_centre_id: string;
      weight_paise: string;
    }>(sql`
      SELECT
        vl.profit_centre_id::text,
        SUM(GREATEST(ROUND(ABS(vl.debit) * 100), ROUND(ABS(vl.credit) * 100)))::bigint::text AS weight_paise
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND vl.voucher_id = ${invoiceVoucherId}::uuid
        AND vl.profit_centre_id IS NOT NULL
        AND g.nature IN ('income', 'expense')
      GROUP BY vl.profit_centre_id
      ORDER BY weight_paise DESC
    `);
    return rows
      .map((r) => ({
        profitCentreId: r.profit_centre_id,
        weightPaise: toInt(r.weight_paise),
      }))
      .filter((r) => r.weightPaise > 0);
  });
}

/**
 * Module 3.1c: Zero-Balance Clearing Line Generator.
 * Ensures every Profit Centre in a multi-PC journal balances to Dr === Cr (₹0.00 net imbalance).
 */
export function generateZeroBalanceClearingLines(
  lines: ReadonlyArray<{
    profitCentreId: string;
    debitPaise: number;
    creditPaise: number;
  }>,
  clearingAccountId: string,
): SplitLineOutput[] {
  const netByPc = new Map<string, number>();
  for (const l of lines) {
    if (!l.profitCentreId) continue;
    const prev = netByPc.get(l.profitCentreId) ?? 0;
    netByPc.set(l.profitCentreId, prev + (l.debitPaise - l.creditPaise));
  }

  const out: SplitLineOutput[] = [];
  for (const [pcId, net] of netByPc.entries()) {
    if (net === 0) continue;
    out.push({
      accountId: clearingAccountId,
      profitCentreId: pcId,
      debitPaise: net < 0 ? Math.abs(net) : 0,
      creditPaise: net > 0 ? net : 0,
      isSplitGenerated: true,
      narration: "Inter-PC Zero-Balance Clearing",
    });
  }
  return out;
}

export interface ProfitCentreBalanceSheetRow {
  profitCentreId: string;
  profitCentreName: string;
  assetsPaise: number;
  assets: Money;
  liabilitiesPaise: number;
  liabilities: Money;
  equityAndRetainedPaise: number;
  equityAndRetained: Money;
  capitalEmployedPaise: number;
  capitalEmployed: Money;
  ebitPaise: number;
  ebit: Money;
  revenuePaise: number;
  revenue: Money;
  rocePercent: string;
  assetTurnover: string;
  balanced: boolean;
}

export interface ProfitCentreBalanceSheetReport {
  asOfDate: IsoDate;
  rows: ProfitCentreBalanceSheetRow[];
  consolidatedAssets: Money;
  consolidatedLiabilitiesAndEquity: Money;
  variancePaise: number;
  reconciled: boolean;
}

/**
 * Module 3.2: Profit Centre Balance Sheet & ROCE Dashboard.
 * Reconciled to the consolidated company Balance Sheet with exact paise verification.
 */
export async function getProfitCentreBalanceSheetReport(
  scope: ReportScope,
  opts?: { asOfDate?: IsoDate },
  customClient?: Sql,
): Promise<ProfitCentreBalanceSheetReport> {
  const client = customClient ?? pgClient;
  const asOfDate = opts?.asOfDate ?? scope.period.to;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [pcScope, pcRows, balRows] = await Promise.all([
      getUserAllowedCentreScope(
        tx,
        scope.companyId,
        scope.userId,
        "profit_centre",
        "view",
      ),
      tx.execute<{
        id: string;
        parent_id: string | null;
        name: string;
        is_system: boolean;
      }>(sql`
        SELECT id::text, parent_id::text, name, is_system
        FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid
        ORDER BY is_system ASC, depth ASC, sort_order ASC, name ASC
      `),
      tx.execute<{
        profit_centre_id: string | null;
        nature: string;
        net_dr_paise: string;
      }>(sql`
        SELECT
          vl.profit_centre_id::text,
          g.nature,
          COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100)), 0)::bigint::text AS net_dr_paise
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE vl.company_id = ${scope.companyId}::uuid
          AND v.status IN ('posted', 'reversed', 'amended')
          AND (v.is_cancelled = false OR v.status = 'reversed')
          AND v.date <= ${asOfDate}::date
        GROUP BY vl.profit_centre_id, g.nature
      `),
    ]);

    const pcSystemById = new Map(pcRows.map((p) => [p.id, p.is_system]));
    type Acc = {
      assets: number;
      liabilities: number;
      equity: number;
      income: number;
      expense: number;
    };
    const byPc = new Map<string, Acc>();
    const ensure = (id: string): Acc => {
      let a = byPc.get(id);
      if (!a) {
        a = { assets: 0, liabilities: 0, equity: 0, income: 0, expense: 0 };
        byPc.set(id, a);
      }
      return a;
    };

    for (const r of balRows) {
      const isSys = r.profit_centre_id
        ? Boolean(pcSystemById.get(r.profit_centre_id))
        : true;
      const key =
        r.profit_centre_id && !isSys ? r.profit_centre_id : "__unallocated__";
      if (pcScope.restricted && !pcScope.allowedIds.has(key)) continue;
      const acc = ensure(key);
      const netDr = toInt(r.net_dr_paise);
      if (r.nature === "asset" || r.nature === "assets") acc.assets += netDr;
      else if (r.nature === "liability" || r.nature === "liabilities")
        acc.liabilities += -netDr;
      else if (r.nature === "equity") acc.equity += -netDr;
      else if (r.nature === "income") acc.income += -netDr;
      else if (r.nature === "expense") acc.expense += netDr;
    }

    const userPcs = pcRows.filter(
      (p) =>
        !p.is_system && (!pcScope.restricted || pcScope.allowedIds.has(p.id)),
    );
    const userPcIds = new Set(userPcs.map((p) => p.id));
    const childrenByParent = new Map<string, string[]>();
    for (const p of userPcs) {
      if (p.parent_id && userPcIds.has(p.parent_id)) {
        const arr = childrenByParent.get(p.parent_id) ?? [];
        arr.push(p.id);
        childrenByParent.set(p.parent_id, arr);
      }
    }
    const rolledByPc = new Map<string, Acc>();
    const rollAcc = (id: string): Acc => {
      const hit = rolledByPc.get(id);
      if (hit) return hit;
      const base = byPc.get(id) ?? {
        assets: 0,
        liabilities: 0,
        equity: 0,
        income: 0,
        expense: 0,
      };
      const out: Acc = { ...base };
      for (const ch of childrenByParent.get(id) ?? []) {
        const sub = rollAcc(ch);
        out.assets += sub.assets;
        out.liabilities += sub.liabilities;
        out.equity += sub.equity;
        out.income += sub.income;
        out.expense += sub.expense;
      }
      rolledByPc.set(id, out);
      return out;
    };

    let totalAssetsPaise = 0;
    let totalLiabEqPaise = 0;
    const rows: ProfitCentreBalanceSheetRow[] = [];

    const pushRow = (
      pcId: string,
      pcName: string,
      acc: Acc,
      countInTotal: boolean,
    ) => {
      const ebitPaise = acc.income - acc.expense;
      const equityAndRetainedPaise = acc.equity + ebitPaise;
      const capitalEmployedPaise = acc.assets - acc.liabilities;
      const rocePercent =
        capitalEmployedPaise > 0
          ? formatFixed(D(ebitPaise).div(capitalEmployedPaise).times(100), 2)
          : "0.00";
      const assetTurnover =
        acc.assets > 0 ? formatFixed(D(acc.income).div(acc.assets), 2) : "0.00";

      if (countInTotal) {
        totalAssetsPaise += acc.assets;
        totalLiabEqPaise += acc.liabilities + equityAndRetainedPaise;
      }

      rows.push({
        profitCentreId: pcId,
        profitCentreName: pcName,
        assetsPaise: acc.assets,
        assets: paiseToMoney(acc.assets),
        liabilitiesPaise: acc.liabilities,
        liabilities: paiseToMoney(acc.liabilities),
        equityAndRetainedPaise,
        equityAndRetained: paiseToMoney(equityAndRetainedPaise),
        capitalEmployedPaise,
        capitalEmployed: paiseToMoney(capitalEmployedPaise),
        ebitPaise,
        ebit: paiseToMoney(ebitPaise),
        revenuePaise: acc.income,
        revenue: paiseToMoney(acc.income),
        rocePercent,
        assetTurnover,
        balanced: acc.assets === acc.liabilities + equityAndRetainedPaise,
      });
    };

    for (const pc of userPcs) {
      const rolled = rollAcc(pc.id);
      if (
        rolled.assets === 0 &&
        rolled.liabilities === 0 &&
        rolled.equity === 0 &&
        rolled.income === 0 &&
        rolled.expense === 0
      ) {
        continue;
      }
      const isRoot = !pc.parent_id || !userPcIds.has(pc.parent_id);
      pushRow(pc.id, pc.name, rolled, isRoot);
    }

    const unalloc = byPc.get("__unallocated__");
    if (
      unalloc &&
      !pcScope.restricted &&
      (unalloc.assets !== 0 ||
        unalloc.liabilities !== 0 ||
        unalloc.equity !== 0 ||
        unalloc.income !== 0 ||
        unalloc.expense !== 0)
    ) {
      pushRow("__unallocated__", "Unallocated / Common", unalloc, true);
    }

    const variancePaise = totalAssetsPaise - totalLiabEqPaise;
    return {
      asOfDate,
      rows,
      consolidatedAssets: paiseToMoney(totalAssetsPaise),
      consolidatedLiabilitiesAndEquity: paiseToMoney(totalLiabEqPaise),
      variancePaise,
      reconciled: variancePaise === 0,
    };
  });
}

export interface IndAs108SegmentRow {
  segmentId: string;
  segmentCode: string;
  segmentName: string;
  externalRevenuePaise: number;
  externalRevenue: Money;
  interSegmentRevenuePaise: number;
  interSegmentRevenue: Money;
  totalRevenuePaise: number;
  totalRevenue: Money;
  segmentEbitPaise: number;
  segmentEbit: Money;
  segmentAssetsPaise: number;
  segmentAssets: Money;
  segmentLiabilitiesPaise: number;
  segmentLiabilities: Money;
}

export interface IndAs108SegmentReport {
  fromDate: IsoDate;
  toDate: IsoDate;
  segments: IndAs108SegmentRow[];
  eliminationsInterSegmentPaise: number;
  eliminationsInterSegment: Money;
  consolidatedRevenue: Money;
  consolidatedEbit: Money;
}

/**
 * Module 4.1 & 4.2: Ind AS 108 Operating Segments & Inter-PC Transfer Eliminations.
 */
export async function getIndAs108SegmentReport(
  scope: ReportScope,
  opts?: { fromDate?: IsoDate; toDate?: IsoDate },
  customClient?: Sql,
): Promise<IndAs108SegmentReport> {
  const client = customClient ?? pgClient;
  const fromDate = opts?.fromDate ?? scope.period.from;
  const toDate = opts?.toDate ?? scope.period.to;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const interPcExpr = caps.voucherLineTransferCols
      ? sql`COALESCE(vl.is_inter_pc_transfer, false)`
      : sql`false`;
    const rows = await tx.execute<{
      segment_id: string | null;
      segment_code: string | null;
      segment_name: string | null;
      nature: string;
      is_inter_pc_transfer: boolean;
      net_cr_paise: string;
      net_dr_paise: string;
    }>(sql`
      SELECT
        rs.id::text AS segment_id,
        rs.code AS segment_code,
        rs.name AS segment_name,
        g.nature,
        ${interPcExpr} AS is_inter_pc_transfer,
        COALESCE(SUM(CASE WHEN v.date >= ${fromDate}::date AND v.date <= ${toDate}::date THEN ROUND((vl.credit - vl.debit) * 100) ELSE 0 END), 0)::bigint::text AS net_cr_paise,
        COALESCE(SUM(CASE WHEN v.date <= ${toDate}::date THEN ROUND((vl.debit - vl.credit) * 100) ELSE 0 END), 0)::bigint::text AS net_dr_paise
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id
      LEFT JOIN reporting_segment rs ON rs.id = pc.segment_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND v.status IN ('posted', 'reversed', 'amended')
        AND (v.is_cancelled = false OR v.status = 'reversed')
      GROUP BY rs.id, rs.code, rs.name, g.nature, ${interPcExpr}
    `);

    const bySeg = new Map<string, IndAs108SegmentRow>();
    const ensure = (
      id: string | null,
      code: string | null,
      name: string | null,
    ): IndAs108SegmentRow => {
      const k = id ?? "__unassigned__";
      let s = bySeg.get(k);
      if (!s) {
        s = {
          segmentId: k,
          segmentCode: code ?? "UNSEG",
          segmentName: name ?? "Unsegmented / Corporate",
          externalRevenuePaise: 0,
          externalRevenue: "0.00",
          interSegmentRevenuePaise: 0,
          interSegmentRevenue: "0.00",
          totalRevenuePaise: 0,
          totalRevenue: "0.00",
          segmentEbitPaise: 0,
          segmentEbit: "0.00",
          segmentAssetsPaise: 0,
          segmentAssets: "0.00",
          segmentLiabilitiesPaise: 0,
          segmentLiabilities: "0.00",
        };
        bySeg.set(k, s);
      }
      return s;
    };

    let totalEliminations = 0;
    let totalConsolidatedRev = 0;
    let totalConsolidatedEbit = 0;

    for (const r of rows) {
      const s = ensure(r.segment_id, r.segment_code, r.segment_name);
      const netCr = toInt(r.net_cr_paise);
      const netDr = toInt(r.net_dr_paise);
      if (r.nature === "income") {
        if (r.is_inter_pc_transfer) {
          s.interSegmentRevenuePaise += netCr;
          totalEliminations += netCr;
        } else {
          s.externalRevenuePaise += netCr;
          totalConsolidatedRev += netCr;
        }
        s.segmentEbitPaise += netCr;
        totalConsolidatedEbit += netCr;
      } else if (r.nature === "expense") {
        const exp = -netCr;
        s.segmentEbitPaise -= exp;
        totalConsolidatedEbit -= exp;
      } else if (r.nature === "asset" || r.nature === "assets") {
        s.segmentAssetsPaise += netDr;
      } else if (r.nature === "liability" || r.nature === "liabilities") {
        s.segmentLiabilitiesPaise += -netDr;
      }
    }

    const segments = Array.from(bySeg.values()).map((s) => {
      const totalRev = s.externalRevenuePaise + s.interSegmentRevenuePaise;
      return {
        ...s,
        externalRevenue: paiseToMoney(s.externalRevenuePaise),
        interSegmentRevenue: paiseToMoney(s.interSegmentRevenuePaise),
        totalRevenuePaise: totalRev,
        totalRevenue: paiseToMoney(totalRev),
        segmentEbit: paiseToMoney(s.segmentEbitPaise),
        segmentAssets: paiseToMoney(s.segmentAssetsPaise),
        segmentLiabilities: paiseToMoney(s.segmentLiabilitiesPaise),
      };
    });

    return {
      fromDate,
      toDate,
      segments,
      eliminationsInterSegmentPaise: -totalEliminations,
      eliminationsInterSegment: paiseToMoney(-totalEliminations),
      consolidatedRevenue: paiseToMoney(totalConsolidatedRev),
      consolidatedEbit: paiseToMoney(totalConsolidatedEbit),
    };
  });
}

/**
 * Module 4.2: Inter-Profit-Centre Transfer Pricing Posting.
 * Posts balanced internal transfer revenue (to From PC) & internal transfer cost (to To PC)
 * tagged with `is_inter_pc_transfer = true` so standalone PC P&Ls reflect internal margin
 * while Consolidated Eliminations net them to ₹0.00.
 */
export async function postInterPcTransfer(
  scope: ReportScope,
  input: {
    date: IsoDate;
    fromProfitCentreId: string;
    toProfitCentreId: string;
    internalRevenueAccountId: string;
    internalCostAccountId: string;
    baseCost: Money;
    pricingMode:
      "actual_cost" | "standard_cost" | "cost_plus_pct" | "market_price";
    markupPercent?: string;
    marketOrStandardAmount?: Money;
    narration?: string;
  },
  customClient?: Sql,
): Promise<{ voucherId: string; transferAmount: Money }> {
  const client = customClient ?? pgClient;
  let transferDec = D(input.baseCost);
  if (
    input.pricingMode === "cost_plus_pct" &&
    input.markupPercent &&
    D(input.markupPercent).gt(0)
  ) {
    transferDec = transferDec.times(D(1).plus(D(input.markupPercent).div(100)));
  } else if (
    (input.pricingMode === "standard_cost" ||
      input.pricingMode === "market_price") &&
    input.marketOrStandardAmount
  ) {
    transferDec = D(input.marketOrStandardAmount);
  }
  const transferAmount = formatFixed(transferDec, 2) as Money;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");
    const voucher = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: input.date,
      narration:
        input.narration ??
        `Inter-PC Transfer (${input.pricingMode}) — ₹${transferAmount}`,
      isInvoice: false,
      voucherSubtype: "inter_pc_transfer",
      lines: [
        {
          accountId: input.internalCostAccountId,
          debit: transferAmount,
          credit: "0.00",
          profitCentreId: input.toProfitCentreId,
          profitCentreSource: "rule",
          isInterPcTransfer: true,
          transferPricingMode: input.pricingMode,
        },
        {
          accountId: input.internalRevenueAccountId,
          debit: "0.00",
          credit: transferAmount,
          profitCentreId: input.fromProfitCentreId,
          profitCentreSource: "rule",
          isInterPcTransfer: true,
          transferPricingMode: input.pricingMode,
        },
      ],
    });

    return { voucherId: voucher.id, transferAmount };
  });
}
