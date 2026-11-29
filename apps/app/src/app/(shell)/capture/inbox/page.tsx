import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readGate } from "@/lib/tenant-gate";
import { listCaptureDocuments } from "@indisoftpro/services/capture";
import { CaptureInboxClient } from "@/modules/capture/capture-inbox-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Capture Inbox",
};

export default async function CaptureInboxPage() {
  const gate = await readGate();
  if (!gate.ok) {
    redirect("/");
  }
  const docs = await listCaptureDocuments(gate.scope);
  return <CaptureInboxClient initialDocuments={docs} />;
}
