"use client";

import * as React from "react";
import QRCode from "qrcode";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import type { FlowPreview } from "@indisoftpro/services/transactions";
import { QrCodeIcon, EditIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import type { ComputedHsnSummary } from "@indisoftpro/services/transactions/document-engine";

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
  className?: string;
}

export function FooterBlocks({
  notes,
  onNotesChange,
  terms,
  onTermsChange,
  companyProfile,
  totalAmount,
  voucherNumber,
  preview,
  hsnSummary,
  bankDetails,
  hsnCodes,
  paymentLinkUrl,
  onOpenBusinessProfile,
  onOpenSignatureModal,
  className,
}: FooterBlocksProps) {
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);

  const effectiveUpiId = bankDetails?.upiId || companyProfile.upiId || "";
  const bankName = bankDetails?.bankName || companyProfile.bankName || "";
  const accountNumber = bankDetails?.accountNumber || companyProfile.bankAccountNumber || "";
  const ifsc = bankDetails?.ifsc || companyProfile.bankIfsc || "";
  const effectiveCompanyName = companyProfile.tradeName || companyProfile.legalName || "";

  const hasBankDetails = Boolean(bankName || accountNumber || ifsc);
  const hasUpi = Boolean(effectiveUpiId);
  const hasDynamicPayLink = Boolean(paymentLinkUrl);
  const hasPaymentDetails = hasBankDetails || hasUpi || hasDynamicPayLink;

  const qrTarget = React.useMemo(() => {
    if (hasDynamicPayLink && paymentLinkUrl) {
      return paymentLinkUrl;
    }
    if (effectiveUpiId) {
      const cleanAmount = Number(totalAmount) > 0 ? Number(totalAmount).toFixed(2) : "0.00";
      return `upi://pay?pa=${encodeURIComponent(
        effectiveUpiId,
      )}&pn=${encodeURIComponent(
        effectiveCompanyName || "Merchant",
      )}&am=${encodeURIComponent(cleanAmount)}&cu=INR&tn=${encodeURIComponent(
        `Invoice ${voucherNumber || "Bill"}`,
      )}`;
    }
    return null;
  }, [hasDynamicPayLink, paymentLinkUrl, effectiveUpiId, totalAmount, effectiveCompanyName, voucherNumber]);

  React.useEffect(() => {
    if (!qrTarget) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(qrTarget, {
      margin: 1,
      width: 140,
      color: {
        dark: "rgb(15, 23, 42)",
        light: "rgb(255, 255, 255)",
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [qrTarget]);

  const hasHsnSummary = Boolean(hsnSummary && hsnSummary.length > 0);
  const taxLines = preview?.tax?.lines ?? [];
  const showHsnTable = hasHsnSummary || taxLines.length > 0;

  return (
    <div className={cn("flex flex-col gap-6 pt-4 border-t border-slate-200/90 text-xs", className)}>
      {/* 1. HSN / Tax Summary Table (Statutory GST Requirement) */}
      {showHsnTable && (
        <div className="rounded border border-slate-200 bg-slate-50/50 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
            <span>Tax & HSN Summary</span>
            <span className="font-normal lowercase text-zinc-500">Statutory GST breakdown</span>
          </div>
          <Table data-testid="hsn-summary" className="w-full text-left tabular-nums text-[11px]">
            <TableHeader>
              <TableRow className="border-b border-slate-200 text-zinc-500">
                <TableHead className="pb-1 font-medium">HSN/SAC</TableHead>
                <TableHead className="pb-1 text-right font-medium">Taxable Value</TableHead>
                <TableHead className="pb-1 text-right font-medium">CGST + SGST</TableHead>
                <TableHead className="pb-1 text-right font-medium">IGST</TableHead>
                <TableHead className="pb-1 text-right font-medium">Total Tax</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-slate-100">
              {hasHsnSummary
                ? hsnSummary!.map((row, idx) => {
                    const cgstSgstSum = new Decimal(row.cgstAmount || "0").plus(row.sgstAmount || "0");
                    return (
                      <TableRow key={idx} className="text-zinc-800">
                        <TableCell className="py-1 font-medium">
                          {row.hsnSac || "—"} ({row.taxRatePct}%)
                        </TableCell>
                        <TableCell className="py-1 text-right">{formatInr(row.taxableAmount)}</TableCell>
                        <TableCell className="py-1 text-right">
                          {cgstSgstSum.gt(0)
                            ? `${formatInr(row.cgstAmount)} + ${formatInr(row.sgstAmount)}`
                            : "—"}
                        </TableCell>
                        <TableCell className="py-1 text-right">
                          {new Decimal(row.igstAmount || "0").gt(0) ? formatInr(row.igstAmount) : "—"}
                        </TableCell>
                        <TableCell className="py-1 text-right font-semibold">{formatInr(row.totalTax)}</TableCell>
                      </TableRow>
                    );
                  })
                : taxLines.map((row, idx) => {
                    const code = (hsnCodes && hsnCodes[row.lineId]) || "—";
                    const lineTax = new Decimal(row.cgst || "0")
                      .plus(row.sgst || "0")
                      .plus(row.igst || "0")
                      .plus(row.cess || "0");
                    return (
                      <TableRow key={idx} className="text-zinc-800">
                        <TableCell className="py-1 font-medium">{code} ({row.ratePercent}%)</TableCell>
                        <TableCell className="py-1 text-right">{formatInr(row.taxableValue)}</TableCell>
                        <TableCell className="py-1 text-right">
                          {new Decimal(row.cgst || "0").gt(0)
                            ? `${formatInr(row.cgst)} + ${formatInr(row.sgst)}`
                            : "—"}
                        </TableCell>
                        <TableCell className="py-1 text-right">
                          {new Decimal(row.igst || "0").gt(0) ? formatInr(row.igst) : "—"}
                        </TableCell>
                        <TableCell className="py-1 text-right font-semibold">{formatInr(lineTax.toFixed(2))}</TableCell>
                      </TableRow>
                    );
                  })}
            </TableBody>
            <TableFooter className="border-t border-slate-300 font-semibold text-zinc-900">
              <TableRow>
                <TableCell className="py-1">Total</TableCell>
                <TableCell className="py-1 text-right">
                  {formatInr(
                    hasHsnSummary
                      ? hsnSummary!.reduce((acc, r) => acc.plus(r.taxableAmount || "0"), new Decimal(0)).toFixed(2)
                      : preview?.tax?.taxableValue ?? "0.00",
                  )}
                </TableCell>
                <TableCell className="py-1 text-right">
                  {hasHsnSummary
                    ? hsnSummary!.reduce((acc, r) => acc.plus(r.cgstAmount || "0"), new Decimal(0)).gt(0)
                      ? `${formatInr(hsnSummary!.reduce((acc, r) => acc.plus(r.cgstAmount || "0"), new Decimal(0)).toFixed(2))} + ${formatInr(hsnSummary!.reduce((acc, r) => acc.plus(r.sgstAmount || "0"), new Decimal(0)).toFixed(2))}`
                      : "—"
                    : preview?.tax && new Decimal(preview.tax.cgst || "0").gt(0)
                      ? `${formatInr(preview.tax.cgst)} + ${formatInr(preview.tax.sgst)}`
                      : "—"}
                </TableCell>
                <TableCell className="py-1 text-right">
                  {hasHsnSummary
                    ? hsnSummary!.reduce((acc, r) => acc.plus(r.igstAmount || "0"), new Decimal(0)).gt(0)
                      ? formatInr(hsnSummary!.reduce((acc, r) => acc.plus(r.igstAmount || "0"), new Decimal(0)).toFixed(2))
                      : "—"
                    : preview?.tax && new Decimal(preview.tax.igst || "0").gt(0)
                      ? formatInr(preview.tax.igst)
                      : "—"}
                </TableCell>
                <TableCell className="py-1 text-right font-bold">
                  {formatInr(
                    hasHsnSummary
                      ? hsnSummary!.reduce((acc, r) => acc.plus(r.totalTax || "0"), new Decimal(0)).toFixed(2)
                      : preview?.tax
                        ? new Decimal(preview.tax.cgst || "0")
                            .plus(preview.tax.sgst || "0")
                            .plus(preview.tax.igst || "0")
                            .plus(preview.tax.cess || "0")
                            .toFixed(2)
                        : "0.00",
                  )}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}

      {/* 2. Middle Row: Notes & Terms (Left) + Bank Details & UPI QR (Right) */}
      <div className="grid gap-6 sm:grid-cols-2">
        {/* Left Column: Notes & Terms */}
        <div className="flex flex-col gap-4">
          {/* Notes */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-zinc-700">Notes</span>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Enter notes (optional)"
              rows={2}
              className="w-full resize-none rounded-md border border-slate-200 bg-transparent p-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Terms */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-zinc-700">Terms & Conditions</span>
            <textarea
              value={terms}
              onChange={(e) => onTermsChange(e.target.value)}
              placeholder="Enter terms and conditions. (Pro tip: FreshBooks invoices that include 'please' and 'thanks' get paid faster.)"
              rows={3}
              className="w-full resize-none rounded-md border border-slate-200 bg-transparent p-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Right Column: Bank Details & UPI QR */}
        {hasPaymentDetails ? (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex flex-col gap-1 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-zinc-700">
                Bank & Payment Details
              </span>
              <div className="mt-1 space-y-0.5 text-zinc-600">
                {bankName && (
                  <div>
                    <span className="text-zinc-500">Bank:</span>{" "}
                    <strong className="font-medium text-zinc-800">{bankName}</strong>
                  </div>
                )}
                {accountNumber && (
                  <div>
                    <span className="text-zinc-500">A/C No:</span>{" "}
                    <strong className="font-medium tabular-nums text-zinc-800">{accountNumber}</strong>
                  </div>
                )}
                {ifsc && (
                  <div>
                    <span className="text-zinc-500">IFSC:</span>{" "}
                    <strong className="font-medium tabular-nums text-zinc-800">{ifsc}</strong>
                  </div>
                )}
                {effectiveUpiId && (
                  <div>
                    <span className="text-zinc-500">UPI ID:</span>{" "}
                    <strong className="font-medium tabular-nums text-blue-700">{effectiveUpiId}</strong>
                  </div>
                )}
              </div>
              <span className="mt-1 text-[10px] text-zinc-500">
                Instant settlement via any UPI App (GPay / PhonePe / Paytm / BHIM)
              </span>
            </div>

            {/* Payment QR Frame */}
            {(hasUpi || hasDynamicPayLink) && (
              <div className="flex flex-col items-center gap-1 shrink-0">
                <div className="flex size-24 items-center justify-center rounded border border-slate-300 bg-white p-1 shadow-xs">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt={hasDynamicPayLink ? "Pay Online QR Code" : "UPI QR Code"}
                      className="size-full object-contain"
                    />
                  ) : (
                    <QrCodeIcon className="size-16 text-slate-400" />
                  )}
                </div>
                <span className="text-[9px] font-semibold uppercase tracking-tight text-zinc-500">
                  {hasDynamicPayLink ? "Scan to Pay Online" : "Scan to Pay via UPI"}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200/90 bg-slate-50/40 p-4 text-center text-zinc-400 voucher-no-print">
            <span className="text-[11px] font-medium text-zinc-600">No bank or UPI details configured</span>
            <span className="mt-0.5 text-[10px] text-zinc-400">
              Add your bank account &amp; UPI ID to display scan-to-pay QR on this document.
            </span>
            {onOpenBusinessProfile && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onOpenBusinessProfile}
                className="mt-2.5 inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-600 border border-slate-200 shadow-2xs hover:bg-slate-50 transition-colors"
              >
                <span>＋ Add bank / UPI</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* 3. Bottom Row: Signatory Declaration */}
      <div className="flex items-end justify-between pt-4 border-t border-slate-100">
        <div className="max-w-xs text-[10px] text-zinc-500">
          This is a computer generated invoice and does not require physical signature unless specified under special tax jurisdiction.
        </div>

        <div className="flex flex-col items-end gap-1 text-right">
          <span className="text-xs font-semibold text-zinc-800">
            For {effectiveCompanyName || "Business"}
          </span>

          {companyProfile.signatoryImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={companyProfile.signatoryImageUrl}
              alt="Authorised Signature"
              className="h-10 max-w-[130px] object-contain my-1"
            />
          ) : (
            <div className="my-1 flex h-10 items-center justify-end">
              {onOpenSignatureModal && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={onOpenSignatureModal}
                  className="voucher-no-print inline-flex items-center gap-1 rounded border border-dashed border-slate-300 bg-white/70 px-2 py-0.5 text-[10px] font-medium text-blue-600 hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
                >
                  <EditIcon className="size-2.5" />
                  <span>＋ Add signature</span>
                </Button>
              )}
            </div>
          )}

          <span className="border-t border-slate-400 pt-1 text-[11px] font-medium text-zinc-700">
            {companyProfile.signatoryName || "Authorised Signatory"}
          </span>
          <span className="text-[9px] text-zinc-400 uppercase tracking-wider">
            Authorised Signatory
          </span>
        </div>
      </div>
    </div>
  );
}
