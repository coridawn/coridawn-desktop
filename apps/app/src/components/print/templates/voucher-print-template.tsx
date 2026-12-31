"use client";

import * as React from "react";
import { getPrintPaperSpec, type PrintPaperId } from "@coridawn/ui/print";
import { Table } from "@coridawn/ui/components/ui/table";
import type {
  PrintSectionToggles,
  VoucherPrintTemplateId,
} from "@/lib/print/print-settings";
import { cn } from "@coridawn/ui/lib/utils";

export interface VoucherPrintLine {
  id: string;
  name: string;
  hsnSac?: string | null;
  qty: string;
  unit?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  baseUnit?: string | null;
  rate: string;
  discount?: string | null;
  taxable: string;
  gstRate?: string | null;
  taxAmount?: string | null;
  total: string;
}

export interface VoucherPrintHsnRow {
  hsnSac: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
}

export interface VoucherPrintData {
  documentTitle: string;
  voucherNumber: string;
  date: string;
  dueDate?: string | null;
  referenceNo?: string | null;
  ewayBillRef?: string | null;
  irn?: string | null;
  companyName: string;
  companyAddress?: string | null;
  companyGstin?: string | null;
  companyState?: string | null;
  partyName: string;
  partyAddress?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  isInterstate?: boolean;
  lines: VoucherPrintLine[];
  hsnSummary?: VoucherPrintHsnRow[];
  subtotal: string;
  discountTotal?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
  roundOff?: string;
  grandTotal: string;
  amountInWords?: string;
  bankName?: string | null;
  bankAccount?: string | null;
  bankIfsc?: string | null;
  upiId?: string | null;
  terms?: string | null;
  signatoryName?: string | null;
  qrSvgDataUrl?: string | null;
}

export interface VoucherPrintTemplateProps {
  data: VoucherPrintData;
  paperId: PrintPaperId;
  templateId?: VoucherPrintTemplateId;
  sections?: Partial<PrintSectionToggles>;
  className?: string;
}

function fmtMoney(v: string | null | undefined): string {
  const n = (v ?? "0").trim() || "0";
  return `₹${n}`;
}

/**
 * Pixel-perfect, zero-clipping print template for ALL voucher types across:
 * - A4 / A5 / Letter (`modern-chalkhill`, `gst-classic`, `compact-business`)
 * - Purpose-built Thermal POS (`thermal-80` = 48-col, `thermal-58` = 32-col with 2-row items)
 */
export function VoucherPrintTemplate({
  data,
  paperId,
  templateId = "modern-chalkhill",
  sections,
  className,
}: VoucherPrintTemplateProps) {
  const spec = getPrintPaperSpec(paperId);
  const isThermal =
    spec.isThermal ||
    templateId === "thermal-80" ||
    templateId === "thermal-58";
  const isCompact =
    templateId === "compact-business" ||
    paperId === "a5-portrait" ||
    paperId === "a5-landscape";
  const isClassic = templateId === "gst-classic";

  const showLogo = sections?.showLogo ?? true;
  const showBankAndQr = sections?.showBankAndQr ?? true;
  const showHsnSummary = sections?.showHsnSummary ?? true;
  const showSignature = sections?.showSignature ?? true;

  if (isThermal) {
    const is58 = spec.id === "thermal-58" || templateId === "thermal-58";
    return (
      <div
        data-print-root=""
        data-print-paper={spec.id}
        data-template-id={is58 ? "thermal-58" : "thermal-80"}
        className={cn(
          "cd-print-sheet bg-paper text-paper-foreground tabular-nums",
          is58 ? "text-[10px] leading-[1.3]" : "text-[11px] leading-[1.35]",
          className,
        )}
        style={{
          width: `${spec.widthMm}mm`,
          maxWidth: `${spec.widthMm}mm`,
          padding: `${spec.paddingMm.top}mm ${spec.paddingMm.right}mm ${spec.paddingMm.bottom}mm ${spec.paddingMm.left}mm`,
        }}
      >
        {/* Centered Header */}
        <div className="text-center pb-2 border-b border-dashed border-paper-foreground/60">
          <div
            className={cn(
              "font-bold tracking-tight",
              is58 ? "text-xs" : "text-sm",
            )}
          >
            {data.companyName}
          </div>
          {data.companyAddress && (
            <div className="break-words">{data.companyAddress}</div>
          )}
          {data.companyGstin && <div>GSTIN: {data.companyGstin}</div>}
          <div className="mt-1 font-semibold">{data.documentTitle}</div>
        </div>

        {/* Receipt Meta */}
        <div className="py-1.5 border-b border-dashed border-paper-foreground/60 space-y-0.5">
          <div className="flex justify-between gap-2">
            <span>No: {data.voucherNumber}</span>
            <span className="shrink-0">{data.date}</span>
          </div>
          <div className="break-words">Party: {data.partyName}</div>
          {data.partyGstin && <div>GSTIN: {data.partyGstin}</div>}
        </div>

        {/* Purpose-built 2-row thermal items (zero horizontal overflow) */}
        <div className="py-1.5 border-b border-dashed border-paper-foreground/60 space-y-1.5">
          <div className="flex justify-between font-semibold border-b border-paper-foreground/30 pb-0.5">
            <span>Item / Qty × Rate</span>
            <span>Amt</span>
          </div>
          {data.lines.map((line, i) => (
            <div key={line.id} className="print-keep-together">
              <div className="font-medium break-words">
                {i + 1}. {line.name}
              </div>
              <div className="flex justify-between gap-2 pl-2 text-paper-muted">
                <span className="min-w-0 break-words">
                  {line.qty} {line.unit ?? ""}
                  {line.baseQty &&
                    line.baseUnit &&
                    (line.unit ?? "").toLowerCase() !==
                      line.baseUnit.toLowerCase() && (
                      <span>
                        {" "}
                        ({line.baseQty} {line.baseUnit})
                      </span>
                    )}{" "}
                  × {line.rate}
                  {line.discount && line.discount !== "0.00"
                    ? ` (-${line.discount})`
                    : ""}
                </span>
                <span className="shrink-0 font-semibold text-paper-foreground">
                  {line.total}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="py-1.5 border-b border-dashed border-paper-foreground/60 space-y-0.5">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{fmtMoney(data.subtotal)}</span>
          </div>
          {data.discountTotal && data.discountTotal !== "0.00" && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{fmtMoney(data.discountTotal)}</span>
            </div>
          )}
          {data.cgst && data.cgst !== "0.00" && (
            <div className="flex justify-between">
              <span>CGST</span>
              <span>{fmtMoney(data.cgst)}</span>
            </div>
          )}
          {data.sgst && data.sgst !== "0.00" && (
            <div className="flex justify-between">
              <span>SGST</span>
              <span>{fmtMoney(data.sgst)}</span>
            </div>
          )}
          {data.igst && data.igst !== "0.00" && (
            <div className="flex justify-between">
              <span>IGST</span>
              <span>{fmtMoney(data.igst)}</span>
            </div>
          )}
          {data.roundOff && data.roundOff !== "0.00" && (
            <div className="flex justify-between">
              <span>Round off</span>
              <span>{fmtMoney(data.roundOff)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1 mt-1 border-t border-paper-foreground/50 font-bold text-xs">
            <span>GRAND TOTAL</span>
            <span>{fmtMoney(data.grandTotal)}</span>
          </div>
        </div>

        {/* Thermal QR (28mm x 28mm) */}
        {showBankAndQr && (data.qrSvgDataUrl || data.upiId) && (
          <div className="py-2 text-center border-b border-dashed border-paper-foreground/60 flex flex-col items-center gap-1">
            {data.qrSvgDataUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={data.qrSvgDataUrl}
                alt="UPI Payment QR"
                style={{ width: "28mm", height: "28mm" }}
              />
            )}
            <div className="text-[9px]">
              {data.upiId ? `UPI: ${data.upiId}` : "Scan to pay via UPI"}
            </div>
          </div>
        )}

        <div className="pt-2 text-center">
          <div>Thank you for your business!</div>
          <div className="text-[9px] text-paper-muted mt-0.5">
            Powered by Coridawn
          </div>
        </div>
      </div>
    );
  }

  // A4 / A5 / Letter Structured Sheet
  const monogram = data.companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div
      data-print-root=""
      data-print-paper={spec.id}
      data-template-id={templateId}
      className={cn(
        "cd-print-sheet bg-paper text-paper-foreground tabular-nums",
        isCompact ? "text-[10px] leading-[1.35]" : "text-[11px] leading-[1.4]",
        className,
      )}
      style={{
        width: `${spec.widthMm}mm`,
        maxWidth: `${spec.widthMm}mm`,
        minHeight: spec.heightMm ? `${spec.heightMm}mm` : undefined,
        padding: `${spec.paddingMm.top}mm ${spec.paddingMm.right}mm ${spec.paddingMm.bottom}mm ${spec.paddingMm.left}mm`,
      }}
    >
      {/* Accent Top Rule for Modern Chalkhill */}
      {!isClassic && (
        <div className="h-1 w-full bg-primary mb-3" aria-hidden="true" />
      )}

      {/* Header */}
      <div
        className={cn(
          "flex justify-between gap-4 pb-3",
          isClassic
            ? "border border-paper-foreground p-3 mb-3"
            : "border-b border-paper-border mb-4",
        )}
      >
        <div className="flex items-start gap-3 min-w-0">
          {showLogo && (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-paper-accent font-bold text-paper-foreground text-xs">
              {monogram || "CO"}
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            <h1
              className={cn(
                "font-bold text-paper-foreground",
                isCompact ? "text-sm" : "text-base",
              )}
            >
              {data.companyName}
            </h1>
            {data.companyAddress && (
              <p className="text-paper-muted break-words">
                {data.companyAddress}
              </p>
            )}
            <p className="text-paper-muted">
              {data.companyGstin ? `GSTIN: ${data.companyGstin}` : ""}
              {data.companyGstin && data.companyState ? " · " : ""}
              {data.companyState ?? ""}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0 space-y-0.5">
          <div
            className={cn(
              "font-bold text-primary",
              isCompact ? "text-xs" : "text-sm",
            )}
          >
            {data.documentTitle}
          </div>
          <div className="font-semibold">#{data.voucherNumber}</div>
          <div className="text-paper-muted">Date: {data.date}</div>
          {data.dueDate && (
            <div className="text-paper-muted">Due: {data.dueDate}</div>
          )}
          {data.referenceNo && (
            <div className="text-paper-muted">Ref: {data.referenceNo}</div>
          )}
        </div>
      </div>

      {/* Party & Supply Details */}
      <div
        className={cn(
          "grid grid-cols-2 gap-4 mb-4",
          isClassic && "border border-paper-foreground p-3",
        )}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[9px] font-semibold text-paper-muted">
            Bill To / Party
          </div>
          <div className="font-semibold text-paper-foreground break-words">
            {data.partyName}
          </div>
          {data.partyAddress && (
            <div className="text-paper-muted break-words">
              {data.partyAddress}
            </div>
          )}
          {data.partyGstin && <div>GSTIN: {data.partyGstin}</div>}
        </div>
        <div className="text-right space-y-0.5">
          <div className="text-[9px] font-semibold text-paper-muted">
            Tax &amp; Dispatch
          </div>
          {data.placeOfSupply && (
            <div>Place of Supply: {data.placeOfSupply}</div>
          )}
          <div>
            {data.isInterstate
              ? "Interstate (IGST)"
              : "Intra-state (CGST + SGST)"}
          </div>
          {data.ewayBillRef && <div>E-Way Bill: {data.ewayBillRef}</div>}
          {data.irn && (
            <div className="break-all text-[9px]">IRN: {data.irn}</div>
          )}
        </div>
      </div>

      {/* Line Items Table — Fixed Layout, Repeating Header, Zero Clipping */}
      <Table
        borderless
        data-print-table="lines"
        className={cn(
          "w-full border-collapse mb-4",
          isClassic && "border border-paper-foreground",
        )}
      >
        <thead>
          <tr
            className={cn(
              "text-left font-semibold",
              isClassic
                ? "bg-paper-accent border-b border-paper-foreground"
                : "border-b-2 border-paper-foreground/80",
            )}
          >
            <th className="py-1.5 px-1 w-[6%] text-center">#</th>
            <th className="py-1.5 px-1 w-[34%]">Item / Service</th>
            <th className="py-1.5 px-1 w-[11%]">HSN/SAC</th>
            <th className="py-1.5 px-1 w-[10%] text-right">Qty</th>
            <th className="py-1.5 px-1 w-[12%] text-right">Rate</th>
            <th className="py-1.5 px-1 w-[9%] text-right">GST</th>
            <th className="py-1.5 px-1 w-[18%] text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.lines.map((line, i) => (
            <tr
              key={line.id}
              className="border-b border-paper-border print-keep-together"
            >
              <td className="py-1.5 px-1 text-center text-paper-muted">
                {i + 1}
              </td>
              <td className="py-1.5 px-1 break-words font-medium">
                {line.name}
              </td>
              <td className="py-1.5 px-1 text-paper-muted">
                {line.hsnSac || "—"}
              </td>
              <td className="py-1.5 px-1 text-right">
                <div>
                  {line.qty} {line.unit ?? ""}
                </div>
                {line.baseQty &&
                  line.baseUnit &&
                  (line.unit ?? "").toLowerCase() !==
                    line.baseUnit.toLowerCase() && (
                    <div className="text-[9px] text-paper-muted">
                      (= {line.baseQty} {line.baseUnit})
                    </div>
                  )}
              </td>
              <td className="py-1.5 px-1 text-right">
                {line.rate}
                {line.unit ? (
                  <span className="text-[9px] text-paper-muted">
                    {" "}
                    /{line.unit}
                  </span>
                ) : null}
              </td>
              <td className="py-1.5 px-1 text-right">{line.gstRate ?? "0"}%</td>
              <td className="py-1.5 px-1 text-right font-semibold">
                {line.total}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      {/* Totals & Amount in Words */}
      <div className="grid grid-cols-12 gap-4 mb-4 print-keep-together">
        <div className="col-span-7 space-y-1">
          {data.amountInWords && (
            <>
              <div className="text-[9px] font-semibold text-paper-muted">
                Amount in Words
              </div>
              <div className="font-medium break-words">
                {data.amountInWords}
              </div>
            </>
          )}
        </div>
        <div className="col-span-5 space-y-1">
          <div className="flex justify-between">
            <span className="text-paper-muted">Subtotal</span>
            <span>{fmtMoney(data.subtotal)}</span>
          </div>
          {data.discountTotal && data.discountTotal !== "0.00" && (
            <div className="flex justify-between">
              <span className="text-paper-muted">Discount</span>
              <span>-{fmtMoney(data.discountTotal)}</span>
            </div>
          )}
          {data.cgst && data.cgst !== "0.00" && (
            <div className="flex justify-between">
              <span className="text-paper-muted">CGST</span>
              <span>{fmtMoney(data.cgst)}</span>
            </div>
          )}
          {data.sgst && data.sgst !== "0.00" && (
            <div className="flex justify-between">
              <span className="text-paper-muted">SGST</span>
              <span>{fmtMoney(data.sgst)}</span>
            </div>
          )}
          {data.igst && data.igst !== "0.00" && (
            <div className="flex justify-between">
              <span className="text-paper-muted">IGST</span>
              <span>{fmtMoney(data.igst)}</span>
            </div>
          )}
          {data.roundOff && data.roundOff !== "0.00" && (
            <div className="flex justify-between">
              <span className="text-paper-muted">Round off</span>
              <span>{fmtMoney(data.roundOff)}</span>
            </div>
          )}
          <div className="flex justify-between border-t-2 border-paper-foreground/80 pt-1 text-xs font-bold">
            <span>Total</span>
            <span>{fmtMoney(data.grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* HSN Summary */}
      {showHsnSummary && data.hsnSummary && data.hsnSummary.length > 0 && (
        <div className="mb-4 print-keep-together">
          <div className="text-[9px] font-semibold text-paper-muted mb-1">
            HSN / SAC Tax Summary
          </div>
          <Table
            borderless
            data-print-table="hsn"
            className="w-full border border-paper-border text-[10px]"
          >
            <thead>
              <tr className="bg-paper-accent border-b border-paper-border">
                <th className="py-1 px-1.5 text-left w-[20%]">HSN / SAC</th>
                <th className="py-1 px-1.5 text-right w-[20%]">Taxable</th>
                <th className="py-1 px-1.5 text-right w-[15%]">CGST</th>
                <th className="py-1 px-1.5 text-right w-[15%]">SGST</th>
                <th className="py-1 px-1.5 text-right w-[15%]">IGST</th>
                <th className="py-1 px-1.5 text-right w-[15%]">Total Tax</th>
              </tr>
            </thead>
            <tbody>
              {data.hsnSummary.map((row, idx) => (
                <tr
                  key={`${row.hsnSac}-${idx}`}
                  className="border-b border-paper-border/60"
                >
                  <td className="py-1 px-1.5">{row.hsnSac || "—"}</td>
                  <td className="py-1 px-1.5 text-right">{row.taxable}</td>
                  <td className="py-1 px-1.5 text-right">{row.cgst}</td>
                  <td className="py-1 px-1.5 text-right">{row.sgst}</td>
                  <td className="py-1 px-1.5 text-right">{row.igst}</td>
                  <td className="py-1 px-1.5 text-right font-medium">
                    {row.totalTax}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {/* Footer: Bank/QR + Terms + Signatory */}
      <div className="grid grid-cols-12 gap-4 pt-3 border-t border-paper-border print-keep-together">
        <div className="col-span-7 space-y-2">
          {showBankAndQr &&
            (data.bankName || data.upiId || data.qrSvgDataUrl) && (
              <div className="flex items-start gap-3">
                {data.qrSvgDataUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={data.qrSvgDataUrl}
                    alt="UPI QR"
                    className="size-16 shrink-0"
                  />
                )}
                <div className="space-y-0.5 text-[10px]">
                  <div className="font-semibold">Bank &amp; UPI Details</div>
                  {data.bankName && <div>{data.bankName}</div>}
                  {data.bankAccount && <div>A/c: {data.bankAccount}</div>}
                  {data.bankIfsc && <div>IFSC: {data.bankIfsc}</div>}
                  {data.upiId && <div>UPI: {data.upiId}</div>}
                </div>
              </div>
            )}
          {data.terms && (
            <div className="text-[9px] text-paper-muted break-words">
              <strong className="text-paper-foreground">Terms: </strong>
              {data.terms}
            </div>
          )}
        </div>
        {showSignature && (
          <div className="col-span-5 text-right flex flex-col justify-between min-h-20">
            <div className="text-[10px] text-paper-muted">
              For {data.companyName}
            </div>
            <div className="border-t border-paper-border pt-1 font-semibold text-[10px]">
              {data.signatoryName || "Authorised Signatory"}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
