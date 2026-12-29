import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  formatQty,
} from "@coridawn/contracts/money";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import { listAccountMasters } from "../accounts";
import { createReportQueries } from "../report-queries";
import {
  buildCoaTreeWithRollups,
  type CoaGroupNode,
  type CoaLedgerNode,
  type CoaTreeRollupResult,
} from "./coa-tree";
import {
  activePostedVoucherSql,
  glIncludedVoucherSql,
} from "./active-voucher-filter";

ensureMoneyDecimalConfig();

const pgClient = createSql();
const ZERO = new Decimal(0);

export type ExtendedRegisterKind =
  | "sales"
  | "purchase"
  | "journal"
  | "debit_note"
  | "credit_note"
  | "cash_bank";

export interface BreadcrumbItem {
  id: string;
  label: string;
  href?: string;
}

export interface MonthlyBucketRow {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Apr 2026"
  from: IsoDate;
  to: IsoDate;
  voucherCount: number;
  debitTotal: Money;
  creditTotal: Money;
  netAmount: Money;
  closingBalance: Money;
  closingSide: "Dr" | "Cr";
}

export interface TradingPnlSection {
  title: string;
  groups: CoaGroupNode[];
  total: Money;
}

export interface TradingAndPnlReport {
  from: IsoDate;
  to: IsoDate;
  openingStock: Money;
  closingStock: Money;
  purchases: TradingPnlSection;
  directExpenses: TradingPnlSection;
  sales: TradingPnlSection;
  directIncomes: TradingPnlSection;
  grossProfit: Money; // positive = Profit, negative = Loss
  indirectIncomes: TradingPnlSection;
  indirectExpenses: TradingPnlSection;
  netProfit: Money; // positive = Profit, negative = Loss
}

export interface HierarchicalBalanceSheetReport {
  from: IsoDate;
  to: IsoDate;
  liabilitiesGroups: CoaGroupNode[];
  equityGroups: CoaGroupNode[];
  assetGroups: CoaGroupNode[];
  closingStockValue: Money;
  netProfitTransferred: Money;
  totalLiabilitiesAndEquity: Money;
  totalAssets: Money;
  difference: Money;
  isBalanced: boolean;
}

export interface GroupSummaryReport {
  group: CoaGroupNode;
  breadcrumbs: BreadcrumbItem[];
  childGroups: CoaGroupNode[];
  ledgers: CoaLedgerNode[];
  totalOpeningDr: Money;
  totalOpeningCr: Money;
  totalPeriodDr: Money;
  totalPeriodCr: Money;
  totalClosingDr: Money;
  totalClosingCr: Money;
}

export interface RegisterVoucherRow {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: IsoDate;
  partyName: string | null;
  reference: string | null;
  narration: string | null;
  debitAmount: Money;
  creditAmount: Money;
  amount: Money;
  runningBalance: Money;
  runningSide: "Dr" | "Cr";
}

export interface StockGroupSummaryNode {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  openingQty: string;
  openingValue: Money;
  inwardQty: string;
  inwardValue: Money;
  outwardQty: string;
  outwardValue: Money;
  closingQty: string;
  closingValue: Money;
  children: StockGroupSummaryNode[];
  items: Array<{
    stockItemId: string;
    name: string;
    unitSymbol: string | null;
    openingQty: string;
    openingValue: Money;
    inwardQty: string;
    inwardValue: Money;
    outwardQty: string;
    outwardValue: Money;
    closingQty: string;
    closingValue: Money;
    rate: Money;
  }>;
}

export interface RatioAnalysisRow {
  id: string;
  label: string;
  formula: string;
  value: string;
  unit: "ratio" | "percent" | "amount";
  interpretation: string;
}

export interface ExceptionReportsResult {
  negativeLedgers: Array<{
    accountId: string;
    name: string;
    groupName: string;
    balance: Money;
    side: "Dr" | "Cr";
    expectedSide: "Dr" | "Cr";
  }>;
  negativeStock: Array<{
    stockItemId: string;
    name: string;
    unitSymbol: string | null;
    quantity: string;
    value: Money;
  }>;
  draftVouchers: Array<{
    voucherId: string;
    voucherNumber: string;
    voucherType: string;
    date: IsoDate;
    totalAmount: Money;
    status: string;
    isOptional: boolean;
  }>;
}

export interface CashFlowReport {
  from: IsoDate;
  to: IsoDate;
  operatingNet: Money;
  investingNet: Money;
  financingNet: Money;
  netChangeInCash: Money;
  months: Array<{
    monthKey: string;
    label: string;
    inflow: Money;
    outflow: Money;
    net: Money;
  }>;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Generates the 12 Indian Financial Year months (Apr YYYY .. Mar YYYY+1)
 * with exact ISO start/end dates.
 */
export function buildAprMarMonths(
  fyStartYear: number,
): Array<{ monthKey: string; label: string; from: IsoDate; to: IsoDate }> {
  const out: Array<{ monthKey: string; label: string; from: IsoDate; to: IsoDate }> = [];
  for (let i = 0; i < 12; i += 1) {
    const monthIndex = (3 + i) % 12; // 3 = April .. 2 = March
    const year = monthIndex >= 3 ? fyStartYear : fyStartYear + 1;
    const mm = String(monthIndex + 1).padStart(2, "0");
    const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    out.push({
      monthKey: `${year}-${mm}`,
      label: `${MONTH_SHORT[monthIndex]} ${year}`,
      from: `${year}-${mm}-01` as IsoDate,
      to: `${year}-${mm}-${String(lastDay).padStart(2, "0")}` as IsoDate,
    });
  }
  return out;
}

export function inferFyStartYear(isoDate: string): number {
  const parts = isoDate.split("-");
  const y = Number.parseInt(parts[0] ?? "2026", 10);
  const m = Number.parseInt(parts[1] ?? "4", 10);
  return m >= 4 ? y : y - 1;
}

/**
 * Builds an ancestor breadcrumb chain for any account_group node (root -> ... -> group).
 */
export function buildGroupBreadcrumb(
  groupById: Record<string, CoaGroupNode>,
  groupId: string,
): BreadcrumbItem[] {
  const chain: BreadcrumbItem[] = [];
  const seen = new Set<string>();
  let curr: CoaGroupNode | undefined = groupById[groupId];
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    chain.push({ id: curr.id, label: curr.name });
    curr = curr.parentId ? groupById[curr.parentId] : undefined;
  }
  return chain.reverse();
}

function collectSubtreeGroupIds(
  root: CoaGroupNode,
  out: Set<string>,
): Set<string> {
  out.add(root.id);
  for (const child of root.children) {
    collectSubtreeGroupIds(child, out);
  }
  return out;
}

function sumNormalSigned(groups: readonly CoaGroupNode[]): Decimal {
  return groups.reduce(
    (acc, g) => acc.plus(D(g.normalSignedAmount)),
    ZERO,
  );
}

function matchGroupKey(node: CoaGroupNode, keys: readonly string[]): boolean {
  const code = (node.group.reservedKey ?? node.code ?? "").toLowerCase();
  const name = node.name.toLowerCase();
  return keys.some((k) => {
    if (code === k) return true;
    const phrase = k.replaceAll("_", " ");
    if (phrase.startsWith("direct ") && name.includes("indirect")) return false;
    return name.includes(phrase);
  });
}

/**
 * Pure TallyPrime Trading & Profit & Loss Account builder from a rolled-up CoA tree.
 * Gross Profit = (Sales + Direct Incomes + Closing Stock) - (Opening Stock + Purchases + Direct Expenses)
 * Net Profit   = Gross Profit + Indirect Incomes - Indirect Expenses
 */
export function buildTradingAndProfitLossFromTree(
  coaTree: CoaTreeRollupResult,
  from: IsoDate,
  to: IsoDate,
  openingStockValue: Money = "0.00",
  closingStockValue: Money = "0.00",
): TradingAndPnlReport {
  const incomeRoots = coaTree.roots.filter((r) => r.rootBucket === "income");
  const expenseRoots = coaTree.roots.filter((r) => r.rootBucket === "expenses");

  const salesGroups = incomeRoots.filter((g) =>
    matchGroupKey(g, ["sales_accounts", "sales"]),
  );
  const directIncomeGroups = incomeRoots.filter(
    (g) =>
      !salesGroups.includes(g) &&
      matchGroupKey(g, ["direct_incomes", "direct income"]),
  );
  const indirectIncomeGroups = incomeRoots.filter(
    (g) => !salesGroups.includes(g) && !directIncomeGroups.includes(g),
  );

  const purchaseGroups = expenseRoots.filter((g) =>
    matchGroupKey(g, ["purchase_accounts", "purchase"]),
  );
  const directExpenseGroups = expenseRoots.filter(
    (g) =>
      !purchaseGroups.includes(g) &&
      matchGroupKey(g, ["direct_expenses", "direct expense", "cost_of_goods"]),
  );
  const indirectExpenseGroups = expenseRoots.filter(
    (g) => !purchaseGroups.includes(g) && !directExpenseGroups.includes(g),
  );

  const salesTotal = sumNormalSigned(salesGroups);
  const directIncomeTotal = sumNormalSigned(directIncomeGroups);
  const indirectIncomeTotal = sumNormalSigned(indirectIncomeGroups);
  const purchaseTotal = sumNormalSigned(purchaseGroups);
  const directExpenseTotal = sumNormalSigned(directExpenseGroups);
  const indirectExpenseTotal = sumNormalSigned(indirectExpenseGroups);

  const openingStockDec = D(openingStockValue);
  const closingStockDec = D(closingStockValue);

  const grossProfit = salesTotal
    .plus(directIncomeTotal)
    .plus(closingStockDec)
    .minus(openingStockDec)
    .minus(purchaseTotal)
    .minus(directExpenseTotal);

  const netProfit = grossProfit
    .plus(indirectIncomeTotal)
    .minus(indirectExpenseTotal);

  return {
    from,
    to,
    openingStock: formatMoney(openingStockDec),
    closingStock: formatMoney(closingStockDec),
    purchases: {
      title: "Purchase Accounts",
      groups: purchaseGroups,
      total: formatMoney(purchaseTotal),
    },
    directExpenses: {
      title: "Direct Expenses",
      groups: directExpenseGroups,
      total: formatMoney(directExpenseTotal),
    },
    sales: {
      title: "Sales Accounts",
      groups: salesGroups,
      total: formatMoney(salesTotal),
    },
    directIncomes: {
      title: "Direct Incomes",
      groups: directIncomeGroups,
      total: formatMoney(directIncomeTotal),
    },
    grossProfit: formatMoney(grossProfit),
    indirectIncomes: {
      title: "Indirect Incomes",
      groups: indirectIncomeGroups,
      total: formatMoney(indirectIncomeTotal),
    },
    indirectExpenses: {
      title: "Indirect Expenses",
      groups: indirectExpenseGroups,
      total: formatMoney(indirectExpenseTotal),
    },
    netProfit: formatMoney(netProfit),
  };
}

/**
 * Pure TallyPrime hierarchical Balance Sheet builder with Net Profit transferred from P&L.
 */
export function buildHierarchicalBalanceSheetFromTree(
  coaTree: CoaTreeRollupResult,
  from: IsoDate,
  to: IsoDate,
  closingStockValue: Money = "0.00",
  netProfitTransferred: Money = "0.00",
): HierarchicalBalanceSheetReport {
  const liabilitiesGroups = coaTree.roots.filter(
    (r) => r.rootBucket === "liabilities",
  );
  const equityGroups = coaTree.roots.filter((r) => r.rootBucket === "equity");
  const assetGroups = coaTree.roots.filter((r) => r.rootBucket === "assets");

  const totalLiabilities = sumNormalSigned(liabilitiesGroups);
  const totalEquity = sumNormalSigned(equityGroups);
  const netProfitDec = D(netProfitTransferred);
  const totalAssetsRaw = sumNormalSigned(assetGroups);
  const closingStockDec = D(closingStockValue);

  const totalLiabilitiesAndEquity = totalLiabilities
    .plus(totalEquity)
    .plus(netProfitDec);
  const totalAssets = totalAssetsRaw.plus(closingStockDec);
  const difference = totalAssets.minus(totalLiabilitiesAndEquity);

  return {
    from,
    to,
    liabilitiesGroups,
    equityGroups,
    assetGroups,
    closingStockValue: formatMoney(closingStockDec),
    netProfitTransferred: formatMoney(netProfitDec),
    totalLiabilitiesAndEquity: formatMoney(totalLiabilitiesAndEquity),
    totalAssets: formatMoney(totalAssets),
    difference: formatMoney(difference),
    isBalanced: difference.abs().lt("0.01"),
  };
}

export function buildRatioAnalysisFromFigures(input: {
  currentAssets: Decimal;
  currentLiabilities: Decimal;
  inventory: Decimal;
  totalDebt: Decimal;
  equity: Decimal;
  revenue: Decimal;
  grossProfit: Decimal;
  netProfit: Decimal;
}): RatioAnalysisRow[] {
  const workingCapital = input.currentAssets.minus(input.currentLiabilities);
  const ratio = (num: Decimal, den: Decimal) =>
    den.isZero() ? "—" : `${num.div(den).toFixed(2)} : 1`;
  const pct = (num: Decimal, den: Decimal) =>
    den.isZero() ? "—" : `${num.div(den).times(100).toFixed(2)}%`;

  return [
    {
      id: "working-capital",
      label: "Working Capital",
      formula: "Current Assets − Current Liabilities",
      value: formatMoney(workingCapital),
      unit: "amount",
      interpretation: workingCapital.gte(0) ? "Positive liquidity cushion" : "Negative liquidity gap",
    },
    {
      id: "current-ratio",
      label: "Current Ratio",
      formula: "Current Assets ÷ Current Liabilities",
      value: ratio(input.currentAssets, input.currentLiabilities),
      unit: "ratio",
      interpretation: "Healthy benchmark: 1.5–2.0 : 1",
    },
    {
      id: "quick-ratio",
      label: "Quick Ratio",
      formula: "(Current Assets − Closing Stock) ÷ Current Liabilities",
      value: ratio(
        input.currentAssets.minus(input.inventory),
        input.currentLiabilities,
      ),
      unit: "ratio",
      interpretation: "Acid-test liquidity excluding inventory",
    },
    {
      id: "debt-equity",
      label: "Debt / Equity Ratio",
      formula: "Total Borrowings ÷ Capital & Reserves",
      value: ratio(input.totalDebt, input.equity),
      unit: "ratio",
      interpretation: "Lower values indicate conservative leverage",
    },
    {
      id: "gross-profit-pct",
      label: "Gross Profit %",
      formula: "Gross Profit ÷ Sales × 100",
      value: pct(input.grossProfit, input.revenue),
      unit: "percent",
      interpretation: "Core trading margin before indirect overheads",
    },
    {
      id: "net-profit-pct",
      label: "Net Profit %",
      formula: "Net Profit ÷ Sales × 100",
      value: pct(input.netProfit, input.revenue),
      unit: "percent",
      interpretation: "Bottom-line margin after all expenses",
    },
  ];
}

function registerTypeListSql(kind: ExtendedRegisterKind) {
  switch (kind) {
    case "sales":
      return sql`('sales')`;
    case "purchase":
      return sql`('purchase')`;
    case "journal":
      return sql`('journal')`;
    case "debit_note":
      return sql`('debit_note')`;
    case "credit_note":
      return sql`('credit_note')`;
    case "cash_bank":
      return sql`('receipt', 'payment', 'contra')`;
  }
}

export function createTallyReportQueries() {
  const baseReports = createReportQueries();

  async function loadCoaTree(scope: ReportScope): Promise<CoaTreeRollupResult> {
    const [groups, tb] = await Promise.all([
      listAccountMasters(scope),
      baseReports.getTrialBalance(scope),
    ]);
    return buildCoaTreeWithRollups(groups, {
      trialBalanceRows: tb.rows,
    });
  }

  return {
    async getHierarchicalTrialBalance(scope: ReportScope): Promise<CoaTreeRollupResult> {
      return loadCoaTree(scope);
    },

    async getTradingAndProfitLoss(scope: ReportScope): Promise<TradingAndPnlReport> {
      const tree = await loadCoaTree(scope);
      return buildTradingAndProfitLossFromTree(
        tree,
        scope.period.from,
        scope.period.to,
      );
    },

    async getHierarchicalBalanceSheet(
      scope: ReportScope,
    ): Promise<HierarchicalBalanceSheetReport> {
      const tree = await loadCoaTree(scope);
      const pnl = buildTradingAndProfitLossFromTree(
        tree,
        scope.period.from,
        scope.period.to,
      );
      return buildHierarchicalBalanceSheetFromTree(
        tree,
        scope.period.from,
        scope.period.to,
        "0.00",
        pnl.netProfit,
      );
    },

    async getGroupSummary(
      scope: ReportScope,
      groupId: string,
    ): Promise<GroupSummaryReport | null> {
      const tree = await loadCoaTree(scope);
      const group = tree.groupById[groupId];
      if (!group) return null;
      return {
        group,
        breadcrumbs: buildGroupBreadcrumb(tree.groupById, groupId),
        childGroups: group.children,
        ledgers: group.ledgers,
        totalOpeningDr: group.openingDr,
        totalOpeningCr: group.openingCr,
        totalPeriodDr: group.periodDr,
        totalPeriodCr: group.periodCr,
        totalClosingDr: group.closingDr,
        totalClosingCr: group.closingCr,
      };
    },

    async getGroupVouchers(
      scope: ReportScope,
      groupId: string,
    ): Promise<{ breadcrumbs: BreadcrumbItem[]; rows: RegisterVoucherRow[] }> {
      const tree = await loadCoaTree(scope);
      const group = tree.groupById[groupId];
      if (!group) return { breadcrumbs: [], rows: [] };
      const subtreeIds = Array.from(collectSubtreeGroupIds(group, new Set()));
      const breadcrumbs = buildGroupBreadcrumb(tree.groupById, groupId);

      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          return tx.execute<{
            voucher_id: string;
            voucher_number: string;
            voucher_type: string;
            voucher_date: string;
            reference: string | null;
            narration: string | null;
            dr: string;
            cr: string;
          }>(sql`
            SELECT
              v.id::text AS voucher_id,
              v.voucher_number,
              v.voucher_type,
              v.voucher_date::text AS voucher_date,
              v.reference,
              v.narration,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'debit' THEN vl.amount ELSE 0 END), 0)::text AS dr,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'credit' THEN vl.amount ELSE 0 END), 0)::text AS cr
            FROM public.voucher v
            JOIN public.voucher_line vl ON vl.voucher_id = v.id
            JOIN public.account a ON a.id = vl.account_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND ${glIncludedVoucherSql("v")}
              AND v.voucher_date >= ${scope.period.from}::date
              AND v.voucher_date <= ${scope.period.to}::date
              AND a.account_group_id = ANY(${subtreeIds}::uuid[])
            GROUP BY v.id, v.voucher_number, v.voucher_type, v.voucher_date, v.reference, v.narration
            ORDER BY v.voucher_date ASC, v.voucher_number ASC
            LIMIT 500
          `);
        },
      );

      let running = ZERO;
      return {
        breadcrumbs,
        rows: rows.map((r) => {
          const dr = D(r.dr);
          const cr = D(r.cr);
          running = running.plus(dr).minus(cr);
          return {
            voucherId: r.voucher_id,
            voucherNumber: r.voucher_number,
            voucherType: r.voucher_type,
            date: r.voucher_date as IsoDate,
            partyName: null,
            reference: r.reference,
            narration: r.narration,
            debitAmount: formatMoney(dr),
            creditAmount: formatMoney(cr),
            amount: formatMoney(dr.gte(cr) ? dr : cr),
            runningBalance: formatMoney(running.abs()),
            runningSide: running.lt(0) ? "Cr" : "Dr",
          };
        }),
      };
    },

    async getLedgerMonthlySummary(
      scope: ReportScope,
      accountId: string,
      fyStartYear?: number,
    ): Promise<MonthlyBucketRow[]> {
      const fy = fyStartYear ?? inferFyStartYear(scope.period.from);
      const months = buildAprMarMonths(fy);
      const fyFrom = months[0]!.from;
      const fyTo = months[11]!.to;

      const data = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [openRow] = await tx.execute<{ opening: string }>(sql`
            SELECT COALESCE(
              (SELECT CASE WHEN a.opening_balance_type = 'Cr' THEN -COALESCE(a.opening_balance, 0) ELSE COALESCE(a.opening_balance, 0) END
               FROM public.account a WHERE a.id = ${accountId}::uuid AND a.company_id = ${scope.companyId}::uuid), 0
            ) + COALESCE(
              (SELECT SUM(CASE WHEN vl.entry_type = 'debit' THEN vl.amount ELSE -vl.amount END)
               FROM public.voucher_line vl
               JOIN public.voucher v ON v.id = vl.voucher_id
               WHERE v.company_id = ${scope.companyId}::uuid
                 AND ${glIncludedVoucherSql("v")}
                 AND vl.account_id = ${accountId}::uuid
                 AND v.voucher_date < ${fyFrom}::date), 0
            ) AS opening
          `);
          const monthlyRows = await tx.execute<{
            month_key: string;
            cnt: string;
            dr: string;
            cr: string;
          }>(sql`
            SELECT
              to_char(v.voucher_date, 'YYYY-MM') AS month_key,
              COUNT(DISTINCT v.id)::text AS cnt,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'debit' THEN vl.amount ELSE 0 END), 0)::text AS dr,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'credit' THEN vl.amount ELSE 0 END), 0)::text AS cr
            FROM public.voucher_line vl
            JOIN public.voucher v ON v.id = vl.voucher_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND ${glIncludedVoucherSql("v")}
              AND vl.account_id = ${accountId}::uuid
              AND v.voucher_date >= ${fyFrom}::date
              AND v.voucher_date <= ${fyTo}::date
            GROUP BY 1
          `);
          return {
            opening: D(openRow?.opening ?? "0"),
            byMonth: new Map(monthlyRows.map((r) => [r.month_key, r])),
          };
        },
      );

      let running = data.opening;
      return months.map((m) => {
        const hit = data.byMonth.get(m.monthKey);
        const dr = D(hit?.dr ?? "0");
        const cr = D(hit?.cr ?? "0");
        running = running.plus(dr).minus(cr);
        return {
          monthKey: m.monthKey,
          label: m.label,
          from: m.from,
          to: m.to,
          voucherCount: Number.parseInt(hit?.cnt ?? "0", 10),
          debitTotal: formatMoney(dr),
          creditTotal: formatMoney(cr),
          netAmount: formatMoney(dr.minus(cr).abs()),
          closingBalance: formatMoney(running.abs()),
          closingSide: running.lt(0) ? "Cr" : "Dr",
        };
      });
    },

    async getRegisterMonthlySummary(
      scope: ReportScope,
      kind: ExtendedRegisterKind,
      fyStartYear?: number,
    ): Promise<MonthlyBucketRow[]> {
      const fy = fyStartYear ?? inferFyStartYear(scope.period.from);
      const months = buildAprMarMonths(fy);
      const fyFrom = months[0]!.from;
      const fyTo = months[11]!.to;
      const typeList = registerTypeListSql(kind);

      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          return tx.execute<{
            month_key: string;
            cnt: string;
            total: string;
          }>(sql`
            SELECT
              to_char(v.voucher_date, 'YYYY-MM') AS month_key,
              COUNT(*)::text AS cnt,
              COALESCE(SUM(v.total_amount), 0)::text AS total
            FROM public.voucher v
            WHERE v.company_id = ${scope.companyId}::uuid
              AND ${activePostedVoucherSql("v")}
              AND v.voucher_type IN ${typeList}
              AND v.voucher_date >= ${fyFrom}::date
              AND v.voucher_date <= ${fyTo}::date
            GROUP BY 1
          `);
        },
      );

      const byMonth = new Map(rows.map((r) => [r.month_key, r]));
      let running = ZERO;
      return months.map((m) => {
        const hit = byMonth.get(m.monthKey);
        const total = D(hit?.total ?? "0");
        running = running.plus(total);
        const isCreditRegister = kind === "sales" || kind === "credit_note";
        return {
          monthKey: m.monthKey,
          label: m.label,
          from: m.from,
          to: m.to,
          voucherCount: Number.parseInt(hit?.cnt ?? "0", 10),
          debitTotal: isCreditRegister ? "0.00" : formatMoney(total),
          creditTotal: isCreditRegister ? formatMoney(total) : "0.00",
          netAmount: formatMoney(total),
          closingBalance: formatMoney(running),
          closingSide: isCreditRegister ? "Cr" : "Dr",
        };
      });
    },

    async listRegisterVouchers(
      scope: ReportScope,
      kind: ExtendedRegisterKind,
      from?: IsoDate,
      to?: IsoDate,
    ): Promise<RegisterVoucherRow[]> {
      const typeList = registerTypeListSql(kind);
      const effFrom = from ?? scope.period.from;
      const effTo = to ?? scope.period.to;
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          return tx.execute<{
            voucher_id: string;
            voucher_number: string;
            voucher_type: string;
            voucher_date: string;
            reference: string | null;
            narration: string | null;
            total_amount: string;
          }>(sql`
            SELECT
              v.id::text AS voucher_id,
              v.voucher_number,
              v.voucher_type,
              v.voucher_date::text AS voucher_date,
              v.reference,
              v.narration,
              COALESCE(v.total_amount, 0)::text AS total_amount
            FROM public.voucher v
            WHERE v.company_id = ${scope.companyId}::uuid
              AND ${activePostedVoucherSql("v")}
              AND v.voucher_type IN ${typeList}
              AND v.voucher_date >= ${effFrom}::date
              AND v.voucher_date <= ${effTo}::date
            ORDER BY v.voucher_date ASC, v.voucher_number ASC
            LIMIT 500
          `);
        },
      );

      let running = ZERO;
      const isCreditRegister = kind === "sales" || kind === "credit_note";
      return rows.map((r) => {
        const amt = D(r.total_amount);
        running = running.plus(amt);
        return {
          voucherId: r.voucher_id,
          voucherNumber: r.voucher_number,
          voucherType: r.voucher_type,
          date: r.voucher_date as IsoDate,
          partyName: null,
          reference: r.reference,
          narration: r.narration,
          debitAmount: isCreditRegister ? "0.00" : formatMoney(amt),
          creditAmount: isCreditRegister ? formatMoney(amt) : "0.00",
          amount: formatMoney(amt),
          runningBalance: formatMoney(running),
          runningSide: isCreditRegister ? "Cr" : "Dr",
        };
      });
    },

    async getHierarchicalStockSummary(
      scope: ReportScope,
    ): Promise<StockGroupSummaryNode[]> {
      const data = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const groups = await tx.execute<{
            id: string;
            name: string;
            parent_id: string | null;
          }>(sql`
            SELECT id::text, name, parent_id::text
            FROM public.stock_group
            WHERE company_id = ${scope.companyId}::uuid
            ORDER BY name ASC
          `);
          const items = await tx.execute<{
            id: string;
            name: string;
            stock_group_id: string | null;
            unit_symbol: string | null;
            opening_qty: string;
            opening_val: string;
            in_qty: string;
            in_val: string;
            out_qty: string;
            out_val: string;
          }>(sql`
            SELECT
              si.id::text,
              si.name,
              si.stock_group_id::text,
              u.symbol AS unit_symbol,
              COALESCE(SUM(CASE WHEN sl.occurred_on < ${scope.period.from}::date THEN (CASE WHEN sl.direction = 'in' THEN sl.quantity ELSE -sl.quantity END) ELSE 0 END), 0)::text AS opening_qty,
              COALESCE(SUM(CASE WHEN sl.occurred_on < ${scope.period.from}::date THEN (CASE WHEN sl.direction = 'in' THEN sl.value ELSE -sl.value END) ELSE 0 END), 0)::text AS opening_val,
              COALESCE(SUM(CASE WHEN sl.occurred_on >= ${scope.period.from}::date AND sl.occurred_on <= ${scope.period.to}::date AND sl.direction = 'in' THEN sl.quantity ELSE 0 END), 0)::text AS in_qty,
              COALESCE(SUM(CASE WHEN sl.occurred_on >= ${scope.period.from}::date AND sl.occurred_on <= ${scope.period.to}::date AND sl.direction = 'in' THEN sl.value ELSE 0 END), 0)::text AS in_val,
              COALESCE(SUM(CASE WHEN sl.occurred_on >= ${scope.period.from}::date AND sl.occurred_on <= ${scope.period.to}::date AND sl.direction = 'out' THEN sl.quantity ELSE 0 END), 0)::text AS out_qty,
              COALESCE(SUM(CASE WHEN sl.occurred_on >= ${scope.period.from}::date AND sl.occurred_on <= ${scope.period.to}::date AND sl.direction = 'out' THEN sl.value ELSE 0 END), 0)::text AS out_val
            FROM public.stock_item si
            LEFT JOIN public.unit u ON u.id = si.base_unit_id
            LEFT JOIN public.stock_ledger sl ON sl.stock_item_id = si.id AND sl.company_id = si.company_id
            WHERE si.company_id = ${scope.companyId}::uuid
              AND si.item_type = 'stock'
            GROUP BY si.id, si.name, si.stock_group_id, u.symbol
            ORDER BY si.name ASC
          `);
          return { groups, items };
        },
      );

      type SgRow = (typeof data.groups)[number];
      type SiRow = (typeof data.items)[number];
      const childrenByParent = new Map<string, SgRow[]>();
      const groupSet = new Set(data.groups.map((g) => g.id));
      const rootGroups: SgRow[] = [];
      for (const g of data.groups) {
        if (g.parent_id && groupSet.has(g.parent_id)) {
          const arr = childrenByParent.get(g.parent_id) ?? [];
          arr.push(g);
          childrenByParent.set(g.parent_id, arr);
        } else {
          rootGroups.push(g);
        }
      }

      const itemsByGroup = new Map<string, SiRow[]>();
      for (const it of data.items) {
        const key = it.stock_group_id && groupSet.has(it.stock_group_id) ? it.stock_group_id : "__primary__";
        const arr = itemsByGroup.get(key) ?? [];
        arr.push(it);
        itemsByGroup.set(key, arr);
      }

      const mapItem = (it: (typeof data.items)[number]) => {
        const oq = D(it.opening_qty);
        const ov = D(it.opening_val);
        const iq = D(it.in_qty);
        const iv = D(it.in_val);
        const outQ = D(it.out_qty);
        const outV = D(it.out_val);
        const cq = oq.plus(iq).minus(outQ);
        const cv = ov.plus(iv).minus(outV);
        return {
          stockItemId: it.id,
          name: it.name,
          unitSymbol: it.unit_symbol,
          openingQty: formatQty(oq),
          openingValue: formatMoney(ov),
          inwardQty: formatQty(iq),
          inwardValue: formatMoney(iv),
          outwardQty: formatQty(outQ),
          outwardValue: formatMoney(outV),
          closingQty: formatQty(cq),
          closingValue: formatMoney(cv),
          rate: cq.isZero() ? "0.00" : formatMoney(cv.div(cq)),
        };
      };

      const buildNode = (g: { id: string; name: string; parent_id: string | null }, depth: number): StockGroupSummaryNode => {
        const childNodes = (childrenByParent.get(g.id) ?? []).map((c) => buildNode(c, depth + 1));
        const itemNodes = (itemsByGroup.get(g.id) ?? []).map(mapItem);
        const sumField = (fn: (n: { openingQty: string; openingValue: string; inwardQty: string; inwardValue: string; outwardQty: string; outwardValue: string; closingQty: string; closingValue: string }) => string) =>
          childNodes.reduce((a, c) => a.plus(D(fn(c))), ZERO).plus(itemNodes.reduce((a, it) => a.plus(D(fn(it))), ZERO));

        return {
          id: g.id,
          name: g.name,
          parentId: g.parent_id,
          depth,
          openingQty: formatQty(sumField((x) => x.openingQty)),
          openingValue: formatMoney(sumField((x) => x.openingValue)),
          inwardQty: formatQty(sumField((x) => x.inwardQty)),
          inwardValue: formatMoney(sumField((x) => x.inwardValue)),
          outwardQty: formatQty(sumField((x) => x.outwardQty)),
          outwardValue: formatMoney(sumField((x) => x.outwardValue)),
          closingQty: formatQty(sumField((x) => x.closingQty)),
          closingValue: formatMoney(sumField((x) => x.closingValue)),
          children: childNodes,
          items: itemNodes,
        };
      };

      const roots = rootGroups.map((g) => buildNode(g, 0));
      const ungrouped = itemsByGroup.get("__primary__") ?? [];
      if (ungrouped.length > 0) {
        const itemNodes = ungrouped.map(mapItem);
        const sumItem = (fn: (x: (typeof itemNodes)[number]) => string) =>
          itemNodes.reduce((a, it) => a.plus(D(fn(it))), ZERO);
        roots.push({
          id: "__primary__",
          name: "Primary / Ungrouped",
          parentId: null,
          depth: 0,
          openingQty: formatQty(sumItem((x) => x.openingQty)),
          openingValue: formatMoney(sumItem((x) => x.openingValue)),
          inwardQty: formatQty(sumItem((x) => x.inwardQty)),
          inwardValue: formatMoney(sumItem((x) => x.inwardValue)),
          outwardQty: formatQty(sumItem((x) => x.outwardQty)),
          outwardValue: formatMoney(sumItem((x) => x.outwardValue)),
          closingQty: formatQty(sumItem((x) => x.closingQty)),
          closingValue: formatMoney(sumItem((x) => x.closingValue)),
          children: [],
          items: itemNodes,
        });
      }
      return roots;
    },

    async getRatioAnalysis(scope: ReportScope): Promise<RatioAnalysisRow[]> {
      const tree = await loadCoaTree(scope);
      const pnl = buildTradingAndProfitLossFromTree(tree, scope.period.from, scope.period.to);
      const findSum = (keys: string[]) =>
        tree.roots
          .filter((r) => matchGroupKey(r, keys))
          .reduce((a, r) => a.plus(D(r.normalSignedAmount)), ZERO);

      return buildRatioAnalysisFromFigures({
        currentAssets: findSum(["current_assets", "current asset"]),
        currentLiabilities: findSum(["current_liabilities", "current liabilit"]),
        inventory: findSum(["stock_in_hand", "inventory", "closing stock"]),
        totalDebt: findSum(["loans", "borrowings"]),
        equity: tree.roots
          .filter((r) => r.rootBucket === "equity")
          .reduce((a, r) => a.plus(D(r.normalSignedAmount)), ZERO),
        revenue: D(pnl.sales.total),
        grossProfit: D(pnl.grossProfit),
        netProfit: D(pnl.netProfit),
      });
    },

    async getCashFlowStatement(
      scope: ReportScope,
      fyStartYear?: number,
    ): Promise<CashFlowReport> {
      const fy = fyStartYear ?? inferFyStartYear(scope.period.from);
      const months = buildAprMarMonths(fy);
      const fyFrom = months[0]!.from;
      const fyTo = months[11]!.to;

      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          return tx.execute<{
            month_key: string;
            inflow: string;
            outflow: string;
          }>(sql`
            SELECT
              to_char(v.voucher_date, 'YYYY-MM') AS month_key,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'debit' THEN vl.amount ELSE 0 END), 0)::text AS inflow,
              COALESCE(SUM(CASE WHEN vl.entry_type = 'credit' THEN vl.amount ELSE 0 END), 0)::text AS outflow
            FROM public.voucher_line vl
            JOIN public.voucher v ON v.id = vl.voucher_id
            JOIN public.account a ON a.id = vl.account_id
            JOIN public.account_group g ON g.id = a.account_group_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND ${glIncludedVoucherSql("v")}
              AND g.reserved_key IN ('cash_in_hand', 'bank_accounts', 'bank_od_accounts')
              AND v.voucher_date >= ${fyFrom}::date
              AND v.voucher_date <= ${fyTo}::date
            GROUP BY 1
          `);
        },
      );

      const byMonth = new Map(rows.map((r) => [r.month_key, r]));
      let totalNet = ZERO;
      const monthRows = months.map((m) => {
        const hit = byMonth.get(m.monthKey);
        const inflow = D(hit?.inflow ?? "0");
        const outflow = D(hit?.outflow ?? "0");
        const net = inflow.minus(outflow);
        totalNet = totalNet.plus(net);
        return {
          monthKey: m.monthKey,
          label: m.label,
          inflow: formatMoney(inflow),
          outflow: formatMoney(outflow),
          net: formatMoney(net),
        };
      });

      return {
        from: fyFrom,
        to: fyTo,
        operatingNet: formatMoney(totalNet),
        investingNet: "0.00",
        financingNet: "0.00",
        netChangeInCash: formatMoney(totalNet),
        months: monthRows,
      };
    },

    async getExceptionReports(scope: ReportScope): Promise<ExceptionReportsResult> {
      const tb = await baseReports.getTrialBalance(scope);
      const negativeLedgers = tb.rows
        .filter((r) => {
          const closingDr = D(r.closingDr);
          const closingCr = D(r.closingCr);
          const isAssetOrExp = r.nature === "asset" || r.nature === "expense";
          if (isAssetOrExp && closingCr.gt(0) && closingDr.isZero()) return true;
          if (!isAssetOrExp && closingDr.gt(0) && closingCr.isZero()) return true;
          return false;
        })
        .map((r) => {
          const isAssetOrExp = r.nature === "asset" || r.nature === "expense";
          const closingDr = D(r.closingDr);
          const closingCr = D(r.closingCr);
          return {
            accountId: r.accountId,
            name: r.accountName,
            groupName: r.groupName ?? "",
            balance: formatMoney(closingDr.gt(0) ? closingDr : closingCr),
            side: (closingDr.gt(0) ? "Dr" : "Cr") as "Dr" | "Cr",
            expectedSide: (isAssetOrExp ? "Dr" : "Cr") as "Dr" | "Cr",
          };
        });

      const extra = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const negStock = await tx.execute<{
            id: string;
            name: string;
            unit_symbol: string | null;
            qty: string;
            val: string;
          }>(sql`
            SELECT
              si.id::text,
              si.name,
              u.symbol AS unit_symbol,
              COALESCE(SUM(CASE WHEN sl.direction = 'in' THEN sl.quantity ELSE -sl.quantity END), 0)::text AS qty,
              COALESCE(SUM(CASE WHEN sl.direction = 'in' THEN sl.value ELSE -sl.value END), 0)::text AS val
            FROM public.stock_item si
            LEFT JOIN public.unit u ON u.id = si.base_unit_id
            LEFT JOIN public.stock_ledger sl ON sl.stock_item_id = si.id AND sl.company_id = si.company_id
            WHERE si.company_id = ${scope.companyId}::uuid
              AND si.item_type = 'stock'
            GROUP BY si.id, si.name, u.symbol
            HAVING COALESCE(SUM(CASE WHEN sl.direction = 'in' THEN sl.quantity ELSE -sl.quantity END), 0) < 0
            ORDER BY si.name ASC
          `);

          const drafts = await tx.execute<{
            id: string;
            voucher_number: string;
            voucher_type: string;
            voucher_date: string;
            total_amount: string;
            status: string;
            is_optional: boolean;
          }>(sql`
            SELECT
              v.id::text,
              v.voucher_number,
              v.voucher_type,
              v.voucher_date::text,
              COALESCE(v.total_amount, 0)::text AS total_amount,
              v.status,
              COALESCE(v.is_optional, false) AS is_optional
            FROM public.voucher v
            WHERE v.company_id = ${scope.companyId}::uuid
              AND (v.status = 'draft' OR COALESCE(v.is_optional, false) = true)
              AND COALESCE(v.is_cancelled, false) = false
            ORDER BY v.voucher_date DESC, v.voucher_number DESC
            LIMIT 200
          `);
          return { negStock, drafts };
        },
      );

      return {
        negativeLedgers,
        negativeStock: extra.negStock.map((s) => ({
          stockItemId: s.id,
          name: s.name,
          unitSymbol: s.unit_symbol,
          quantity: formatQty(D(s.qty)),
          value: formatMoney(D(s.val)),
        })),
        draftVouchers: extra.drafts.map((d) => ({
          voucherId: d.id,
          voucherNumber: d.voucher_number,
          voucherType: d.voucher_type,
          date: d.voucher_date as IsoDate,
          totalAmount: formatMoney(D(d.total_amount)),
          status: d.status,
          isOptional: Boolean(d.is_optional),
        })),
      };
    },
  };
}
