import type { Metadata } from "next";
import { systemClock } from "@indisoftpro/contracts";
import { computeAnalyticsOverview, resolvePeriod } from "@indisoftpro/services";
import { BarChart3Icon } from "@indisoftpro/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { parsePeriodSelection } from "@/lib/dashboard-data";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { AnalyticsClient } from "./analytics-client";

export const metadata: Metadata = {
  title: "Analytics — Indisoftpro",
  description:
    "Shopify-grade financial analytics, GST liability, collection cohorts, and performance benchmarks.",
};

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    compare?: string;
    from?: string;
    to?: string;
    cc?: string;
  }>;
}) {
  const params = await searchParams;
  const resolution = await resolveTenant();

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Financial KPIs, revenue comparison, GST trends, and collection cohorts."
          icon={<BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />}
          title="Analytics"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const selection = parsePeriodSelection(params);
  const period = resolvePeriod(systemClock, selection.key, {
    compare: selection.compare,
    custom: selection.custom,
  });
  const scope = reportScope(resolution.tenant, period);
  const data = await computeAnalyticsOverview(scope, {
    costCentreId: params.cc || null,
  });

  return (
    <main className="flex flex-col gap-6 px-6 py-4 max-w-7xl">
      <AnalyticsClient
        data={data}
        periodKey={selection.key}
        compareEnabled={selection.compare}
        customFrom={params.from ?? period.from}
        customTo={params.to ?? period.to}
        companyName={resolution.tenant.companyName}
      />
    </main>
  );
}
