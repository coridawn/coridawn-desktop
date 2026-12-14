"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import {
  AlertTriangleIcon,
  CheckIcon,
  FileTextIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { SceneHeader } from "@/components/shell/scene-header";

export interface CaptureReviewDocument {
  id: string;
  sourceChannel: string;
  sourceRef: string | null;
  sourceConfidence: string | null;
  status: string;
  documentKind: string;
  fileName: string | null;
  mime: string | null;
  blobId: string | null;
  draft: {
    voucherType: "purchase" | "sales" | "credit_note" | "debit_note";
    supplierName?: string | null;
    supplierGstin?: string | null;
    buyerGstin?: string | null;
    invoiceNumber?: string | null;
    invoiceDate?: string | null;
    placeOfSupply?: string | null;
    irn?: string | null;
    taxableValue: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    totalAmount: string;
    roundOff: string;
    isReverseCharge: boolean;
    narration?: string | null;
  };
  warnings: string[];
  itcRiskFlags: string[];
  confirmedVoucherId: string | null;
  retentionExpiresAt: string | null;
  createdAt: string;
}

export function CaptureReviewClient({
  initialDocument,
}: {
  initialDocument: CaptureReviewDocument;
}) {
  const router = useRouter();
  const [doc, setDoc] = React.useState(initialDocument);
  const [draft, setDraft] = React.useState(initialDocument.draft);
  const [roundOffOverrideReason, setRoundOffOverrideReason] =
    React.useState("");
  const [duplicateOverrideReason, setDuplicateOverrideReason] =
    React.useState("");
  const [needsRoundOffOverride, setNeedsRoundOffOverride] =
    React.useState(false);
  const [needsDuplicateOverride, setNeedsDuplicateOverride] =
    React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);

  const isConfirmed = doc.status === "confirmed";
  const blobUrl = doc.blobId ? `/api/capture/documents/${doc.id}/blob` : null;

  async function handleSaveDraft(): Promise<boolean> {
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch(`/api/capture/documents/${doc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherType: draft.voucherType,
          supplierName: draft.supplierName ?? null,
          supplierGstin: draft.supplierGstin ?? null,
          buyerGstin: draft.buyerGstin ?? null,
          invoiceNumber: draft.invoiceNumber ?? null,
          invoiceDate: draft.invoiceDate ?? null,
          placeOfSupply: draft.placeOfSupply ?? null,
          taxableValue: draft.taxableValue,
          cgstAmount: draft.cgstAmount,
          sgstAmount: draft.sgstAmount,
          igstAmount: draft.igstAmount,
          cessAmount: draft.cessAmount,
          totalAmount: draft.totalAmount,
          isReverseCharge: draft.isReverseCharge,
          narration: draft.narration ?? null,
        }),
      });
      const json = (await res.json()) as CaptureReviewDocument & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Could not save draft changes.");
        return false;
      }
      setDoc(json);
      setDraft(json.draft);
      setSavedNotice("Draft changes saved and re-validated.");
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmAndPost() {
    setError(null);
    const ok = await handleSaveDraft();
    if (!ok) return;

    setConfirming(true);
    try {
      const res = await fetch(`/api/capture/documents/${doc.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundOffOverrideReason: roundOffOverrideReason.trim() || null,
          duplicateOverrideReason: duplicateOverrideReason.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        voucherId?: string;
        voucherNumber?: string;
        code?: string;
        error?: string;
        document?: CaptureReviewDocument;
      };
      if (!res.ok || !json.voucherId) {
        if (res.status === 422 || json.code === "ROUND_OFF_OVERRIDE_REQUIRED") {
          setNeedsRoundOffOverride(true);
        }
        if (res.status === 409 || json.code === "DUPLICATE_PURCHASE_BILL") {
          setNeedsDuplicateOverride(true);
        }
        setError(json.error ?? "Failed to post voucher.");
        return;
      }
      if (json.document) {
        setDoc(json.document);
      }
      router.push(`/vouchers/${json.voucherId}`);
      router.refresh();
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        title="Review Captured Document"
        description={
          doc.fileName
            ? `${doc.fileName} · ${doc.sourceConfidence ?? doc.sourceChannel}`
            : `Source: ${doc.sourceConfidence ?? doc.sourceChannel}`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              render={<Link href="/capture/inbox" />}
            >
              Back to inbox
            </Button>
            {doc.confirmedVoucherId && (
              <Button
                variant="primary"
                size="sm"
                render={<Link href={`/vouchers/${doc.confirmedVoucherId}`} />}
              >
                Open posted voucher
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={isConfirmed ? "success-light" : "warning-light"}>
          {doc.status}
        </Badge>
        <Badge variant="outline">Channel: {doc.sourceChannel}</Badge>
        <Badge variant="outline">
          Tier: {doc.sourceConfidence ?? "manual_draft"}
        </Badge>
        {doc.itcRiskFlags.map((flag) => (
          <Badge key={flag} variant="destructive">
            {flag}
          </Badge>
        ))}
      </div>

      {doc.warnings.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-foreground"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangleIcon
              className="size-4 text-warning"
              aria-hidden="true"
            />
            <span>Review flags before posting</span>
          </div>
          <ul className="list-disc pl-5">
            {doc.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertTriangleIcon
            className="mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-xs">
          <CheckIcon className="size-4 text-primary" aria-hidden="true" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Source preview</h2>
            {blobUrl && (
              <Button
                variant="secondary"
                size="sm"
                render={
                  <a href={blobUrl} target="_blank" rel="noopener noreferrer" />
                }
              >
                Open raw file
              </Button>
            )}
          </div>

          {!blobUrl ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
              <FileTextIcon className="size-6" aria-hidden="true" />
              <span>QR / text capture without binary attachment</span>
            </div>
          ) : doc.mime?.startsWith("image/") ? (
            <div className="overflow-hidden rounded-md border bg-muted/20 p-2">
              <Image
                unoptimized
                src={blobUrl}
                alt={doc.fileName ?? "Captured document preview"}
                width={720}
                height={960}
                className="h-auto max-h-96 w-full object-contain"
              />
            </div>
          ) : (
            <object
              data={blobUrl}
              type={doc.mime ?? "application/pdf"}
              className="min-h-96 w-full rounded-md border bg-muted/20"
            >
              <p className="p-4 text-xs text-muted-foreground">
                PDF preview unavailable inline.{" "}
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Open PDF in new tab
                </a>
                .
              </p>
            </object>
          )}
        </section>

        <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
          <h2 className="text-sm font-semibold">Voucher draft fields</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-supplier">Party / supplier name</Label>
              <Input
                id="cap-doc-supplier"
                disabled={isConfirmed}
                value={draft.supplierName ?? ""}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    supplierName: e.target.value,
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-gstin">Supplier GSTIN</Label>
              <Input
                id="cap-doc-gstin"
                className="tabular-nums uppercase"
                disabled={isConfirmed}
                value={draft.supplierGstin ?? ""}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    supplierGstin: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-inv-no">Invoice number</Label>
              <Input
                id="cap-doc-inv-no"
                className="tabular-nums"
                disabled={isConfirmed}
                value={draft.invoiceNumber ?? ""}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    invoiceNumber: e.target.value,
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-date">Invoice date</Label>
              <DateField
                id="cap-doc-date"
                disabled={isConfirmed}
                value={draft.invoiceDate ?? ""}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, invoiceDate: val || null }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-taxable">Taxable value</Label>
              <Input
                id="cap-doc-taxable"
                className="tabular-nums"
                disabled={isConfirmed}
                value={draft.taxableValue}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    taxableValue: e.target.value,
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-cgst">CGST</Label>
              <Input
                id="cap-doc-cgst"
                className="tabular-nums"
                disabled={isConfirmed}
                value={draft.cgstAmount}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, cgstAmount: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-sgst">SGST</Label>
              <Input
                id="cap-doc-sgst"
                className="tabular-nums"
                disabled={isConfirmed}
                value={draft.sgstAmount}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, sgstAmount: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-igst">IGST</Label>
              <Input
                id="cap-doc-igst"
                className="tabular-nums"
                disabled={isConfirmed}
                value={draft.igstAmount}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, igstAmount: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-round">Round-off (auto ≤ ₹1)</Label>
              <Input
                id="cap-doc-round"
                className="tabular-nums"
                readOnly
                value={draft.roundOff}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-total">Total invoice amount</Label>
              <Input
                id="cap-doc-total"
                className="tabular-nums font-semibold"
                disabled={isConfirmed}
                value={draft.totalAmount}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, totalAmount: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="cap-doc-rcm">
                Reverse Charge Mechanism (RCM)
              </Label>
              <p className="text-xs text-muted-foreground">
                Flag supplier invoice as liable under reverse charge (R12).
              </p>
            </div>
            <Switch
              id="cap-doc-rcm"
              disabled={isConfirmed}
              checked={draft.isReverseCharge}
              onCheckedChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  isReverseCharge: Boolean(checked),
                }))
              }
            />
          </div>

          {needsRoundOffOverride && !isConfirmed && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-round-override">
                Round-off variance override reason (&gt; ₹1.00)
              </Label>
              <Input
                id="cap-doc-round-override"
                value={roundOffOverrideReason}
                onChange={(e) => setRoundOffOverrideReason(e.target.value)}
                placeholder="Explain difference between lines + tax and bill total…"
              />
            </div>
          )}

          {needsDuplicateOverride && !isConfirmed && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cap-doc-dup-override">
                Duplicate purchase bill override reason
              </Label>
              <Input
                id="cap-doc-dup-override"
                value={duplicateOverrideReason}
                onChange={(e) => setDuplicateOverrideReason(e.target.value)}
                placeholder="Explain why a second bill with this invoice # should post…"
              />
            </div>
          )}

          {!isConfirmed && (
            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button
                type="button"
                variant="secondary"
                disabled={saving || confirming}
                onClick={() => void handleSaveDraft()}
              >
                {saving ? "Saving…" : "Save draft edits"}
              </Button>
              <Button
                type="button"
                primaryCta
                disabled={saving || confirming}
                onClick={() => void handleConfirmAndPost()}
              >
                {confirming ? "Posting…" : "Confirm & post voucher"}
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
