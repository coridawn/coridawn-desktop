import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BarChart3Icon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { SceneHeader } from "@/components/shell/scene-header";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { parsePeriodSelection } from "@/lib/dashboard-data";
import { loadReport } from "@/lib/report-data";
import { resolveTenant } from "@/lib/tenant-context";
import { reportCatalogue } from "@/lib/report-catalogue";
import { ReportView } from "@/modules/reports/report-view";

export const metadata: Metadata = { title: "Report" };

/** Search params can repeat; the first value wins rather than throwing. */
const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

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
          description={load.message}
          icon={BarChart3Icon}
          title="This report could not be read"
        />
      </main>
    );
  }

  return <ReportView page={load.page} selection={selection} />;
}
