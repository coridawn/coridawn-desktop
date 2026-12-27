"use client";

import * as React from "react";
import QRCode from "qrcode";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  EditIcon,
  QrCodeIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { InlineTextarea } from "@/components/voucher/inline-fields";
import { getDocTypeCapabilities } from "@coridawn/contracts";
import { formatInr } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import type { VoucherBlueprint } from "../blueprints/types";
import type { FlowPreview } from "@coridawn/services/transactions";
import type { ComputedHsnSummary } from "@coridawn/services/transactions/document-engine";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";

export interface FooterBlocksProps {
  notes: string;
  onNotesChange: (notes: string) => void;
  terms: string;
  onTermsChange: (terms: string) => void;
  companyProfile: CompanyInvoiceProfile;
  totalAmount: string;
  voucherNumber: string;
  preview: FlowPreview | null;
  hsnSummary?: ComputedHsnSummary[];
  bankDetails?: {
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
    branch?: string;
    upiId?: string;
  } | null;
  hsnCodes?: Record<string, string>;
  paymentLinkUrl?: string | null;
  onOpenBusinessProfile?: () => void;
  onOpenSignatureModal?: () => void;
  blueprint?: VoucherBlueprint;
  voucherType?: string;
  templateId?: string;
  showHsnSummary?: boolean;
  showBankDetails?: boolean;
  showUpiQr?: boolean;
  showSignatureBlock?: boolean;
  showNotes?: boolean;
  showTerms?: boolean;
  className?: string;
}

const SUGGESTED_B2B_TERMS =
  "Thank you for your business. Please remit payment by the due date quoting this invoice number. Goods once sold are governed by standard warranty terms; disputes subject to local jurisdiction.";

export function FooterBlocks({
  notes,
  onNotesChange,
  terms,
  onTermsChange,
  companyProfile,
  totalAmount,
  voucherNumber,
  hsnSummary = [],
  bankDetails,
  paymentLinkUrl,
  onOpenBusinessProfile,
  onOpenSignatureModal,
  blueprint,
  voucherType,
  templateId = "modern-gst-a4",
  showHsnSummary,
  showBankDetails,
  showUpiQr,
  showSignatureBlock,
  showNotes = true,
  showTerms,
  className,
}: FooterBlocksProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = isThermalTemplate(canonicalTemplate);
  const isClassic = canonicalTemplate === "classic-tally-gst";
  const isMinimal = canonicalTemplate === "minimal-service-proforma";
  const caps = voucherType ? getDocTypeCapabilities(voucherType) : null;
  const hasUpiQr =
    showUpiQr ??
    blueprint?.hasUpiQr ??
    (caps ? caps.bankAndUpiBlock.showUpiQr : true);
  const hasBankDetails =
    showBankDetails ??
    blueprint?.hasBankDetails ??
    (caps ? caps.bankAndUpiBlock.showBankDetails : true);
  const hasDefaultTerms =
    showTerms ??
    (caps
      ? caps.defaultTerms.allowSuggestTermsAction ||
        caps.fields.termsAndConditions.visible
      : true);
  const effectiveShowHsn = showHsnSummary ?? !isMinimal;
  const effectiveShowSignature = showSignatureBlock ?? true;

  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);

  const effectiveUpiId = bankDetails?.upiId || companyProfile.upiId || "";
  const bankName = bankDetails?.bankName || companyProfile.bankName || "";
  const accountNumber =
    bankDetails?.accountNumber || companyProfile.bankAccountNumber || "";
  const ifsc = bankDetails?.ifsc || companyProfile.bankIfsc || "";
  const branch = bankDetails?.branch || "";
  const companyName =
    companyProfile.tradeName || companyProfile.legalName || "";

  const hasBank = hasBankDetails && Boolean(bankName && accountNumber && ifsc);
  const hasDynamicPayLink = hasUpiQr && Boolean(paymentLinkUrl);

  const qrTarget = React.useMemo(() => {
    if (!hasUpiQr) return null;
    if (hasDynamicPayLink && paymentLinkUrl) {
      return paymentLinkUrl;
    }
    if (effectiveUpiId) {
      const cleanAmount =
        Number(totalAmount) > 0 ? Number(totalAmount).toFixed(2) : "0.00";
      return `upi://pay?pa=${encodeURIComponent(effectiveUpiId)}&pn=${encodeURIComponent(
        companyName || "Merchant",
      )}&am=${encodeURIComponent(cleanAmount)}&cu=INR&tn=${encodeURIComponent(
        `Invoice ${voucherNumber || "Bill"}`,
      )}`;
    }
    return null;
  }, [
    hasUpiQr,
    hasDynamicPayLink,
    paymentLinkUrl,
    effectiveUpiId,
    totalAmount,
    companyName,
    voucherNumber,
  ]);

  React.useEffect(() => {
    if (!qrTarget) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(qrTarget, { margin: 1, width: 132 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrTarget]);

  // 1. 80mm Thermal POS Footer
  if (isThermal) {
    return (
      <footer
        data-testid="paper-footer-blocks"
        data-template-footer="thermal-pos-80mm"
        className={cn(
          "flex flex-col items-center gap-3 text-center tabular-nums text-caption",
          className,
        )}
      >
        {qrDataUrl && (
          <div className="flex flex-col items-center gap-1 rounded-control border border-solid border-paper-border p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="UPI Payment QR" className="size-24" />
            <span className="text-caption text-paper-muted">
              Scan to Pay via UPI
            </span>
          </div>
        )}
        <p className="font-bold tracking-wide text-paper-foreground">
          *** THANK YOU! VISIT AGAIN ***
        </p>
      </footer>
    );
  }

  return (
    <footer
      data-testid="paper-footer-blocks"
      data-template-footer={canonicalTemplate}
      className={cn("flex flex-col gap-6 print:gap-2", className)}
    >
      {/* 1. Synchronized Tax & HSN Summary Table */}
      {hsnSummary.length > 0 && effectiveShowHsn && (
        <div
          data-testid="hsn-tax-summary-table"
          data-print-keep=""
          className={cn(
            "overflow-hidden",
            isClassic
              ? "border border-paper-foreground"
              : "rounded-control border border-paper-border",
          )}
        >
          <div
            className={cn(
              "px-3 py-1.5 print:py-1 text-caption font-semibold uppercase tracking-wide",
              isClassic
                ? "border-b border-paper-foreground bg-paper-accent/70 text-paper-foreground"
                : "border-b border-paper-border bg-paper-accent/50 text-paper-muted",
            )}
          >
            HSN / SAC Tax Summary
          </div>
          <Table
            borderless
            data-print-table="hsn"
            className="w-full border-collapse"
          >
            <TableHeader>
              <TableRow
                className={cn(
                  "hover:bg-transparent",
                  isClassic &&
                    "border-b border-paper-foreground divide-x divide-paper-foreground",
                )}
              >
                <TableHead className="text-th text-paper-muted">
                  HSN/SAC
                </TableHead>
                <TableHead className="text-right text-th text-paper-muted">
                  Taxable
                </TableHead>
                <TableHead className="text-right text-th text-paper-muted">
                  CGST
                </TableHead>
                <TableHead className="text-right text-th text-paper-muted">
                  SGST
                </TableHead>
                <TableHead className="text-right text-th text-paper-muted">
                  IGST
                </TableHead>
                <TableHead className="text-right text-th text-paper-muted">
                  Total Tax
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hsnSummary.map((row) => (
                <TableRow
                  key={`${row.hsnSac}-${row.taxRatePct}`}
                  className={cn(
                    "hover:bg-paper-accent/40",
                    isClassic &&
                      "divide-x divide-paper-foreground border-b border-paper-foreground",
                  )}
                >
                  <TableCell className="tabular-nums text-caption tabular-nums text-paper-foreground">
                    {row.hsnSac || "—"}
                  </TableCell>
                  <TableCell className="text-right text-table tabular-nums">
                    {formatInr(row.taxableAmount)}
                  </TableCell>
                  <TableCell className="text-right text-table tabular-nums">
                    {formatInr(row.cgstAmount)}
                  </TableCell>
                  <TableCell className="text-right text-table tabular-nums">
                    {formatInr(row.sgstAmount)}
                  </TableCell>
                  <TableCell className="text-right text-table tabular-nums">
                    {formatInr(row.igstAmount)}
                  </TableCell>
                  <TableCell className="text-right text-table font-semibold tabular-nums text-paper-foreground">
                    {formatInr(row.totalTax)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* 2. Notes & Terms + Bank Details + Signatory */}
      <div
        data-print-keep=""
        className="grid grid-cols-1 md:grid-cols-[1.25fr_1fr] print:grid-cols-[1.25fr_1fr] gap-6 print:gap-3 items-start"
      >
        {/* Left: FreshBooks stacked Notes & Terms with AI Suggest Terms */}
        <div className="space-y-4 print:space-y-2">
          {showNotes && (
            <div
              data-print-empty={!notes?.trim() ? "true" : undefined}
              className="space-y-1"
            >
              <span className="text-label text-paper-label">Notes</span>
              <InlineTextarea
                id="voucher-notes-input"
                ariaLabel="Notes"
                value={notes}
                placeholder="Enter notes or special delivery instructions (option)"
                onChange={onNotesChange}
                minRows={2}
                maxRows={5}
                valueClassName="text-caption leading-relaxed text-paper-foreground"
              />
            </div>
          )}

          {hasDefaultTerms && (
            <div
              data-print-empty={!terms?.trim() ? "true" : undefined}
              className="space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-label text-paper-label">
                  Terms & Conditions
                </span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => onTermsChange(SUGGESTED_B2B_TERMS)}
                  className="h-6 gap-1 rounded-full border border-badge-ai-border bg-badge-ai px-2.5 text-badge font-medium text-badge-ai-foreground hover:bg-badge-ai/80 voucher-no-print"
                >
                  <SparklesIcon className="size-3" />
                  <span>Suggest terms</span>
                </Button>
              </div>
              <InlineTextarea
                id="voucher-terms-input"
                ariaLabel="Terms and conditions"
                value={terms}
                placeholder="Enter payment terms & conditions..."
                onChange={onTermsChange}
                minRows={2}
                maxRows={5}
                valueClassName="text-caption leading-relaxed text-paper-muted"
              />
            </div>
          )}

          {isClassic && (
            <div
              data-print-keep=""
              className="border border-paper-foreground p-2.5 print:p-1.5 text-caption leading-snug text-paper-muted"
            >
              <strong className="block text-paper-foreground">
                Declaration:
              </strong>
              We declare that this invoice shows the actual price of the
              goods/services described and that all particulars are true and
              correct.
            </div>
          )}
        </div>

        {/* Right: Real Verified Bank / UPI QR + Authorized Signatory */}
        <div className="flex flex-col gap-4">
          {hasBankDetails || hasUpiQr ? (
            hasBank || qrDataUrl ? (
              <div
                className={cn(
                  "flex items-start justify-between gap-3 p-3",
                  isClassic
                    ? "border border-paper-foreground"
                    : "rounded-control border border-paper-border bg-paper-accent/40",
                )}
              >
                <div className="space-y-0.5 min-w-0 text-caption">
                  <span className="block font-semibold text-paper-foreground">
                    Bank & UPI Payment
                  </span>
                  {hasBank && (
                    <>
                      <p className="text-paper-muted">
                        {bankName}
                        {branch ? ` · ${branch}` : ""}
                      </p>
                      <p className="tabular-nums text-paper-foreground">
                        A/c: {accountNumber}
                      </p>
                      <p className="tabular-nums text-paper-muted">
                        IFSC: {ifsc}
                      </p>
                    </>
                  )}
                  {hasUpiQr && effectiveUpiId && (
                    <p className="tabular-nums text-paper-muted">
                      UPI: {effectiveUpiId}
                    </p>
                  )}
                </div>

                {hasUpiQr && qrDataUrl && (
                  <div className="flex flex-col items-center shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Payment QR"
                      className="size-20 rounded-control border border-paper-border bg-paper p-1"
                    />
                    <span className="mt-1 text-caption text-paper-muted">
                      Scan to pay
                    </span>
                  </div>
                )}
              </div>
            ) : (
              onOpenBusinessProfile && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onOpenBusinessProfile}
                  className="justify-start gap-2 border-solid text-caption text-paper-muted hover:text-paper-foreground voucher-no-print"
                >
                  <QrCodeIcon />
                  <span>Add verified bank account & UPI QR</span>
                </Button>
              )
            )
          ) : null}

          {effectiveShowSignature && (
            <div
              className={cn(
                "grid gap-4",
                isMinimal ? "grid-cols-2" : "grid-cols-1",
              )}
            >
              {isMinimal && (
                <div className="rounded-control border border-paper-border p-3 text-center">
                  <div className="h-12 border-b border-solid border-paper-border" />
                  <p className="mt-2 text-caption font-medium text-paper-muted">
                    Client Acceptance
                  </p>
                </div>
              )}

              <div
                data-print-keep=""
                className={cn(
                  "p-3 print:p-2 text-right",
                  isClassic
                    ? "border border-paper-foreground"
                    : "rounded-control border border-paper-border",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-paper-muted">
                    For {companyName || "Authorised Issuer"}
                  </span>
                  {onOpenSignatureModal && (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={onOpenSignatureModal}
                      className="h-6 gap-1 px-1.5 text-caption text-info-foreground voucher-no-print"
                    >
                      <EditIcon className="size-3" />
                      <span>Sign</span>
                    </Button>
                  )}
                </div>

                {companyProfile.signatoryImageUrl ? (
                  <div className="mt-2 flex justify-end">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={companyProfile.signatoryImageUrl}
                      alt="Authorised Signatory"
                      className="h-12 object-contain"
                    />
                  </div>
                ) : (
                  <div className="h-12 print:h-6" />
                )}

                <p className="border-t border-paper-border/70 pt-1.5 text-caption font-semibold text-paper-foreground">
                  {companyProfile.signatoryName || "Authorised Signatory"}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
