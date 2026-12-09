import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAiReportStore } from "@coridawn/services/ai";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { ReportActions } from "@/modules/ai/report-actions";
import { ReportDocument } from "@/modules/ai/report-document";

export const metadata: Metadata = { title: "Report — Coridawn" };

export default async function SavedReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = await params;
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const store = createAiReportStore();
  const scope = reportScope(resolution.tenant, thisFy());
  const [report, sharePolicy] = await Promise.all([
    store.get(scope, reportId),
    store.getSharePolicy(scope),
  ]);
  if (!report) notFound();

  return (
    <main className="flex flex-col gap-6 p-6">
      <Link
        className="text-primary text-sm hover:underline print:hidden"
        href="/reports/ai"
      >
        Back to saved reports
      </Link>
      <ReportActions
        aiShareLinksEnabled={sharePolicy.aiShareLinksEnabled}
        canWrite={resolution.tenant.role !== "viewer"}
        hasActiveShare={report.hasActiveShare}
        reportId={report.id}
        shareExpiresAt={report.shareExpiresAt}
        shareLastAccessedAt={report.shareLastAccessedAt}
      />
      <ReportDocument report={report} />
    </main>
  );
}
