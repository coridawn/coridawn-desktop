import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BarChart3Icon,
  TableIcon,
  TrendingUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { SceneHeader } from "@/components/shell/scene-header";
import { reportCatalogue } from "@/lib/report-catalogue";

export const metadata: Metadata = { title: "Report" };

export function generateStaticParams() {
  return reportCatalogue.map((report) => ({ report: report.id }));
}

const kindIcon = {
  trend: TrendingUpIcon,
  table: TableIcon,
  bar: BarChart3Icon,
} as const;

/**
 * Placeholder for every report the dashboard and the index link to, so no tile
 * points at a missing route. The reports phase replaces the body with the real
 * query, filter bar and export.
 */
export default async function ReportPage({
  params,
}: {
  params: Promise<{ report: string }>;
}) {
  const { report } = await params;
  const definition = reportCatalogue.find((entry) => entry.id === report);
  if (!definition) notFound();
  const Icon = kindIcon[definition.kind];
  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        description={definition.description}
        icon={<Icon aria-hidden="true" className="size-5 text-chart-1" />}
        title={definition.name}
      />
      <EmptyScene
        description="The figures are already computed by the reports service; this screen arrives with the reports phase."
        icon={Icon}
        title={`${definition.name} is not built yet`}
      />
    </main>
  );
}
