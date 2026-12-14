import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import { createReportQueries } from "../report-queries";

const dbSql = createSql();

const d0 = (val?: string | number | null) => new Decimal(val ?? 0);

export interface AnalyticsKpiItem {
  key: string;
  label: string;
  value: string;
  previousValue: string | null;
  changePercent: string | null;
  kind: "money" | "percent" | "count";
  invertDeltaColor?: boolean;
  href: string;
  sparkline: Array<{ label: string; current: number; previous?: number }>;
}

export interface AnalyticsOverview {
  period: ReportScope["period"];
  costCentres: Array<{ id: string; name: string }>;
  selectedCostCentreId: string | null;
  kpis: AnalyticsKpiItem[];
  revenueTrend: Array<{ label: string; current: number; previous?: number }>;
  expenseTrend: Array<{ label: string; current: number; previous?: number }>;
  cashFlowTrend: Array<{ label: string; primary: number; secondary: number }>;
  gstTrend: Array<{
    label: string;
    outputTax: number;
    inputItc: number;
    netPayable: number;
  }>;
  profitComposition: Array<{ label: string; value: number }>;
  topCustomers: Array<{ label: string; value: number; meta?: string }>;
  topStockItems: Array<{ label: string; value: number; meta?: string }>;
  expenseBreakdown: Array<{ label: string; value: number }>;
  receivablesAgeing: Array<{ label: string; value: number }>;
  stateSupplyBreakdown: Array<{ label: string; value: number; meta?: string }>;
  salesWaterfall: {
    grossSales: string;
    creditNotes: string;
    netSales: string;
    gstCollected: string;
    totalBilled: string;
    collectedAmount: string;
    unpaidBalance: string;
  };
  collectionCohorts: Array<{
    cohortLabel: string;
    baseCount: number;
    baseLabel: string;
    periods: Array<number | null>;
  }>;
  customerRetentionCohorts: Array<{
    cohortLabel: string;
    baseCount: number;
    baseLabel: string;
    periods: Array<number | null>;
  }>;
  reconciliation: {
    pnlTotalIncome: string;
    pnlTotalExpenses: string;
    pnlNetProfit: string;
    receivablesTotal: string;
    payablesTotal: string;
  };
}

export interface LiveAnalyticsPulse {
  asOfIso: string;
  todayDate: string;
  todayVouchersCount: number;
  todaySalesTotal: string;
  todayReceiptsTotal: string;
  openDraftsCount: number;
  cashAndBankTotal: string;
  stateBreakdown: Array<{ label: string; value: number }>;
  recentStream: Array<{
    id: string;
    voucherNumber: string;
    voucherType: string;
    date: string;
    partyName: string;
    amount: string;
    status: string;
  }>;
}

function pctChange(current: Decimal, previous: Decimal | null): string | null {
  if (!previous || previous.isZero()) return null;
  return current.minus(previous).div(previous.abs()).times(100).toFixed(1);
}

const AGEING_LABELS: Record<string, string> = {
  current: "Current",
  days_1_30: "1–30 days",
  days_31_60: "31–60 days",
  days_61_90: "61–90 days",
  over_90: "90+ days",
};

const SHORT_MONTHS = [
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

function formatMonthBucket(iso: string): string {
  const parts = iso.slice(0, 7).split("-");
  const y = parts[0] ?? "";
  const m = Number(parts[1] ?? "1");
  return `${SHORT_MONTHS[(m - 1) % 12] ?? iso} ${y.slice(-2)}`;
}

export async function computeAnalyticsOverview(
  scope: ReportScope,
  options?: { costCentreId?: string | null },
): Promise<AnalyticsOverview> {
  const reports = createReportQueries();
  const costCentreId = options?.costCentreId?.trim() || null;

  const [
    summary,
    pnl,
    receivables,
    payables,
    salesTrend,
    cashFlow,
    topCustomersRaw,
    expensesRaw,
  ] = await Promise.all([
    reports.getDashboardSummary(scope),
    reports.getProfitAndLoss(scope),
    reports.getReceivables(scope),
    reports.getPayables(scope),
    reports.getSalesTrend(scope),
    reports.getCashFlow(scope),
    reports.getTopCustomers(scope, 10),
    reports.getExpenseBreakdown(scope, 10),
  ]);

  const compareFrom = scope.period.compareFrom ?? null;
  const compareTo = scope.period.compareTo ?? null;

  const extra = await withTenantTx(
    dbSql,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const ccFilter = costCentreId
        ? sql`AND EXISTS (SELECT 1 FROM cost_centre_allocation cca JOIN voucher_line vlc ON vlc.id = cca.voucher_line_id WHERE vlc.voucher_id = v.id AND cca.cost_centre_id = ${costCentreId}::uuid)`
        : sql``;

      const [
        costCentresRows,
        prevSalesRows,
        expenseTrendRows,
        prevExpenseTrendRows,
        gstRows,
        topItemsRows,
        stateRows,
        salesWaterfallRows,
        collectionRows,
        retentionRows,
        invoiceStatsRows,
        directCostRows,
      ] = await Promise.all([
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id::text AS id, name
          FROM cost_centre
          WHERE company_id = ${scope.companyId}::uuid
            AND status = 'active'
          ORDER BY name
        `),
        compareFrom && compareTo
          ? tx.execute<{ bucket: string; total: string | null }>(sql`
              SELECT date_trunc('month', v.date)::date::text AS bucket,
                     SUM(vl.credit - vl.debit)::text AS total
              FROM voucher_line vl
              JOIN voucher v ON v.id = vl.voucher_id
              JOIN account a ON a.id = vl.account_id
              JOIN account_group g ON g.id = a.account_group_id
              WHERE v.company_id = ${scope.companyId}::uuid
                AND v.status IN ('posted', 'reversed', 'amended')
                AND g.reserved_key = 'sales_accounts'
                AND v.date BETWEEN ${compareFrom} AND ${compareTo}
                ${ccFilter}
              GROUP BY 1
              ORDER BY 1
            `)
          : Promise.resolve([]),
        tx.execute<{ bucket: string; total: string | null }>(sql`
          SELECT date_trunc('month', v.date)::date::text AS bucket,
                 SUM(vl.debit - vl.credit)::text AS total
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND g.nature = 'expense'
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
            ${ccFilter}
          GROUP BY 1
          ORDER BY 1
        `),
        compareFrom && compareTo
          ? tx.execute<{ bucket: string; total: string | null }>(sql`
              SELECT date_trunc('month', v.date)::date::text AS bucket,
                     SUM(vl.debit - vl.credit)::text AS total
              FROM voucher_line vl
              JOIN voucher v ON v.id = vl.voucher_id
              JOIN account a ON a.id = vl.account_id
              JOIN account_group g ON g.id = a.account_group_id
              WHERE v.company_id = ${scope.companyId}::uuid
                AND v.status IN ('posted', 'reversed', 'amended')
                AND g.nature = 'expense'
                AND v.date BETWEEN ${compareFrom} AND ${compareTo}
                ${ccFilter}
              GROUP BY 1
              ORDER BY 1
            `)
          : Promise.resolve([]),
        tx.execute<{
          bucket: string;
          output_tax: string | null;
          input_itc: string | null;
        }>(sql`
          SELECT date_trunc('month', v.date)::date::text AS bucket,
                 SUM(CASE WHEN v.voucher_type IN ('sales', 'debit_note')
                          THEN (vl.credit - vl.debit) ELSE 0 END)::text AS output_tax,
                 SUM(CASE WHEN v.voucher_type IN ('purchase', 'credit_note')
                          THEN (vl.debit - vl.credit) ELSE 0 END)::text AS input_itc
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND (
              g.reserved_key IN ('duties_and_taxes', 'gst_output', 'gst_input')
              OR LOWER(a.name) ~ '(cgst|sgst|igst|gst)'
            )
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
            ${ccFilter}
          GROUP BY 1
          ORDER BY 1
        `),
        tx.execute<{
          item_name: string;
          turnover: string | null;
          qty: string | null;
        }>(sql`
          SELECT COALESCE(si.name, 'Stock Item') AS item_name,
                 SUM(vsl.amount)::text AS turnover,
                 SUM(vsl.quantity)::text AS qty
          FROM voucher_stock_line vsl
          JOIN voucher v ON v.id = vsl.voucher_id
          LEFT JOIN stock_item si ON si.id = vsl.stock_item_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND v.voucher_type IN ('sales', 'credit_note')
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          GROUP BY 1
          ORDER BY SUM(vsl.amount) DESC NULLS LAST
          LIMIT 10
        `),
        tx.execute<{
          pos: string;
          total: string | null;
        }>(sql`
          SELECT COALESCE(NULLIF(TRIM(v.place_of_supply), ''), 'Intra-State') AS pos,
                 SUM(v.total_amount)::text AS total
          FROM voucher v
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND v.voucher_type = 'sales'
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          GROUP BY 1
          ORDER BY SUM(v.total_amount) DESC NULLS LAST
          LIMIT 8
        `),
        tx.execute<{
          gross_sales: string | null;
          credit_notes: string | null;
          gst_collected: string | null;
        }>(sql`
          SELECT
            SUM(CASE WHEN v.voucher_type = 'sales' THEN v.total_amount ELSE 0 END)::text AS gross_sales,
            SUM(CASE WHEN v.voucher_type = 'credit_note' THEN v.total_amount ELSE 0 END)::text AS credit_notes,
            SUM(CASE WHEN v.voucher_type = 'sales' THEN
              COALESCE((
                SELECT SUM(vl.credit - vl.debit)
                FROM voucher_line vl
                JOIN account a ON a.id = vl.account_id
                JOIN account_group g ON g.id = a.account_group_id
                WHERE vl.voucher_id = v.id
                  AND (g.reserved_key IN ('duties_and_taxes', 'gst_output') OR LOWER(a.name) ~ '(cgst|sgst|igst|gst)')
              ), 0) ELSE 0 END)::text AS gst_collected
          FROM voucher v
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
        `),
        // Collection velocity cohort across past 6 months using bill_allocation new_ref vs against_ref
        tx.execute<{
          cohort_month: string;
          bill_count: string;
          billed_amt: string;
          m0: string;
          m1: string;
          m2: string;
          m3: string;
          m4: string;
          m5: string;
        }>(sql`
          WITH refs AS (
            SELECT ba.bill_name,
                   ba.account_id,
                   MIN(date_trunc('month', v.date)::date) FILTER (WHERE ba.bill_type = 'new_ref') AS cohort_month,
                   SUM(CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END) AS billed_amt,
                   SUM(CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END) AS settled_amt,
                   MAX(date_trunc('month', v.date)::date) FILTER (WHERE ba.bill_type = 'against_ref') AS settled_month
            FROM bill_allocation ba
            JOIN voucher v ON v.id = ba.voucher_id
            JOIN account a ON a.id = ba.account_id
            WHERE ba.company_id = ${scope.companyId}::uuid
              AND v.status IN ('posted', 'reversed', 'amended')
              AND a.party_type = 'debtor'
            GROUP BY ba.bill_name, ba.account_id
            HAVING MIN(date_trunc('month', v.date)::date) FILTER (WHERE ba.bill_type = 'new_ref') IS NOT NULL
          )
          SELECT cohort_month::text AS cohort_month,
                 COUNT(*)::text AS bill_count,
                 SUM(billed_amt)::text AS billed_amt,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= cohort_month THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m0,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= (cohort_month + INTERVAL '1 month')::date THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m1,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= (cohort_month + INTERVAL '2 months')::date THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m2,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= (cohort_month + INTERVAL '3 months')::date THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m3,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= (cohort_month + INTERVAL '4 months')::date THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m4,
                 SUM(CASE WHEN settled_month IS NOT NULL AND settled_month <= (cohort_month + INTERVAL '5 months')::date THEN LEAST(billed_amt, settled_amt) ELSE 0 END)::text AS m5
          FROM refs
          GROUP BY cohort_month
          ORDER BY cohort_month DESC
          LIMIT 6
        `),
        // Customer repeat purchase retention cohort
        tx.execute<{
          first_month: string;
          month_offset: number;
          customers: string;
        }>(sql`
          WITH party_sales AS (
            SELECT COALESCE(v.party_name, 'Customer') AS customer_key,
                   date_trunc('month', v.date)::date AS sale_month
            FROM voucher v
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status IN ('posted', 'reversed', 'amended')
              AND v.voucher_type = 'sales'
            GROUP BY 1, 2
          ),
          firsts AS (
            SELECT customer_key, MIN(sale_month) AS first_month
            FROM party_sales
            GROUP BY 1
          )
          SELECT f.first_month::text AS first_month,
                 ((EXTRACT(YEAR FROM ps.sale_month) - EXTRACT(YEAR FROM f.first_month)) * 12
                   + (EXTRACT(MONTH FROM ps.sale_month) - EXTRACT(MONTH FROM f.first_month)))::int AS month_offset,
                 COUNT(DISTINCT f.customer_key)::text AS customers
          FROM firsts f
          JOIN party_sales ps ON ps.customer_key = f.customer_key
          GROUP BY 1, 2
          ORDER BY 1 DESC, 2 ASC
        `),
        tx.execute<{
          cnt: string;
          total_amt: string | null;
        }>(sql`
          SELECT COUNT(*)::text AS cnt, SUM(v.total_amount)::text AS total_amt
          FROM voucher v
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND v.voucher_type = 'sales'
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
            ${ccFilter}
        `),
        tx.execute<{ direct_total: string | null }>(sql`
          SELECT SUM(vl.debit - vl.credit)::text AS direct_total
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status IN ('posted', 'reversed', 'amended')
            AND g.nature = 'expense'
            AND (g.reserved_key IN ('direct_expenses', 'purchase_accounts')
                 OR LOWER(g.name) LIKE '%direct%'
                 OR LOWER(g.name) LIKE '%purchase%')
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
        `),
      ]);

      return {
        costCentres: costCentresRows as Array<{ id: string; name: string }>,
        prevSalesRows: prevSalesRows as Array<{
          bucket: string;
          total: string | null;
        }>,
        expenseTrendRows: expenseTrendRows as Array<{
          bucket: string;
          total: string | null;
        }>,
        prevExpenseTrendRows: prevExpenseTrendRows as Array<{
          bucket: string;
          total: string | null;
        }>,
        gstRows: gstRows as Array<{
          bucket: string;
          output_tax: string | null;
          input_itc: string | null;
        }>,
        topItemsRows: topItemsRows as Array<{
          item_name: string;
          turnover: string | null;
          qty: string | null;
        }>,
        stateRows: stateRows as Array<{ pos: string; total: string | null }>,
        salesWaterfallRow: (
          salesWaterfallRows as Array<{
            gross_sales: string | null;
            credit_notes: string | null;
            gst_collected: string | null;
          }>
        )[0],
        collectionRows: collectionRows as Array<{
          cohort_month: string;
          bill_count: string;
          billed_amt: string;
          m0: string;
          m1: string;
          m2: string;
          m3: string;
          m4: string;
          m5: string;
        }>,
        retentionRows: retentionRows as Array<{
          first_month: string;
          month_offset: number;
          customers: string;
        }>,
        invoiceStats: (
          invoiceStatsRows as Array<{
            cnt: string;
            total_amt: string | null;
          }>
        )[0],
        directCostRaw: (
          directCostRows as Array<{ direct_total: string | null }>
        )[0]?.direct_total,
      };
    },
  );

  // Align authoritative KPI values directly with P&L and DashboardSummary
  const salesKpi = summary.kpis.find((k) => k.key === "sales");
  const expensesKpi = summary.kpis.find((k) => k.key === "expenses");
  const cashKpi = summary.kpis.find((k) => k.key === "cash_and_bank");
  const receivablesKpi = summary.kpis.find((k) => k.key === "receivables");
  const payablesKpi = summary.kpis.find((k) => k.key === "payables");
  const profitKpi = summary.kpis.find((k) => k.key === "profit");

  const totalIncome = d0(pnl.totalIncome);
  const totalExpenses = d0(pnl.totalExpenses);
  const netProfitSigned = totalIncome.minus(totalExpenses);
  const netMargin = totalIncome.lt(1)
    ? d0(0)
    : Decimal.max(
        -999.9,
        Decimal.min(999.9, netProfitSigned.div(totalIncome).times(100)),
      );

  const directCosts = Decimal.max(0, d0(extra.directCostRaw));
  const indirectExpenses = Decimal.max(0, totalExpenses.minus(directCosts));

  const gstTrend = extra.gstRows.map((row) => {
    const out = Decimal.max(0, d0(row.output_tax)).toNumber();
    const itc = Decimal.max(0, d0(row.input_itc)).toNumber();
    return {
      label: formatMonthBucket(row.bucket),
      outputTax: out,
      inputItc: itc,
      netPayable: Math.max(0, Number((out - itc).toFixed(2))),
    };
  });

  const netGstPayableDec = gstTrend.reduce(
    (s, r) => s.plus(r.outputTax).minus(r.inputItc),
    d0(0),
  );

  const invCount = Number(extra.invoiceStats?.cnt ?? 0);
  const invTotalAmt = d0(extra.invoiceStats?.total_amt);
  const aov = invCount > 0 ? invTotalAmt.div(invCount) : d0(0);

  const revenueTrend = salesTrend.map((pt, idx) => ({
    label: pt.label,
    current: d0(pt.sales).toNumber(),
    previous: extra.prevSalesRows[idx]
      ? d0(extra.prevSalesRows[idx]?.total).toNumber()
      : undefined,
  }));

  const expenseTrend = extra.expenseTrendRows.map((pt, idx) => ({
    label: formatMonthBucket(pt.bucket),
    current: Decimal.max(0, d0(pt.total)).toNumber(),
    previous: extra.prevExpenseTrendRows[idx]
      ? Decimal.max(0, d0(extra.prevExpenseTrendRows[idx]?.total)).toNumber()
      : undefined,
  }));

  const cashFlowTrend = cashFlow.map((pt) => ({
    label: pt.label,
    primary: d0(pt.inflow).toNumber(),
    secondary: d0(pt.outflow).toNumber(),
  }));

  const grossSalesDec = d0(extra.salesWaterfallRow?.gross_sales);
  const creditNotesDec = d0(extra.salesWaterfallRow?.credit_notes);
  const gstCollectedDec = Decimal.max(
    0,
    d0(extra.salesWaterfallRow?.gst_collected),
  );
  const netSalesDec = Decimal.max(0, grossSalesDec.minus(creditNotesDec));
  const unpaidBalanceDec = d0(receivables.total);
  const collectedAmountDec = Decimal.max(
    0,
    grossSalesDec.minus(unpaidBalanceDec),
  );

  const collectionCohorts = extra.collectionRows.map((row) => {
    const billed = d0(row.billed_amt);
    const pct = (raw: string) =>
      billed.gt(0)
        ? Math.min(100, d0(raw).div(billed).times(100).toNumber())
        : 0;
    return {
      cohortLabel: formatMonthBucket(row.cohort_month),
      baseCount: Number(row.bill_count),
      baseLabel: "bills",
      periods: [
        pct(row.m0),
        pct(row.m1),
        pct(row.m2),
        pct(row.m3),
        pct(row.m4),
        pct(row.m5),
      ],
    };
  });

  // Group customer repeat retention cohorts by first_month
  const retentionMap = new Map<string, Map<number, number>>();
  for (const r of extra.retentionRows) {
    let m = retentionMap.get(r.first_month);
    if (!m) {
      m = new Map<number, number>();
      retentionMap.set(r.first_month, m);
    }
    m.set(r.month_offset, Number(r.customers));
  }
  const customerRetentionCohorts = Array.from(retentionMap.entries())
    .slice(0, 6)
    .map(([monthIso, offsets]) => {
      const base = offsets.get(0) ?? 0;
      const periods = [0, 1, 2, 3, 4, 5].map((off) => {
        if (base <= 0) return null;
        const val = offsets.get(off);
        if (val === undefined) return off === 0 ? 100 : null;
        return Math.min(100, (val / base) * 100);
      });
      return {
        cohortLabel: formatMonthBucket(monthIso),
        baseCount: base,
        baseLabel: "customers",
        periods,
      };
    });

  const kpis: AnalyticsKpiItem[] = [
    {
      key: "gross_revenue",
      label: "Total Sales",
      value: salesKpi?.value ?? "0.00",
      previousValue: salesKpi?.previousValue ?? null,
      changePercent: salesKpi?.changePercent ?? null,
      kind: "money",
      href: "/reports/sales-register",
      sparkline: revenueTrend,
    },
    {
      key: "total_income",
      label: "Total P&L Income",
      value: totalIncome.toFixed(2),
      previousValue: null,
      changePercent: null,
      kind: "money",
      href: "/reports/profit-loss",
      sparkline: revenueTrend,
    },
    {
      key: "total_expenses",
      label: "Total Expenses",
      value: totalExpenses.toFixed(2),
      previousValue: expensesKpi?.previousValue ?? null,
      changePercent: expensesKpi?.changePercent ?? null,
      kind: "money",
      invertDeltaColor: true,
      href: "/reports/profit-loss",
      sparkline: expenseTrend,
    },
    {
      key: "net_profit",
      label: netProfitSigned.gte(0) ? "Net Profit" : "Net Loss",
      value: netProfitSigned.toFixed(2),
      previousValue: profitKpi?.previousValue ?? null,
      changePercent: profitKpi?.changePercent ?? null,
      kind: "money",
      href: "/reports/profit-loss",
      sparkline: revenueTrend.map((r, idx) => ({
        label: r.label,
        current: r.current - (expenseTrend[idx]?.current ?? 0),
      })),
    },
    {
      key: "net_margin",
      label: "Net Profit Margin",
      value: netMargin.toFixed(1),
      previousValue: null,
      changePercent: null,
      kind: "percent",
      href: "/reports/profit-loss",
      sparkline: [],
    },
    {
      key: "cash_bank",
      label: "Cash & Bank",
      value: cashKpi?.value ?? "0.00",
      previousValue: cashKpi?.previousValue ?? null,
      changePercent: cashKpi?.changePercent ?? null,
      kind: "money",
      href: "/reports/cash-bank",
      sparkline: cashFlowTrend.map((c) => ({
        label: c.label,
        current: c.primary - c.secondary,
      })),
    },
    {
      key: "receivables",
      label: "Receivables",
      value: receivablesKpi?.value ?? receivables.total,
      previousValue: null,
      changePercent: null,
      kind: "money",
      invertDeltaColor: true,
      href: "/reports/receivables",
      sparkline: [],
    },
    {
      key: "payables",
      label: "Payables",
      value: payablesKpi?.value ?? payables.total,
      previousValue: null,
      changePercent: null,
      kind: "money",
      href: "/reports/payables",
      sparkline: [],
    },
    {
      key: "net_gst",
      label: "Net GST Position",
      value: Decimal.max(0, netGstPayableDec).toFixed(2),
      previousValue: null,
      changePercent: null,
      kind: "money",
      href: "/gst",
      sparkline: gstTrend.map((g) => ({
        label: g.label,
        current: g.netPayable,
      })),
    },
    {
      key: "aov",
      label: "Avg Invoice Value",
      value: aov.toFixed(2),
      previousValue: null,
      changePercent: pctChange(aov, null),
      kind: "money",
      href: "/sales/invoices",
      sparkline: [],
    },
  ];

  return {
    period: scope.period,
    costCentres: extra.costCentres,
    selectedCostCentreId: costCentreId,
    kpis,
    revenueTrend,
    expenseTrend,
    cashFlowTrend,
    gstTrend,
    profitComposition: [
      { label: "Total Income", value: totalIncome.toNumber() },
      { label: "Direct Costs", value: directCosts.toNumber() },
      { label: "Indirect Expenses", value: indirectExpenses.toNumber() },
      {
        label: "Net Profit",
        value: Decimal.max(0, netProfitSigned).toNumber(),
      },
    ],
    topCustomers: topCustomersRaw.map((c) => ({
      label: c.name,
      value: d0(c.revenue).toNumber(),
    })),
    topStockItems: extra.topItemsRows.map((i) => ({
      label: i.item_name,
      value: d0(i.turnover).toNumber(),
      meta: `${d0(i.qty).toFixed(2)} units billed`,
    })),
    expenseBreakdown: expensesRaw.map((e) => ({
      label: e.accountName,
      value: d0(e.amount).toNumber(),
    })),
    receivablesAgeing: receivables.ageing.map((b) => ({
      label: AGEING_LABELS[b.bucket] ?? b.bucket,
      value: d0(b.amount).toNumber(),
    })),
    stateSupplyBreakdown: extra.stateRows.map((s) => ({
      label: s.pos,
      value: d0(s.total).toNumber(),
    })),
    salesWaterfall: {
      grossSales: grossSalesDec.toFixed(2),
      creditNotes: creditNotesDec.toFixed(2),
      netSales: netSalesDec.toFixed(2),
      gstCollected: gstCollectedDec.toFixed(2),
      totalBilled: grossSalesDec.toFixed(2),
      collectedAmount: collectedAmountDec.toFixed(2),
      unpaidBalance: unpaidBalanceDec.toFixed(2),
    },
    collectionCohorts,
    customerRetentionCohorts,
    reconciliation: {
      pnlTotalIncome: pnl.totalIncome,
      pnlTotalExpenses: pnl.totalExpenses,
      pnlNetProfit: netProfitSigned.toFixed(2),
      receivablesTotal: receivables.total,
      payablesTotal: payables.total,
    },
  };
}

export async function computeLivePulse(
  scope: ReportScope,
): Promise<LiveAnalyticsPulse> {
  const reports = createReportQueries();
  const [summary, recent] = await Promise.all([
    reports.getDashboardSummary(scope),
    reports.listRecentEntries(scope, 15),
  ]);
  const todayDate = new Date().toISOString().slice(0, 10);

  const liveRows = await withTenantTx(
    dbSql,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const [todayAgg, draftsCount, states] = await Promise.all([
        tx.execute<{
          vouchers_cnt: string;
          sales_sum: string | null;
          receipts_sum: string | null;
        }>(sql`
          SELECT
            COUNT(*)::text AS vouchers_cnt,
            SUM(CASE WHEN voucher_type = 'sales' THEN total_amount ELSE 0 END)::text AS sales_sum,
            SUM(CASE WHEN voucher_type = 'receipt' THEN total_amount ELSE 0 END)::text AS receipts_sum
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid
            AND status IN ('posted', 'reversed', 'amended')
            AND date = ${todayDate}
        `),
        tx.execute<{ cnt: string }>(sql`
          SELECT COUNT(*)::text AS cnt
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid
            AND status = 'draft'
        `),
        tx.execute<{ pos: string; total: string | null }>(sql`
          SELECT COALESCE(NULLIF(TRIM(place_of_supply), ''), 'Intra-State') AS pos,
                 SUM(total_amount)::text AS total
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid
            AND status IN ('posted', 'reversed', 'amended')
            AND voucher_type = 'sales'
            AND date BETWEEN ${scope.period.from} AND ${scope.period.to}
          GROUP BY 1
          ORDER BY SUM(total_amount) DESC NULLS LAST
          LIMIT 6
        `),
      ]);

      return {
        todayAgg: (
          todayAgg as Array<{
            vouchers_cnt: string;
            sales_sum: string | null;
            receipts_sum: string | null;
          }>
        )[0],
        draftsCount: Number(
          (draftsCount as Array<{ cnt: string }>)[0]?.cnt ?? 0,
        ),
        states: states as Array<{ pos: string; total: string | null }>,
      };
    },
  );

  const cashKpi = summary.kpis.find((k) => k.key === "cash_and_bank");

  return {
    asOfIso: new Date().toISOString(),
    todayDate,
    todayVouchersCount: Number(liveRows.todayAgg?.vouchers_cnt ?? 0),
    todaySalesTotal: d0(liveRows.todayAgg?.sales_sum).toFixed(2),
    todayReceiptsTotal: d0(liveRows.todayAgg?.receipts_sum).toFixed(2),
    openDraftsCount: liveRows.draftsCount,
    cashAndBankTotal: cashKpi?.value ?? "0.00",
    stateBreakdown: liveRows.states.map((s) => ({
      label: s.pos,
      value: d0(s.total).toNumber(),
    })),
    recentStream: recent.map((r) => ({
      id: r.voucherId,
      voucherNumber: r.voucherNumber,
      voucherType: r.voucherType,
      date: r.date,
      partyName: r.partyName ?? "General Entry",
      amount: r.amount,
      status: r.status,
    })),
  };
}
