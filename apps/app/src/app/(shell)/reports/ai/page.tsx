import type { Metadata } from "next";
import { SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { createAiReportStore } from "@coridawn/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { ReportList } from "@/modules/ai/report-list";

export const metadata: Metadata = { title: "Saved reports — Coridawn" };

export default async function AiReportsPage() {
  const header = (
    <SceneHeader
      description="Saved reports keep the figures they were built with. Refresh when the books have moved on."
      icon={<SparklesIcon aria-hidden="true" className="size-5 text-ai" />}
      title="Saved reports"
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

  const fy = thisFy();
  const scope = reportScope(resolution.tenant, fy);
  const store = createAiReportStore();
  const [reports, sharePolicy] = await Promise.all([
    store.list(scope),
    store.getSharePolicy(scope),
  ]);
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <ReportList
        aiShareLinksEnabled={sharePolicy.aiShareLinksEnabled}
        canManageSharePolicy={
          resolution.tenant.role === "owner" ||
          resolution.tenant.role === "admin"
        }
        canWrite={resolution.tenant.role !== "viewer"}
        defaultFrom={fy.from}
        defaultTo={fy.to}
        reports={reports}
      />
    </main>
  );
}
