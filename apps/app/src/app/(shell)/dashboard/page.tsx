import type { Metadata } from "next";
import { GaugeIcon } from "@indisoftpro/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { loadDashboard, parsePeriodSelection } from "@/lib/dashboard-data";
import { resolveTenant } from "@/lib/tenant-context";
import { getSetupChecklistAction } from "../automation/actions";
import { DashboardView } from "./dashboard-view";

export const metadata: Metadata = { title: "Dashboard" };

/** Search params can repeat; the first value wins rather than throwing. */
const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolution = await resolveTenant();

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Your figures for the selected period."
          icon={
            <GaugeIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title="Dashboard"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const params = await searchParams;
  const selection = parsePeriodSelection({
    period: first(params.period),
    compare: first(params.compare),
    from: first(params.from),
    to: first(params.to),
  });
  const data = await loadDashboard(resolution.tenant, selection);
  const checklist = await getSetupChecklistAction();

  return (
    <DashboardView
      checklist={checklist.ok ? checklist.data : undefined}
      data={data}
      isDemo={resolution.tenant.isDemo}
      selection={selection}
    />
  );
}
