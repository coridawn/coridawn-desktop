import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarChart3Icon } from "@coridawn/ui/components/ui/icons";
import {
  createTallyReportQueries,
  type ExtendedRegisterKind,
} from "@coridawn/services/reports/tally-reports";
import type { IsoDate } from "@coridawn/contracts";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { SceneHeader } from "@/components/shell/scene-header";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { parsePeriodSelection } from "@/lib/dashboard-data";
import { loadReport } from "@/lib/report-data";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { reportCatalogue } from "@/lib/report-catalogue";
import { resolvePeriod } from "@coridawn/services";
import { systemClock } from "@coridawn/contracts";
import { ReportView } from "@/modules/reports/report-view";
import {
  CashFlowStatementView,
  ExceptionReportsView,
  GroupSummaryDrilldownView,
  HierarchicalBalanceSheetView,
  HierarchicalStockSummaryView,
  HierarchicalTrialBalanceView,
  RatioAnalysisView,
  RegisterMonthlyAndVouchersView,
  TradingAndPnlView,
} from "@/modules/reports/tally-report-views";

export const metadata: Metadata = { title: "Report" };

/** Search params can repeat; the first value wins rather than throwing. */
const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const EXTENDED_REGISTER_SLUGS: Record<
  string,
  { kind: ExtendedRegisterKind; title: string }
> = {
  "sales-register": { kind: "sales", title: "Sales Register" },
  "purchase-register": { kind: "purchase", title: "Purchase Register" },
  "journal-register": { kind: "journal", title: "Journal Register" },
  "debit-note-register": { kind: "debit_note", title: "Debit Note Register" },
  "credit-note-register": {
    kind: "credit_note",
    title: "Credit Note Register",
  },
};

function monthBounds(monthKey: string): { from: IsoDate; to: IsoDate } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return null;
  const year = Number.parseInt(m[1]!, 10);
  const month = Number.parseInt(m[2]!, 10);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${String(month).padStart(2, "0")}-01` as IsoDate,
    to: `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}` as IsoDate,
  };
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { report } = await params;
  const definition = reportCatalogue.find((entry) => entry.id === report);
  if (!definition) notFound();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description={definition.description}
          icon={
            <BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title={definition.name}
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const query = await searchParams;
  const selection = parsePeriodSelection({
    period: first(query.period),
    compare: first(query.compare),
    from: first(query.from),
    to: first(query.to),
  });

  const period = resolvePeriod(systemClock, selection.key, {
    compare: selection.compare,
    custom: selection.custom,
  });
  const scope = reportScope(resolution.tenant, period);
  const tally = createTallyReportQueries();

  // TallyPrime hierarchical drill-down routes (default to modern tree views unless ?legacy=1)
  const useLegacy = first(query.legacy) === "1";
  if (!useLegacy) {
    try {
      if (report === "balance-sheet") {
        const data = await tally.getHierarchicalBalanceSheet(scope);
        return <HierarchicalBalanceSheetView data={data} />;
      }
      if (report === "profit-loss") {
        const data = await tally.getTradingAndProfitLoss(scope);
        return <TradingAndPnlView data={data} />;
      }
      if (report === "trial-balance") {
        const tree = await tally.getHierarchicalTrialBalance(scope);
        return (
          <HierarchicalTrialBalanceView
            tree={tree}
            periodLabel={`${period.from} to ${period.to}`}
          />
        );
      }
      if (report === "group-summary") {
        const groupId = first(query.groupId);
        if (groupId) {
          const summary = await tally.getGroupSummary(scope, groupId);
          if (summary) {
            return (
              <GroupSummaryDrilldownView
                data={summary}
                fromReport={first(query.fromReport) ?? "Reports"}
                fromHref={first(query.fromHref) ?? "/reports"}
              />
            );
          }
        }
        const tree = await tally.getHierarchicalTrialBalance(scope);
        return (
          <HierarchicalTrialBalanceView
            tree={tree}
            periodLabel={`${period.from} to ${period.to}`}
          />
        );
      }
      if (report in EXTENDED_REGISTER_SLUGS) {
        const cfg = EXTENDED_REGISTER_SLUGS[report]!;
        const month = first(query.month);
        const months = await tally.getRegisterMonthlySummary(scope, cfg.kind);
        const bounds = month ? monthBounds(month) : null;
        const vouchers = bounds
          ? await tally.listRegisterVouchers(
              scope,
              cfg.kind,
              bounds.from,
              bounds.to,
            )
          : undefined;
        return (
          <RegisterMonthlyAndVouchersView
            title={cfg.title}
            reportSlug={report}
            kind={cfg.kind}
            months={months}
            selectedMonth={bounds ? month : undefined}
            vouchers={vouchers}
          />
        );
      }
      if (report === "stock-summary") {
        const groups = await tally.getHierarchicalStockSummary(scope);
        return (
          <HierarchicalStockSummaryView
            groups={groups}
            periodLabel={`${period.from} to ${period.to}`}
          />
        );
      }
      if (report === "ratio-analysis") {
        const rows = await tally.getRatioAnalysis(scope);
        return <RatioAnalysisView rows={rows} />;
      }
      if (report === "cash-flow") {
        const data = await tally.getCashFlowStatement(scope);
        return <CashFlowStatementView data={data} />;
      }
      if (report === "exceptions") {
        const data = await tally.getExceptionReports(scope);
        return <ExceptionReportsView data={data} />;
      }
    } catch (err) {
      return (
        <main className="flex flex-col gap-6 px-6 py-4">
          <SceneHeader
            description={definition.description}
            icon={
              <BarChart3Icon
                aria-hidden="true"
                className="size-5 text-chart-1"
              />
            }
            title={definition.caProName ?? definition.name}
          />
          <EmptyScene
            illustration="system-error"
            description={
              err instanceof Error ? err.message : "Could not load report data."
            }
            icon={BarChart3Icon}
            title="This report could not be read"
          />
        </main>
      );
    }
  }

  const load = await loadReport(resolution.tenant, selection, {
    report,
    view: first(query.view),
    account: first(query.account),
    groupId: first(query.groupId),
    subgroups: first(query.subgroups),
    alloc: first(query.alloc),
    costCentreId: first(query.costCentreId),
    profitCentreId: first(query.profitCentreId),
    costCategoryId: first(query.costCategoryId),
    excluded: first(query.excluded),
    unitMode: first(query.unitMode),
  });

  if (!load.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description={definition.description}
          icon={
            <BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title={definition.name}
        />
        <EmptyScene
          illustration="system-error"
          description={load.message}
          icon={BarChart3Icon}
          title="This report could not be read"
        />
      </main>
    );
  }

  return <ReportView page={load.page} selection={selection} />;
}
