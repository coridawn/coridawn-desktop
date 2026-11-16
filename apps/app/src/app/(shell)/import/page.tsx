import type { Metadata } from "next";
import { BoxesIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { ImportHubScreen } from "@/modules/import/import-hub-screen";
import { listRecentImportJobsAction } from "./actions";

export const metadata: Metadata = {
  title: "Import & Export Hub — Indisoftpro",
};

export const dynamic = "force-dynamic";

export default async function ImportHubPage() {
  const header = (
    <SceneHeader
      description="Migrate from Tally Prime, BUSY, or Vyapar/Excel CSV, validate master columns, and export Tally DayBook XML."
      icon={<BoxesIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Import & Export Hub"
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const jobsResult = await listRecentImportJobsAction();
  if (!jobsResult.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={jobsResult.error}
          icon={BoxesIcon}
          title="Import history could not be loaded"
        />
      </main>
    );
  }

  const companyName =
    resolution.tenant.tradeName ||
    resolution.tenant.legalName ||
    "Your Company";

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <ImportHubScreen
        canWrite={resolution.tenant.role !== "viewer"}
        companyName={companyName}
        recentJobs={jobsResult.data}
      />
    </main>
  );
}
