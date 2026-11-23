import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type {
  AgeingBucket,
  CashFlowPoint,
  ExpenseBreakdownRow,
  IsoDate,
  Kpi,
  Observation,
  OverdueInvoiceRow,
  Period,
  PeriodKey,
  RecentEntryRow,
  TopCustomerRow,
  TrendPoint,
} from "@indisoftpro/contracts";
import { systemClock } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createReportQueries, resolvePeriod } from "@indisoftpro/services";
import { reportScope, type Tenant } from "./tenant-context";

const dbSql = createSql();

const PERIOD_KEYS: readonly PeriodKey[] = [
  "this_month",
  "last_30_days",
  "this_quarter",
  "this_fy",
  "custom",
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type GstLiabilityPoint = {
  label: string;
  outputTax: string;
  inputItc: string;
  netPayable: string;
};

export type OutstandingSummary = {
  total: string;
  byBucket: Record<AgeingBucket, string>;
};

export type ProfitFlowSummary = {
  totalIncome: string;
  directCosts: string;
  indirectExpenses: string;
  netProfit: string;
  isProfit: boolean;
};

export type HealthRatios = {
  netProfitMarginPercent: string;
  collectionHealthPercent: string;
  itcCoveragePercent: string;
};

export type CatchUpMetrics = {
  draftVouchersCount: number;
  unreconciledBankCount: number;
  lowStockCount: number;
  overduePayablesTotal: string;
};

export type DashboardData = {
  period: Period;
  kpis: Kpi[];
  observations: Observation[];
  trend: TrendPoint[];
  topCustomers: TopCustomerRow[];
  expenses: ExpenseBreakdownRow[];
  cashFlow: CashFlowPoint[];
  cashFlowWeekly: CashFlowPoint[];
  cashFlowMonthly: CashFlowPoint[];
  receivablesSummary: OutstandingSummary;
  payablesSummary: OutstandingSummary;
  gstLiability: GstLiabilityPoint[];
  profitFlow: ProfitFlowSummary;
  healthRatios: HealthRatios;
  catchUpMetrics: CatchUpMetrics;
  overdue: OverdueInvoiceRow[];
  recent: RecentEntryRow[];
};

const MONTHS = [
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

type CashBucketRow = {
  bucket: string;
  inflow: string | null;
  outflow: string | null;
};

type GstBucketRow = {
  bucket: string;
  output_tax: string | null;
  input_itc: string | null;
};

type DirectCostRow = {
  direct_costs: string | null;
};

function formatMonthLabel(isoBucket: string): string {
  const [y, m] = isoBucket.slice(0, 7).split("-");
  const idx = Number(m) - 1;
  return `${MONTHS[idx] ?? m} ${y ?? ""}`.trim();
}

function formatWeekLabel(isoBucket: string): string {
  const [, m, d] = isoBucket.slice(0, 10).split("-");
  const idx = Number(m) - 1;
  const mon = MONTHS[idx] ?? m;
  return d && mon ? `${Number(d)} ${mon}` : isoBucket.slice(0, 10);
}

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const utc = Date.UTC(
    Number(yStr),
    Number(mStr) - 1,
    Number(dStr) + deltaDays,
  );
  return new Date(utc).toISOString().slice(0, 10);
}

function startOfMonthShifted(isoDate: string, monthsBack: number): string {
  const [yStr, mStr] = isoDate.split("-");
  const utc = Date.UTC(Number(yStr), Number(mStr) - 1 - monthsBack, 1);
  return new Date(utc).toISOString().slice(0, 10);
}

function toBucketRecord(
  ageing: Array<{ bucket: AgeingBucket; amount: string }>,
): Record<AgeingBucket, string> {
  const record: Record<AgeingBucket, string> = {
    current: "0.00",
    days_1_30: "0.00",
    days_31_60: "0.00",
    days_61_90: "0.00",
    over_90: "0.00",
  };
  for (const row of ageing) {
    record[row.bucket] = new Decimal(row.amount || "0").toFixed(2);
  }
  return record;
}

export type PeriodSelection = {
  key: PeriodKey;
  compare: boolean;
  custom?: { from: IsoDate; to: IsoDate };
};

/**
 * Search params are untrusted, so an unusable combination falls back to the
 * default rather than throwing at the user: this month, no comparison.
 */
export function parsePeriodSelection(params: {
  period?: string;
  compare?: string;
  from?: string;
  to?: string;
}): PeriodSelection {
  const key = PERIOD_KEYS.find((k) => k === params.period) ?? "this_month";
  const compare = params.compare === "1";
  if (key !== "custom") return { key, compare };

  const { from, to } = params;
  if (!from || !to || !ISO_DATE.test(from) || !ISO_DATE.test(to)) {
    return { key: "this_month", compare };
  }
  if (from > to) return { key: "this_month", compare };
  return { key, compare, custom: { from, to } };
}

/**
 * Loads everything the dashboard renders. Each service call opens its own
 * tenant transaction, so nothing here may be wrapped in one — in particular
 * `getDashboardSummary`, which fans out to the outstanding report.
 */
export async function loadDashboard(
  tenant: Tenant,
  selection: PeriodSelection,
): Promise<DashboardData> {
  const period = resolvePeriod(systemClock, selection.key, {
    compare: selection.compare,
    custom: selection.custom,
  });
  const scope = reportScope(tenant, period);
  const reports = createReportQueries();

  const summary = await reports.getDashboardSummary(scope);

  const weeklyFrom = shiftIsoDateDays(period.to, -56);
  const monthlyFrom = startOfMonthShifted(period.to, 5);

  const [
    trend,
    topCustomers,
    expenses,
    cashFlow,
    overdue,
    recent,
    receivablesReport,
    payablesReport,
    pnlReport,
    analytics,
  ] = await Promise.all([
    reports.getSalesTrend(scope),
    reports.getTopCustomers(scope, 5),
    reports.getExpenseBreakdown(scope, 6),
    reports.getCashFlow(scope),
    reports.listOverdueInvoices(scope, 10),
    reports.listRecentEntries(scope, 10),
    reports.getReceivables(scope),
    reports.getPayables(scope),
    reports.getProfitAndLoss(scope),
    withTenantTx(dbSql, tenant.companyId, tenant.userId, async (tx) => {
      const [
        weeklyRows,
        monthlyRows,
        gstRows,
        directCostRows,
        draftRows,
        bankRows,
        lowStockRows,
      ] = await Promise.all([
          tx.execute<CashBucketRow>(sql`
            SELECT date_trunc('week', v.date)::date::text AS bucket,
                   SUM(vl.debit)::text AS inflow,
                   SUM(vl.credit)::text AS outflow
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group g ON g.id = a.account_group_id
            WHERE v.company_id = ${tenant.companyId}
              AND v.status IN ('posted', 'reversed', 'amended')
              AND g.reserved_key IN ('cash_in_hand', 'bank_accounts')
              AND v.date BETWEEN ${weeklyFrom} AND ${period.to}
            GROUP BY 1
            ORDER BY 1`),
          tx.execute<CashBucketRow>(sql`
            SELECT date_trunc('month', v.date)::date::text AS bucket,
                   SUM(vl.debit)::text AS inflow,
                   SUM(vl.credit)::text AS outflow
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group g ON g.id = a.account_group_id
            WHERE v.company_id = ${tenant.companyId}
              AND v.status IN ('posted', 'reversed', 'amended')
              AND g.reserved_key IN ('cash_in_hand', 'bank_accounts')
              AND v.date BETWEEN ${monthlyFrom} AND ${period.to}
            GROUP BY 1
            ORDER BY 1`),
          tx.execute<GstBucketRow>(sql`
            SELECT date_trunc('month', v.date)::date::text AS bucket,
                   SUM(
                     CASE
                       WHEN a.code IN ('CGST_OUT', 'SGST_OUT', 'IGST_OUT', 'CESS_OUT')
                         OR a.name ILIKE 'Output %'
                       THEN vl.credit - vl.debit
                       ELSE 0
                     END
                   )::text AS output_tax,
                   SUM(
                     CASE
                       WHEN a.code IN ('CGST_IN', 'SGST_IN', 'IGST_IN', 'CESS_IN')
                         OR a.name ILIKE 'Input %'
                       THEN vl.debit - vl.credit
                       ELSE 0
                     END
                   )::text AS input_itc
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group g ON g.id = a.account_group_id
            WHERE v.company_id = ${tenant.companyId}
              AND v.status IN ('posted', 'reversed', 'amended')
              AND g.reserved_key = 'duties_taxes'
              AND v.date BETWEEN ${monthlyFrom} AND ${period.to}
            GROUP BY 1
            ORDER BY 1`),
          tx.execute<DirectCostRow>(sql`
            SELECT COALESCE(SUM(vl.debit - vl.credit), 0)::text AS direct_costs
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group g ON g.id = a.account_group_id
            WHERE v.company_id = ${tenant.companyId}
              AND v.status IN ('posted', 'reversed', 'amended')
              AND g.reserved_key IN ('purchase_accounts', 'direct_expenses')
              AND v.date BETWEEN ${period.from} AND ${period.to}`),
          tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt
            FROM voucher
            WHERE company_id = ${tenant.companyId}
              AND status = 'draft'
              AND is_cancelled = false`),
          tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt
            FROM bank_statement_row
            WHERE company_id = ${tenant.companyId}
              AND status = 'unmatched'`),
          tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt
            FROM (
              SELECT si.id, si.reorder_level
              FROM stock_item si
              LEFT JOIN stock_movement sm
                ON sm.company_id = si.company_id AND sm.stock_item_id = si.id
              WHERE si.company_id = ${tenant.companyId}
                AND si.is_active = true
                AND COALESCE(si.reorder_level, 0) > 0
              GROUP BY si.id, si.reorder_level
              HAVING COALESCE(
                SUM(CASE WHEN sm.direction = 'in' THEN sm.quantity ELSE -sm.quantity END),
                0
              ) <= si.reorder_level
            ) low_items`),
        ]);

      return {
        weeklyRows: weeklyRows as CashBucketRow[],
        monthlyRows: monthlyRows as CashBucketRow[],
        gstRows: gstRows as GstBucketRow[],
        directCostRaw:
          (directCostRows as DirectCostRow[])[0]?.direct_costs ?? "0",
        draftVouchersCount: Number(
          (draftRows as Array<{ cnt: number }>)[0]?.cnt ?? 0,
        ),
        unreconciledBankCount: Number(
          (bankRows as Array<{ cnt: number }>)[0]?.cnt ?? 0,
        ),
        lowStockCount: Number(
          (lowStockRows as Array<{ cnt: number }>)[0]?.cnt ?? 0,
        ),
      };
    }),
  ]);

  const mapCashRows = (
    rows: CashBucketRow[],
    formatLabel: (bucket: string) => string,
  ): CashFlowPoint[] =>
    rows.map((row) => {
      const inflow = new Decimal(row.inflow ?? "0");
      const outflow = new Decimal(row.outflow ?? "0");
      return {
        label: formatLabel(row.bucket),
        inflow: inflow.toFixed(2),
        outflow: outflow.toFixed(2),
        net: inflow.minus(outflow).toFixed(2),
      };
    });

  const cashFlowWeekly = mapCashRows(analytics.weeklyRows, formatWeekLabel);
  const cashFlowMonthly = mapCashRows(analytics.monthlyRows, formatMonthLabel);

  const gstLiability: GstLiabilityPoint[] = analytics.gstRows.map((row) => {
    const outputTax = Decimal.max(0, new Decimal(row.output_tax ?? "0"));
    const inputItc = Decimal.max(0, new Decimal(row.input_itc ?? "0"));
    const netPayable = Decimal.max(0, outputTax.minus(inputItc));
    return {
      label: formatMonthLabel(row.bucket),
      outputTax: outputTax.toFixed(2),
      inputItc: inputItc.toFixed(2),
      netPayable: netPayable.toFixed(2),
    };
  });

  const totalIncome = new Decimal(pnlReport.totalIncome || "0");
  const totalExpenses = new Decimal(pnlReport.totalExpenses || "0");
  const directCosts = Decimal.max(
    0,
    new Decimal(analytics.directCostRaw || "0"),
  );
  const indirectExpenses = Decimal.max(0, totalExpenses.minus(directCosts));
  const netProfitSigned = totalIncome.minus(totalExpenses);

  const profitFlow: ProfitFlowSummary = {
    totalIncome: totalIncome.toFixed(2),
    directCosts: directCosts.toFixed(2),
    indirectExpenses: indirectExpenses.toFixed(2),
    netProfit: netProfitSigned.toFixed(2),
    isProfit: netProfitSigned.gte(0),
  };

  const receivablesTotal = new Decimal(receivablesReport.total || "0");
  const overdueTotal = overdue.reduce(
    (sum, row) => sum.plus(new Decimal(row.outstanding || row.amount || "0")),
    new Decimal(0),
  );

  let totalOutputTax = new Decimal(0);
  let totalInputItc = new Decimal(0);
  for (const row of gstLiability) {
    totalOutputTax = totalOutputTax.plus(new Decimal(row.outputTax));
    totalInputItc = totalInputItc.plus(new Decimal(row.inputItc));
  }

  const healthRatios: HealthRatios = {
    netProfitMarginPercent: totalIncome.gt(0)
      ? netProfitSigned.div(totalIncome).times(100).toFixed(1)
      : "0.0",
    collectionHealthPercent: receivablesTotal.gt(0)
      ? Decimal.max(
          0,
          new Decimal(100).minus(overdueTotal.div(receivablesTotal).times(100)),
        ).toFixed(1)
      : "100.0",
    itcCoveragePercent: totalOutputTax.gt(0)
      ? Decimal.min(
          100,
          Decimal.max(0, totalInputItc.div(totalOutputTax).times(100)),
        ).toFixed(1)
      : "0.0",
  };

  const overduePayablesTotal = payablesReport.ageing
    .filter((b) => b.bucket !== "current")
    .reduce((sum, b) => sum.plus(new Decimal(b.amount || "0")), new Decimal(0))
    .toFixed(2);

  return {
    period,
    kpis: summary.kpis,
    observations: summary.observations,
    trend,
    topCustomers,
    expenses,
    cashFlow,
    cashFlowWeekly,
    cashFlowMonthly,
    receivablesSummary: {
      total: new Decimal(receivablesReport.total || "0").toFixed(2),
      byBucket: toBucketRecord(receivablesReport.ageing),
    },
    payablesSummary: {
      total: new Decimal(payablesReport.total || "0").toFixed(2),
      byBucket: toBucketRecord(payablesReport.ageing),
    },
    gstLiability,
    profitFlow,
    healthRatios,
    catchUpMetrics: {
      draftVouchersCount: analytics.draftVouchersCount,
      unreconciledBankCount: analytics.unreconciledBankCount,
      lowStockCount: analytics.lowStockCount,
      overduePayablesTotal,
    },
    overdue,
    recent,
  };
}
