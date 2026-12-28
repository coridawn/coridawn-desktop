import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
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
  ChevronLeftIcon,
  DownloadIcon,
} from "@coridawn/ui/components/ui/icons";
import { PrintTriggerButton } from "@/components/print/print-trigger-button";
import { VoucherSlipPrint } from "@/components/print/voucher-slip-print";
import { resolveTenant } from "@/lib/tenant-context";
import { loadVoucherDocumentViewModel } from "@/lib/vouchers/document-viewmodel";

export const metadata: Metadata = {
  title: "Print Document — Coridawn",
};

interface PrintPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string }>;
}

export default async function VoucherPrintPage({
  params,
  searchParams,
}: PrintPageProps) {
  const { id } = await params;
  const { format: rawFormat } = await searchParams;

  const tenantRes = await resolveTenant();
  if (!tenantRes.ok) notFound();
  const { tenant } = tenantRes;

  const vm = await loadVoucherDocumentViewModel({
    companyId: tenant.companyId,
    userId: tenant.userId,
    voucherId: id,
  });

  if (!vm) notFound();

  const isNonItemAccountingVoucher =
    vm.voucherType === "receipt" ||
    vm.voucherType === "payment" ||
    vm.voucherType === "contra" ||
    vm.voucherType === "journal";
  const defaultFormat =
    vm.voucherType === "delivery_note"
      ? "challan"
      : isNonItemAccountingVoucher
        ? "voucher"
        : "tax-invoice";
  const format =
    rawFormat === "thermal" ? "thermal-80" : (rawFormat ?? defaultFormat);

  const docNumberLabel =
    vm.voucherType === "credit_note"
      ? "Credit Note No:"
      : vm.voucherType === "debit_note"
        ? "Debit Note No:"
        : vm.voucherType === "purchase"
          ? "Bill No:"
          : "Invoice No:";

  const hasDiscount = !new Decimal(vm.totals.discountTotal).isZero();
  const hasCgst = !new Decimal(vm.totals.cgstTotal).isZero();
  const hasSgst = !new Decimal(vm.totals.sgstTotal).isZero();
  const hasIgst = !new Decimal(vm.totals.igstTotal).isZero();
  const hasCess = !new Decimal(vm.totals.cessTotal).isZero();
  const roundOffDec = new Decimal(vm.totals.roundOff);
  const hasRoundOff = !roundOffDec.isZero();

  return (
    <div className="min-h-screen bg-muted p-4 font-sans text-foreground print:bg-white print:p-0">
      {/* Print Controls Bar - Hidden on print */}
      <div
        data-print-hide
        className="mx-auto mb-6 flex max-w-4xl items-center justify-between rounded-lg bg-card p-3 shadow-xs print:hidden"
      >
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href={`/vouchers/${id}`} />}
          >
            <ChevronLeftIcon aria-hidden className="mr-1.5 size-4" />
            Back to entry
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex flex-wrap items-center gap-1">
            <Link
              href={`/vouchers/${id}/print?format=tax-invoice`}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                format === "tax-invoice"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Tax Invoice (A4)
            </Link>
            <Link
              href={`/vouchers/${id}/print?format=voucher`}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                format === "voucher"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Voucher Slip
            </Link>
            <Link
              href={`/vouchers/${id}/print?format=thermal-80`}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                format === "thermal-80"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Thermal 80mm
            </Link>
            <Link
              href={`/vouchers/${id}/print?format=thermal-58`}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                format === "thermal-58"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Thermal 58mm
            </Link>
            <Link
              href={`/vouchers/${id}/print?format=challan`}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                format === "challan"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Delivery Challan
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            render={
              <a
                href={`/api/vouchers/${id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
          >
            <DownloadIcon aria-hidden className="mr-1.5 size-4" />
            Download PDF
          </Button>
          <PrintTriggerButton className="h-9" primaryCta />
        </div>
      </div>

      {/* FORMAT 1: TAX INVOICE (A4) */}
      {format === "tax-invoice" && (
        <article
          data-print-root
          data-print-paper="a4-portrait"
          className="mx-auto max-w-[210mm] bg-white text-stone-900 p-8 shadow-xs print:max-w-none print:p-0 print:shadow-none"
        >
          {/* Header */}
          <div className="border-b-2 border-stone-900 pb-4">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                {vm.company.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={vm.company.logoUrl}
                    alt={vm.company.legalName}
                    className="size-12 object-contain shrink-0"
                  />
                )}
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-stone-900 uppercase">
                    {vm.company.legalName}
                  </h1>
                  {vm.company.addressLine && (
                    <p className="mt-1 text-xs text-stone-600">
                      {vm.company.addressLine}
                    </p>
                  )}
                  {vm.company.contactLine && (
                    <p className="text-xs text-stone-600">
                      {vm.company.contactLine}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-semibold text-stone-800">
                    {vm.company.gstin ? `GSTIN: ${vm.company.gstin} · ` : ""}
                    State: {vm.company.stateLabel}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="inline-block rounded border border-stone-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                  {vm.documentTitle}
                </div>
                <div className="mt-2 text-xs">
                  <span className="text-stone-500">{docNumberLabel}</span>{" "}
                  <span className="font-bold tabular-nums">
                    {vm.voucherNumber}
                  </span>
                </div>
                {vm.referenceNo && (
                  <div className="text-xs">
                    <span className="text-stone-500">Original Ref:</span>{" "}
                    <span className="font-semibold">{vm.referenceNo}</span>
                  </div>
                )}
                <div className="text-xs">
                  <span className="text-stone-500">Date:</span>{" "}
                  <span className="font-semibold tabular-nums">{vm.date}</span>
                </div>
                <div className="text-xs">
                  <span className="text-stone-500">Place of Supply:</span>{" "}
                  <span className="font-semibold">{vm.placeOfSupplyLabel}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Billed To / Shipped To */}
          <div className="grid grid-cols-2 gap-4 border-b border-stone-300 py-3 text-xs">
            <div className="pr-4">
              <span className="font-bold uppercase tracking-wider text-stone-500">
                Billed To
              </span>
              <p
                className="mt-1 font-semibold text-sm text-stone-900"
                data-testid="print-billed-to-party"
              >
                {vm.party.name}
              </p>
              {vm.party.address && (
                <p className="text-stone-600">{vm.party.address}</p>
              )}
              {vm.party.gstin && (
                <p className="mt-1 font-medium tabular-nums">
                  GSTIN: {vm.party.gstin}
                </p>
              )}
              <p className="text-stone-600">State: {vm.party.stateLabel}</p>
            </div>
            <div className="border-l border-stone-200 pl-4">
              <span className="font-bold uppercase tracking-wider text-stone-500">
                Shipped To
              </span>
              <p className="mt-1 font-semibold text-sm text-stone-900">
                {vm.party.name}
              </p>
              <p className="text-stone-600">
                {vm.party.address || vm.party.stateLabel}
              </p>
              <p className="mt-1 text-stone-600">Reverse Charge: No</p>
            </div>
          </div>

          {/* Items Table */}
          <div className="py-4">
            <Table className="w-full text-left text-xs">
              <TableHeader className="border-y-2 border-stone-900 bg-stone-50 font-bold uppercase tracking-wider">
                <TableRow>
                  <TableHead className="py-2 pr-2">#</TableHead>
                  <TableHead className="py-2 pr-4">
                    Item &amp; Description
                  </TableHead>
                  <TableHead className="py-2 pr-4 text-center">
                    HSN/SAC
                  </TableHead>
                  <TableHead className="py-2 pr-4 text-right">Qty</TableHead>
                  <TableHead className="py-2 pr-4 text-right">Rate</TableHead>
                  <TableHead className="py-2 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-stone-200">
                {vm.items.map((line, idx) => (
                  <TableRow key={line.id} className="break-inside-avoid">
                    <TableCell className="py-2 pr-2 tabular-nums text-stone-500">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="py-2 pr-4 font-medium">
                      <div>{line.description}</div>
                      {(line.batchName ||
                        line.manufacturingDate ||
                        line.expiryDate ||
                        line.godownName) && (
                        <div className="mt-0.5 text-xs font-normal text-stone-600 tabular-nums">
                          {[
                            line.godownName
                              ? `Godown: ${line.godownName}`
                              : null,
                            line.batchName ? `Batch: ${line.batchName}` : null,
                            line.manufacturingDate
                              ? `Mfg: ${line.manufacturingDate}`
                              : null,
                            line.expiryDate ? `Exp: ${line.expiryDate}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-center tabular-nums text-stone-600">
                      {line.hsnSac ?? "—"}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      <div>
                        {line.quantity} {line.unit}
                      </div>
                      {line.conversionFactor &&
                        line.baseQty &&
                        line.baseUnit &&
                        line.unit.toLowerCase() !==
                          line.baseUnit.toLowerCase() && (
                          <div className="text-[11px] text-stone-500">
                            (= {line.baseQty} {line.baseUnit})
                          </div>
                        )}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      {formatINR(line.rate, { symbol: false })}
                      {line.unit ? (
                        <span className="text-[11px] text-stone-500">
                          {" "}
                          / {line.unit}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-2 text-right font-medium tabular-nums">
                      {formatINR(line.taxableAmount, { symbol: false })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Tax & Total Summary — driven strictly by unified tax engine / voucher ledgers */}
          <div className="mt-2 grid grid-cols-2 gap-6 border-t-2 border-stone-900 pt-4 text-xs">
            <div>
              <span className="font-bold uppercase tracking-wider text-stone-500">
                Amount Chargeable (in words)
              </span>
              <p className="mt-1 font-semibold capitalize text-stone-900">
                {vm.totals.amountInWords}
              </p>

              {(vm.company.bankName ||
                vm.company.bankAccountNumber ||
                vm.company.defaultTerms) && (
                <div className="mt-4 rounded bg-stone-50 p-2.5 text-stone-700 space-y-1">
                  {vm.company.bankName && (
                    <p>
                      <span className="font-semibold">Bank:</span>{" "}
                      {vm.company.bankName}
                      {vm.company.bankAccountNumber
                        ? ` · A/c: ${vm.company.bankAccountNumber}`
                        : ""}
                      {vm.company.bankIfsc
                        ? ` · IFSC: ${vm.company.bankIfsc}`
                        : ""}
                    </p>
                  )}
                  {vm.company.defaultTerms && (
                    <p className="text-stone-600">{vm.company.defaultTerms}</p>
                  )}
                </div>
              )}
            </div>

            <div
              className="flex flex-col gap-1.5 text-xs"
              data-testid="print-tax-totals"
            >
              <div className="flex justify-between py-0.5">
                <span className="text-stone-600">Taxable Amount:</span>
                <span
                  className="font-medium tabular-nums"
                  data-testid="print-taxable-amount"
                >
                  {formatINR(vm.totals.taxableAmount, { symbol: true })}
                </span>
              </div>
              {hasDiscount && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>Discount:</span>
                  <span className="tabular-nums">
                    -{formatINR(vm.totals.discountTotal, { symbol: true })}
                  </span>
                </div>
              )}
              {hasCgst && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>CGST:</span>
                  <span
                    className="tabular-nums"
                    data-testid="print-cgst-amount"
                  >
                    {formatINR(vm.totals.cgstTotal, { symbol: true })}
                  </span>
                </div>
              )}
              {hasSgst && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>SGST / UTGST:</span>
                  <span
                    className="tabular-nums"
                    data-testid="print-sgst-amount"
                  >
                    {formatINR(vm.totals.sgstTotal, { symbol: true })}
                  </span>
                </div>
              )}
              {hasIgst && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>IGST:</span>
                  <span
                    className="tabular-nums"
                    data-testid="print-igst-amount"
                  >
                    {formatINR(vm.totals.igstTotal, { symbol: true })}
                  </span>
                </div>
              )}
              {hasCess && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>Cess:</span>
                  <span className="tabular-nums">
                    {formatINR(vm.totals.cessTotal, { symbol: true })}
                  </span>
                </div>
              )}
              {hasRoundOff && (
                <div className="flex justify-between py-0.5 text-stone-600">
                  <span>Round Off:</span>
                  <span className="tabular-nums" data-testid="print-round-off">
                    {roundOffDec.isPositive() ? "+" : "-"}
                    {formatINR(roundOffDec.abs(), { symbol: true })}
                  </span>
                </div>
              )}
              <div className="mt-1 flex justify-between border-y border-stone-900 py-2 text-sm font-bold text-stone-900">
                <span>Grand Total:</span>
                <span className="tabular-nums" data-testid="print-grand-total">
                  {formatINR(vm.totals.grandTotal, { symbol: true })}
                </span>
              </div>
            </div>
          </div>

          {/* Real UPI QR (only when valid UPI ID exists & balance > 0) & Signatory */}
          <div
            data-print-keep
            className="mt-8 flex items-end justify-between border-t border-stone-300 pt-4 text-xs"
          >
            <div>
              {vm.showUpiQr && vm.upiQrDataUrl ? (
                <div
                  className="flex items-center gap-3"
                  data-testid="print-upi-qr-block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={vm.upiQrDataUrl}
                    alt={`UPI payment QR for ${vm.voucherNumber}`}
                    className="size-20 rounded border border-stone-300 bg-white object-contain"
                  />
                  <div className="text-xs text-stone-600">
                    <p className="font-semibold text-stone-900">
                      Scan to pay via UPI
                    </p>
                    {vm.company.upiId && <p>VPA: {vm.company.upiId}</p>}
                    <p className="tabular-nums">
                      Amount:{" "}
                      {formatINR(vm.totals.outstandingAmount, { symbol: true })}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="text-right">
              <p className="font-semibold text-stone-900">
                For {vm.company.legalName}
              </p>
              {vm.showSignatoryImage && vm.company.signatoryImageUrl ? (
                <div className="mt-2 flex justify-end">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={vm.company.signatoryImageUrl}
                    alt="Authorised signatory"
                    className="h-12 max-w-40 object-contain"
                  />
                </div>
              ) : (
                <div className="mt-10" />
              )}
              <div className="w-44 border-t border-stone-400 pt-1 text-xs text-stone-600 ml-auto">
                Authorised Signatory
              </div>
              {vm.showComputerGeneratedNote && (
                <p className="mt-2 text-xs text-stone-500">
                  Computer-generated e-Invoice document.
                </p>
              )}
            </div>
          </div>
        </article>
      )}

      {/* FORMAT 2: THERMAL 80MM / 58MM */}
      {(format === "thermal-80" || format === "thermal-58") && (
        <article
          data-print-root
          data-print-paper={
            format === "thermal-58" ? "thermal-58" : "thermal-80"
          }
          className={`mx-auto ${
            format === "thermal-58"
              ? "w-[58mm] max-w-[58mm] p-2.5"
              : "w-[80mm] max-w-[80mm] p-4"
          } bg-white text-stone-900 tabular-nums text-xs leading-tight shadow-xs print:p-0 print:shadow-none`}
        >
          <div className="text-center">
            <p className="text-sm font-bold uppercase">
              {vm.company.legalName}
            </p>
            {vm.company.addressLine && (
              <p className="text-xs">{vm.company.addressLine}</p>
            )}
            {vm.company.gstin && (
              <p className="text-xs">GSTIN: {vm.company.gstin}</p>
            )}
            {vm.company.contactLine && (
              <p className="text-xs">{vm.company.contactLine}</p>
            )}
            <p className="my-1 border-y border-solid border-stone-400 py-0.5 text-xs font-bold">
              {vm.documentTitle.toUpperCase()}
            </p>
          </div>

          <div className="my-1.5 flex justify-between text-xs">
            <span>Bill: {vm.voucherNumber}</span>
            <span>Date: {vm.date}</span>
          </div>
          <div className="text-xs">
            Customer: <span className="font-semibold">{vm.party.name}</span>
          </div>

          <div className="my-2 border-t border-stone-900 pt-1">
            <div className="flex justify-between font-bold">
              <span>Item</span>
              <span>Qty x Rate = Amt</span>
            </div>
            <div className="divide-y divide-solid divide-stone-300 pt-1">
              {vm.items.map((line) => (
                <div key={line.id} className="py-1">
                  <div>{line.description}</div>
                  <div className="flex justify-between text-stone-600">
                    <span>
                      {line.quantity} {line.unit}
                      {line.conversionFactor &&
                        line.baseQty &&
                        line.baseUnit &&
                        line.unit.toLowerCase() !==
                          line.baseUnit.toLowerCase() && (
                          <span> ({line.baseQty} {line.baseUnit})</span>
                        )}{" "}
                      x {formatINR(line.rate, { symbol: false })}
                    </span>
                    <span className="font-semibold text-stone-900">
                      {formatINR(line.taxableAmount, { symbol: false })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-stone-900 pt-1.5 text-xs space-y-0.5">
            <div className="flex justify-between">
              <span>Taxable:</span>
              <span>{formatINR(vm.totals.taxableAmount)}</span>
            </div>
            {hasCgst && (
              <div className="flex justify-between text-stone-600">
                <span>CGST:</span>
                <span>{formatINR(vm.totals.cgstTotal)}</span>
              </div>
            )}
            {hasSgst && (
              <div className="flex justify-between text-stone-600">
                <span>SGST:</span>
                <span>{formatINR(vm.totals.sgstTotal)}</span>
              </div>
            )}
            {hasIgst && (
              <div className="flex justify-between text-stone-600">
                <span>IGST:</span>
                <span>{formatINR(vm.totals.igstTotal)}</span>
              </div>
            )}
            {hasRoundOff && (
              <div className="flex justify-between text-stone-600">
                <span>Round Off:</span>
                <span>
                  {roundOffDec.isPositive() ? "+" : "-"}
                  {formatINR(roundOffDec.abs())}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-stone-400 pt-1 font-bold text-sm">
              <span>NET TOTAL:</span>
              <span>{formatINR(vm.totals.grandTotal)}</span>
            </div>
            <p className="mt-1 text-xs text-stone-600">
              {vm.totals.amountInWords}
            </p>
          </div>

          {vm.showUpiQr && vm.upiQrDataUrl && (
            <div className="mt-3 flex flex-col items-center gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={vm.upiQrDataUrl}
                alt="UPI QR"
                className="size-24 object-contain"
              />
              <span className="text-xs text-stone-600">{vm.company.upiId}</span>
            </div>
          )}

          <div className="mt-4 text-center text-xs">
            <p className="border-t border-solid border-stone-400 pt-2">
              Thank you!
            </p>
          </div>
        </article>
      )}

      {/* FORMAT 3: DELIVERY CHALLAN */}
      {format === "challan" && (
        <article
          data-print-root
          data-print-paper="a4-portrait"
          className="mx-auto max-w-[210mm] bg-white text-stone-900 p-8 shadow-xs print:max-w-none print:p-0 print:shadow-none"
        >
          <div className="border-b-2 border-stone-900 pb-4">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold uppercase text-stone-900">
                  {vm.company.legalName}
                </h1>
                {vm.company.addressLine && (
                  <p className="mt-1 text-xs text-stone-600">
                    {vm.company.addressLine}
                  </p>
                )}
                {vm.company.gstin && (
                  <p className="text-xs text-stone-600">
                    GSTIN: {vm.company.gstin}
                  </p>
                )}
              </div>
              <div className="text-right">
                <div className="inline-block rounded border border-stone-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                  Delivery Challan
                </div>
                <div className="mt-2 text-xs">
                  <span className="text-stone-500">Challan No:</span>{" "}
                  <span className="font-bold">DC/{vm.voucherNumber}</span>
                </div>
                <div className="text-xs">
                  <span className="text-stone-500">Date:</span>{" "}
                  <span className="font-semibold">{vm.date}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-b border-stone-300 py-3 text-xs">
            <div>
              <span className="font-bold uppercase tracking-wider text-stone-500">
                Consignee / Deliver To
              </span>
              <p className="mt-1 font-semibold text-sm text-stone-900">
                {vm.party.name}
              </p>
              <p className="text-stone-600">
                {vm.party.address || vm.party.stateLabel}
              </p>
            </div>
            <div className="border-l border-stone-200 pl-4">
              <span className="font-bold uppercase tracking-wider text-stone-500">
                Transport Details
              </span>
              <p className="mt-1 text-stone-700">Mode of Transport: Road</p>
              <p className="text-stone-700">
                Narration: {vm.narration || "Standard dispatch"}
              </p>
            </div>
          </div>

          <div className="py-4">
            <Table className="w-full text-left text-xs">
              <TableHeader className="border-y-2 border-stone-900 bg-stone-50 font-bold uppercase tracking-wider">
                <TableRow>
                  <TableHead className="py-2 pr-2">#</TableHead>
                  <TableHead className="py-2 pr-4">
                    Description of Goods
                  </TableHead>
                  <TableHead className="py-2 pr-4 text-center">
                    HSN/SAC
                  </TableHead>
                  <TableHead className="py-2 text-right">
                    Quantity Dispatched
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-stone-200">
                {vm.items.map((line, idx) => (
                  <TableRow key={line.id} className="break-inside-avoid">
                    <TableCell className="py-2 pr-2 tabular-nums text-stone-500">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="py-2 pr-4 font-medium">
                      <div>{line.description}</div>
                      {(line.batchName ||
                        line.manufacturingDate ||
                        line.expiryDate ||
                        line.godownName) && (
                        <div className="mt-0.5 text-xs font-normal text-stone-600 tabular-nums">
                          {[
                            line.godownName
                              ? `Godown: ${line.godownName}`
                              : null,
                            line.batchName ? `Batch: ${line.batchName}` : null,
                            line.manufacturingDate
                              ? `Mfg: ${line.manufacturingDate}`
                              : null,
                            line.expiryDate ? `Exp: ${line.expiryDate}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-center tabular-nums text-stone-600">
                      {line.hsnSac ?? "—"}
                    </TableCell>
                    <TableCell className="py-2 text-right font-semibold tabular-nums">
                      <div>
                        {line.quantity} {line.unit}
                      </div>
                      {line.conversionFactor &&
                        line.baseQty &&
                        line.baseUnit &&
                        line.unit.toLowerCase() !==
                          line.baseUnit.toLowerCase() && (
                          <div className="text-[11px] font-normal text-stone-500">
                            (= {line.baseQty} {line.baseUnit})
                          </div>
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-8 border-t border-stone-300 pt-6 text-xs">
            <div>
              <p className="font-semibold text-stone-900">
                Receiver&apos;s Signature
              </p>
              <div className="mt-10 border-t border-stone-400 pt-1 text-xs text-stone-600">
                Received goods in good condition
              </div>
            </div>
            <div className="text-right">
              <p className="font-semibold text-stone-900">
                For {vm.company.legalName}
              </p>
              <div className="mt-10 border-t border-stone-400 pt-1 text-xs text-stone-600">
                Authorised Signatory
              </div>
            </div>
          </div>
        </article>
      )}

      {/* FORMAT 4: ACCOUNTING VOUCHER SLIP (Payment / Receipt / Contra / Journal) */}
      {format === "voucher" && (
        <VoucherSlipPrint
          company={vm.company}
          documentTitle={vm.voucherTypeName || vm.documentTitle}
          voucherNumber={vm.voucherNumber}
          date={vm.date}
          partyName={vm.party.accountId ? vm.party.name : null}
          reference={vm.referenceNo}
          narration={vm.narration}
          customFields={vm.customFields}
          totalAmount={vm.totals.grandTotal}
          amountInWords={vm.totals.amountInWords}
          lines={vm.ledgerLines}
        />
      )}
    </div>
  );
}
