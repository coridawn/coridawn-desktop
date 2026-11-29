import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { readGate } from "@/lib/tenant-gate";
import { getCaptureDocument } from "@indisoftpro/services/capture";
import { CaptureReviewClient } from "@/modules/capture/capture-review-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review Capture",
};

export default async function CaptureReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const gate = await readGate();
  if (!gate.ok) {
    redirect("/");
  }
  const { id } = await params;
  try {
    const doc = await getCaptureDocument(gate.scope, id);
    return <CaptureReviewClient initialDocument={doc} />;
  } catch {
    notFound();
  }
}
