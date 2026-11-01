import type {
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
import { createReportQueries, resolvePeriod } from "@indisoftpro/services";
import { reportScope, type Tenant } from "./tenant-context";

const PERIOD_KEYS: readonly PeriodKey[] = [
  "this_month",
  "last_30_days",
  "this_quarter",
  "this_fy",
  "custom",
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DashboardData = {
  period: Period;
  kpis: Kpi[];
  observations: Observation[];
  trend: TrendPoint[];
  topCustomers: TopCustomerRow[];
  expenses: ExpenseBreakdownRow[];
  cashFlow: CashFlowPoint[];
  overdue: OverdueInvoiceRow[];
  recent: RecentEntryRow[];
};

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

  const [trend, topCustomers, expenses, cashFlow, overdue, recent] =
    await Promise.all([
      reports.getSalesTrend(scope),
      reports.getTopCustomers(scope, 5),
      reports.getExpenseBreakdown(scope, 6),
      reports.getCashFlow(scope),
      reports.listOverdueInvoices(scope, 10),
      reports.listRecentEntries(scope, 10),
    ]);

  return {
    period,
    kpis: summary.kpis,
    observations: summary.observations,
    trend,
    topCustomers,
    expenses,
    cashFlow,
    overdue,
    recent,
  };
}
