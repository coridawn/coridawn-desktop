"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  AlertTriangleIcon,
  FileTextIcon,
  PlusIcon,
  QrCodeIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { SceneHeader } from "@/components/shell/scene-header";
import { useOptionalCaptureContext } from "./capture-provider";
import { CompanionModal } from "./companion-modal";

export interface InboxDocumentItem {
  id: string;
  sourceChannel: "upload" | "companion" | "share_target" | "scanner_qr";
  sourceConfidence: string | null;
  status: string;
  documentKind: string;
  fileName: string | null;
  mime: string | null;
  draft: {
    voucherType: string;
    supplierName?: string | null;
    supplierGstin?: string | null;
    invoiceNumber?: string | null;
    invoiceDate?: string | null;
    totalAmount: string;
  };
  warnings: string[];
  itcRiskFlags: string[];
  confirmedVoucherId: string | null;
  createdAt: string;
}

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export function CaptureInboxClient({
  initialDocuments,
}: {
  initialDocuments: InboxDocumentItem[];
}) {
  const router = useRouter();
  const [documents, setDocuments] = React.useState(initialDocuments);
  const [qrText, setQrText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const capture = useOptionalCaptureContext();
  const [localCompanionOpen, setLocalCompanionOpen] = React.useState(false);
  const openPairModal = () => {
    if (capture) {
      capture.openCompanion("inbox");
    } else {
      setLocalCompanionOpen(true);
    }
  };

  async function refreshList() {
    const res = await fetch("/api/capture/documents", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { documents: InboxDocumentItem[] };
      setDocuments(json.documents);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("sourceChannel", "upload");
      const res = await fetch("/api/capture/documents", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as InboxDocumentItem & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Upload failed.");
        return;
      }
      await refreshList();
      router.push(`/capture/inbox/${json.id}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleQrSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!qrText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/capture/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawQrText: qrText.trim(),
          sourceChannel: "scanner_qr",
        }),
      });
      const json = (await res.json()) as InboxDocumentItem & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to ingest QR payload.");
        return;
      }
      setQrText("");
      await refreshList();
      router.push(`/capture/inbox/${json.id}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        title="Capture Inbox"
        description="Scanned bills, PDFs, phone photos, and shared files stay as unposted drafts until you confirm."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={openPairModal}
            >
              Pair phone camera
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex items-center gap-2">
            <UploadIcon className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold">
              Upload invoice PDF or image
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Accepts JPEG, PNG, WebP, HEIC, or text PDF up to 5 MB (max 20
            pages). Android users can also share directly via the installed PWA
            Share Sheet; on iOS Safari, use this upload box or Pair phone
            camera.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="capture-inbox-file">Choose bill file</Label>
            <Input
              id="capture-inbox-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={busy}
              onChange={(e) => void handleFileUpload(e)}
            />
          </div>
        </div>

        <form
          onSubmit={(e) => void handleQrSubmit(e)}
          className="flex flex-col gap-3 rounded-lg border bg-card p-4"
        >
          <div className="flex items-center gap-2">
            <QrCodeIcon className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold">
              Decode NIC e-Invoice QR JWT
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Tier 1 deterministic decode runs with RS256 verification when public
            keys are loaded; unverified signatures remain flagged before
            confirmation.
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="e-Invoice QR JWT string"
              value={qrText}
              onChange={(e) => setQrText(e.target.value)}
              placeholder="Paste e-Invoice QR token…"
            />
            <Button type="submit" primaryCta disabled={busy || !qrText.trim()}>
              <PlusIcon className="size-4" aria-hidden="true" />
              Extract
            </Button>
          </div>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">
            Captured documents ({documents.length})
          </h2>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void refreshList()}
          >
            Refresh
          </Button>
        </div>

        {documents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <FileTextIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">No captured documents yet</p>
            <p className="text-xs text-muted-foreground">
              Upload a supplier bill or pair your phone camera to create your
              first draft.
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/capture/inbox/${doc.id}`}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      {doc.draft.supplierName ||
                        doc.fileName ||
                        "Untitled capture"}
                    </Link>
                    <Badge
                      variant={
                        doc.status === "confirmed"
                          ? "success-light"
                          : "warning-light"
                      }
                    >
                      {doc.status}
                    </Badge>
                    <Badge variant="outline">
                      {doc.sourceConfidence ?? doc.sourceChannel}
                    </Badge>
                    {doc.itcRiskFlags.length > 0 && (
                      <Badge variant="destructive">
                        {doc.itcRiskFlags.length} risk flag(s)
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground tabular-nums">
                    <span>Inv: {doc.draft.invoiceNumber || "—"}</span>
                    <span>Date: {doc.draft.invoiceDate || "—"}</span>
                    <span>GSTIN: {doc.draft.supplierGstin || "—"}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-medium tabular-nums">
                    {INR.format(Number(doc.draft.totalAmount || "0"))}
                  </span>
                  <Button
                    size="sm"
                    variant={
                      doc.status === "confirmed" ? "secondary" : "primary"
                    }
                    render={<Link href={`/capture/inbox/${doc.id}`} />}
                  >
                    {doc.status === "confirmed" ? "View" : "Review draft"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {!capture ? (
        <CompanionModal
          open={localCompanionOpen}
          onOpenChange={setLocalCompanionOpen}
          targetContext="inbox"
        />
      ) : null}
    </div>
  );
}
