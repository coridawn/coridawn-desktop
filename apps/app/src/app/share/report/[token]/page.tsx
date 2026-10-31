import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAiReportStore } from "@indisoftpro/services/ai";
import { ReportDocument } from "@/modules/ai/report-document";

export const metadata: Metadata = {
  title: "Shared report — Indisoftpro",
  robots: { index: false, follow: false },
};

export default async function SharedReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const report = await createAiReportStore().getShared(token);
  if (!report) notFound();

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6 sm:p-10">
      <p className="text-muted-foreground text-xs">
        Shared read-only copy. Figures are what was saved when the report was
        last refreshed.
      </p>
      <ReportDocument report={report} />
    </main>
  );
}
