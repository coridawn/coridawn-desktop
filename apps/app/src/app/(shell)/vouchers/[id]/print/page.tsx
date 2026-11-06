import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { amountToWordsINR, formatINR, formatNumber } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  PrinterIcon,
  ChevronLeftIcon,
  QrCodeIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  getVoucherByIdAction,
  getAccountsForVoucherAction,
  getInventoryMastersAction,
} from "../../actions";
import { resolveTenant } from "@/lib/tenant-context";
import { getEInvoicePanelAction } from "../../../gst/actions";

export const metadata: Metadata = {
  title: "Print Document — Indisoftpro",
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
  const { format = "tax-invoice" } = await searchParams;

  const [voucherRes, accRes, invRes, tenantRes, _panelRes] = await Promise.all([
    getVoucherByIdAction(id),
    getAccountsForVoucherAction(),
    getInventoryMastersAction(),
    resolveTenant(),
    getEInvoicePanelAction(id).catch(() => null),
  ]);

  if (!voucherRes.ok) notFound();

  const { voucher, lines, stockLines } = voucherRes.data;
  const accounts = accRes.ok ? accRes.data : [];
  const stockItems = invRes.ok ? invRes.data.stockItems : [];
  const _godowns = invRes.ok ? invRes.data.godowns : [];
  const tenant = tenantRes.ok ? tenantRes.tenant : null;
  const companyName = tenant?.companyName ?? "Demo Traders Pvt Ltd";

  // Identify party
  const partyLine = lines.find((l) => l.isParty) || lines[0];
  const partyAccount = accounts.find((a) => a.id === partyLine?.accountId);
  const partyName =
    partyLine?.ledgerName ?? partyAccount?.name ?? "Cash Customer";

  // Calculate totals
  const totalAmount = new Decimal(voucher.totalAmount ?? "0");
  const taxLines = lines.filter((l) => {
    const name =
      l.ledgerName ?? accounts.find((a) => a.id === l.accountId)?.name ?? "";
    return name.toLowerCase().includes("gst");
  });

  const isInterState = taxLines.some((l) => {
    const name =
      l.ledgerName ?? accounts.find((a) => a.id === l.accountId)?.name ?? "";
    return name.toLowerCase().includes("igst");
  });

  const voucherNumber = voucher.voucherNumber;

  return (
    <div className="min-h-screen bg-neutral-100 p-4 font-sans text-neutral-900 print:bg-white print:p-0">
      {/* Print Controls Bar - Hidden on print */}
      <div className="mx-auto mb-6 flex max-w-4xl items-center justify-between rounded-lg border bg-card p-3 shadow-(--p-shadow-100) print:hidden">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            render={<Link href={`/vouchers/${id}`} />}
          >
            <ChevronLeftIcon aria-hidden className="mr-1.5 size-4" />
            Back to entry
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-1">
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
        <div>
          <Button
            className="h-9"
            data-primary-cta
            onClick={undefined}
            size="sm"
            render={<a href="javascript:window.print()" />}
          >
            <PrinterIcon aria-hidden className="mr-1.5 size-4" />
            Print document
          </Button>
        </div>
      </div>

      {/* FORMAT 1: TAX INVOICE (A4) */}
      {format === "tax-invoice" && (
        <article className="mx-auto max-w-[210mm] border border-neutral-300 bg-white p-8 shadow-(--p-shadow-100) print:max-w-none print:border-none print:p-0 print:shadow-none">
          {/* Header */}
          <div className="border-b-2 border-neutral-900 pb-4">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900 uppercase">
                  {companyName}
                </h1>
                <p className="mt-1 text-xs text-neutral-600">
                  Shop 4, Market Yard, Pune, Maharashtra 411037
                </p>
                <p className="text-xs text-neutral-600">
                  Phone: +91 98200 12345 · Email: accounts@demotraders.in
                </p>
                <p className="mt-1 text-xs font-semibold text-neutral-800">
                  GSTIN: 27AABCU9603R1ZM · State: Maharashtra (27)
                </p>
              </div>
              <div className="text-right">
                <div className="inline-block rounded border border-neutral-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                  Tax Invoice
                </div>
                <div className="mt-2 text-xs">
                  <span className="text-neutral-500">Invoice No:</span>{" "}
                  <span className="font-bold">{voucherNumber}</span>
                </div>
                <div className="text-xs">
                  <span className="text-neutral-500">Date:</span>{" "}
                  <span className="font-semibold">{voucher.date}</span>
                </div>
                <div className="text-xs">
                  <span className="text-neutral-500">Place of Supply:</span>{" "}
                  <span className="font-semibold">
                    {isInterState ? "Out of State" : "Maharashtra (27)"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Billed To / Shipped To */}
          <div className="grid grid-cols-2 gap-4 border-b border-neutral-300 py-3 text-xs">
            <div className="pr-4">
              <span className="font-bold uppercase tracking-wider text-neutral-500">
                Billed To
              </span>
              <p className="mt-1 font-semibold text-sm text-neutral-900">
                {partyName}
              </p>
              <p className="text-neutral-600">
                Commercial Complex, Station Road, Pune
              </p>
              <p className="mt-1 font-medium">GSTIN: 27AADCB2230M1ZT</p>
              <p className="text-neutral-600">State: Maharashtra (27)</p>
            </div>
            <div className="border-l border-neutral-200 pl-4">
              <span className="font-bold uppercase tracking-wider text-neutral-500">
                Shipped To
              </span>
              <p className="mt-1 font-semibold text-sm text-neutral-900">
                {partyName}
              </p>
              <p className="text-neutral-600">
                Godown 2, Transport Nagar, Pune
              </p>
              <p className="mt-1 text-neutral-600">Reverse Charge: No</p>
            </div>
          </div>

          {/* Items Table */}
          <div className="py-4">
            <Table className="w-full text-left text-xs">
              <TableHeader className="border-y-2 border-neutral-900 bg-neutral-50 font-bold uppercase tracking-wider">
                <TableRow>
                  <TableHead className="py-2 pr-2">#</TableHead>
                  <TableHead className="py-2 pr-4">
                    Item & Description
                  </TableHead>
                  <TableHead className="py-2 pr-4 text-center">
                    HSN/SAC
                  </TableHead>
                  <TableHead className="py-2 pr-4 text-right">Qty</TableHead>
                  <TableHead className="py-2 pr-4 text-right">Rate</TableHead>
                  <TableHead className="py-2 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-neutral-200">
                {stockLines.length > 0 ? (
                  stockLines.map((line, idx) => {
                    const item = stockItems.find(
                      (i) => i.id === line.stockItemId,
                    );
                    return (
                      <TableRow key={line.id} className="break-inside-avoid">
                        <TableCell className="py-2 pr-2 tabular-nums text-neutral-500">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="py-2 pr-4 font-medium">
                          {item?.name ?? "Stock item"}
                          <div className="text-2xs text-neutral-500">
                            Standard packaging
                          </div>
                        </TableCell>
                        <TableCell className="py-2 pr-4 text-center tabular-nums text-neutral-600">
                          {item?.hsnSac ?? "8471"}
                        </TableCell>
                        <TableCell className="py-2 pr-4 text-right tabular-nums">
                          {formatNumber(line.quantity)}{" "}
                          {item?.baseUnit ?? "pcs"}
                        </TableCell>
                        <TableCell className="py-2 pr-4 text-right tabular-nums">
                          {formatINR(line.rate, { symbol: false })}
                        </TableCell>
                        <TableCell className="py-2 text-right font-medium tabular-nums">
                          {formatINR(line.amount, { symbol: false })}
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow className="break-inside-avoid">
                    <TableCell className="py-2 pr-2 tabular-nums text-neutral-500">
                      1
                    </TableCell>
                    <TableCell className="py-2 pr-4 font-medium">
                      Accounting entry service
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-center tabular-nums text-neutral-600">
                      9983
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      1 pcs
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-right tabular-nums">
                      {formatINR(totalAmount, { symbol: false })}
                    </TableCell>
                    <TableCell className="py-2 text-right font-medium tabular-nums">
                      {formatINR(totalAmount, { symbol: false })}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {/* Tax Breakdown & Totals */}
          <div className="border-t-2 border-neutral-900 pt-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-2xs font-bold uppercase tracking-wider text-neutral-500">
                  Amount in Words
                </span>
                <p className="mt-0.5 text-xs font-semibold text-neutral-800">
                  {amountToWordsINR(totalAmount)}
                </p>

                {/* Bank Account info */}
                <div className="mt-4 rounded border border-neutral-200 bg-neutral-50 p-2.5 text-2xs">
                  <span className="font-bold uppercase tracking-wider text-neutral-600">
                    Bank Details for NEFT / RTGS
                  </span>
                  <div className="mt-1 grid grid-cols-2 gap-1 text-neutral-700">
                    <div>Bank: HDFC Bank Ltd</div>
                    <div>A/C No: 50200012345678</div>
                    <div>IFSC: HDFC0000123</div>
                    <div>Branch: Market Yard, Pune</div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-neutral-600">Taxable Amount:</span>
                  <span className="font-medium tabular-nums">
                    {formatINR(totalAmount.mul(0.82), { symbol: true })}
                  </span>
                </div>
                {!isInterState ? (
                  <>
                    <div className="flex justify-between py-0.5 text-neutral-600">
                      <span>CGST (9%):</span>
                      <span className="tabular-nums">
                        {formatINR(totalAmount.mul(0.09), { symbol: true })}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 text-neutral-600">
                      <span>SGST (9%):</span>
                      <span className="tabular-nums">
                        {formatINR(totalAmount.mul(0.09), { symbol: true })}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between py-0.5 text-neutral-600">
                    <span>IGST (18%):</span>
                    <span className="tabular-nums">
                      {formatINR(totalAmount.mul(0.18), { symbol: true })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t-2 border-neutral-900 py-2 text-sm font-bold">
                  <span>Grand Total:</span>
                  <span className="tabular-nums">{formatINR(totalAmount)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* UPI QR & Signatory */}
          <div className="mt-8 flex items-end justify-between border-t border-neutral-300 pt-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="flex size-20 items-center justify-center rounded border border-neutral-400 bg-neutral-50">
                <QrCodeIcon aria-hidden className="size-14 text-neutral-800" />
              </div>
              <div className="text-2xs text-neutral-600">
                <p className="font-semibold text-neutral-900">
                  Scan to pay via UPI
                </p>
                <p>VPA: demotraders@okhdfcbank</p>
                <p>Amount: {formatINR(totalAmount)}</p>
              </div>
            </div>

            <div className="text-right">
              <p className="font-semibold text-neutral-900">
                For {companyName}
              </p>
              <div className="mt-10 border-t border-neutral-400 pt-1 text-2xs text-neutral-600">
                Authorized Signatory
              </div>
            </div>
          </div>
        </article>
      )}

      {/* FORMAT 2: THERMAL 80MM */}
      {format === "thermal-80" && (
        <article className="mx-auto w-[80mm] max-w-[80mm] border border-neutral-300 bg-white p-4 tabular-nums text-2xs leading-tight shadow-(--p-shadow-100) print:border-none print:p-0 print:shadow-none">
          <div className="text-center">
            <p className="text-sm font-bold uppercase">{companyName}</p>
            <p className="text-2xs">Market Yard, Pune 411037</p>
            <p className="text-2xs">GSTIN: 27AABCU9603R1ZM</p>
            <p className="text-2xs">Ph: +91 98200 12345</p>
            <p className="my-1 border-y border-solid border-neutral-400 py-0.5 text-xs font-bold">
              CASH / RETAIL BILL
            </p>
          </div>

          <div className="my-1.5 flex justify-between text-2xs">
            <span>Bill: {voucherNumber}</span>
            <span>Date: {voucher.date}</span>
          </div>
          <div className="text-2xs">
            Customer: <span className="font-semibold">{partyName}</span>
          </div>

          <div className="my-2 border-t border-neutral-900 pt-1">
            <div className="flex justify-between font-bold">
              <span>Item</span>
              <span>Qty x Rate = Amt</span>
            </div>
            <div className="divide-y divide-solid divide-neutral-300 pt-1">
              {stockLines.length > 0 ? (
                stockLines.map((line) => {
                  const item = stockItems.find(
                    (i) => i.id === line.stockItemId,
                  );
                  return (
                    <div key={line.id} className="py-1">
                      <div>{item?.name ?? "Stock item"}</div>
                      <div className="flex justify-between text-neutral-600">
                        <span>
                          {formatNumber(line.quantity)}{" "}
                          {item?.baseUnit ?? "pcs"} x{" "}
                          {formatINR(line.rate, { symbol: false })}
                        </span>
                        <span className="font-semibold text-neutral-900">
                          {formatINR(line.amount, { symbol: false })}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-1">
                  <div>General sale</div>
                  <div className="flex justify-between text-neutral-600">
                    <span>1 x {formatINR(totalAmount, { symbol: false })}</span>
                    <span className="font-semibold text-neutral-900">
                      {formatINR(totalAmount, { symbol: false })}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-neutral-900 pt-1.5 text-xs">
            <div className="flex justify-between font-bold text-sm">
              <span>NET TOTAL:</span>
              <span>{formatINR(totalAmount)}</span>
            </div>
            <p className="mt-1 text-3xs text-neutral-600">
              {amountToWordsINR(totalAmount)}
            </p>
          </div>

          <div className="mt-4 text-center text-2xs">
            <p className="border-t border-solid border-neutral-400 pt-2">
              Thank you! Visit Again.
            </p>
            <p className="text-3xs text-neutral-500">
              Goods once sold not returnable
            </p>
          </div>
        </article>
      )}

      {/* FORMAT 3: DELIVERY CHALLAN */}
      {format === "challan" && (
        <article className="mx-auto max-w-[210mm] border border-neutral-300 bg-white p-8 shadow-(--p-shadow-100) print:max-w-none print:border-none print:p-0 print:shadow-none">
          <div className="border-b-2 border-neutral-900 pb-4">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold uppercase text-neutral-900">
                  {companyName}
                </h1>
                <p className="mt-1 text-xs text-neutral-600">
                  Shop 4, Market Yard, Pune, Maharashtra 411037
                </p>
                <p className="text-xs text-neutral-600">
                  GSTIN: 27AABCU9603R1ZM
                </p>
              </div>
              <div className="text-right">
                <div className="inline-block rounded border border-neutral-900 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                  Delivery Challan
                </div>
                <div className="mt-2 text-xs">
                  <span className="text-neutral-500">Challan No:</span>{" "}
                  <span className="font-bold">DC/{voucherNumber}</span>
                </div>
                <div className="text-xs">
                  <span className="text-neutral-500">Date:</span>{" "}
                  <span className="font-semibold">{voucher.date}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-b border-neutral-300 py-3 text-xs">
            <div>
              <span className="font-bold uppercase tracking-wider text-neutral-500">
                Consignee / Deliver To
              </span>
              <p className="mt-1 font-semibold text-sm text-neutral-900">
                {partyName}
              </p>
              <p className="text-neutral-600">
                Commercial Complex, Station Road, Pune
              </p>
            </div>
            <div className="border-l border-neutral-200 pl-4">
              <span className="font-bold uppercase tracking-wider text-neutral-500">
                Transport Details
              </span>
              <p className="mt-1 text-neutral-700">Mode of Transport: Road</p>
              <p className="text-neutral-700">Vehicle Number: MH 12 AB 9988</p>
              <p className="text-neutral-700">
                Dispatched from: Central Godown, Pune
              </p>
            </div>
          </div>

          <div className="py-4">
            <Table className="w-full text-left text-xs">
              <TableHeader className="border-y-2 border-neutral-900 bg-neutral-50 font-bold uppercase tracking-wider">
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
              <TableBody className="divide-y divide-neutral-200">
                {stockLines.length > 0 ? (
                  stockLines.map((line, idx) => {
                    const item = stockItems.find(
                      (i) => i.id === line.stockItemId,
                    );
                    return (
                      <TableRow key={line.id} className="break-inside-avoid">
                        <TableCell className="py-2 pr-2 tabular-nums text-neutral-500">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="py-2 pr-4 font-medium">
                          {item?.name ?? "Stock item"}
                        </TableCell>
                        <TableCell className="py-2 pr-4 text-center tabular-nums text-neutral-600">
                          {item?.hsnSac ?? "8471"}
                        </TableCell>
                        <TableCell className="py-2 text-right font-semibold tabular-nums">
                          {formatNumber(line.quantity)}{" "}
                          {item?.baseUnit ?? "pcs"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow className="break-inside-avoid">
                    <TableCell className="py-2 pr-2 tabular-nums text-neutral-500">
                      1
                    </TableCell>
                    <TableCell className="py-2 pr-4 font-medium">
                      Packaged Goods (1 Parcel)
                    </TableCell>
                    <TableCell className="py-2 pr-4 text-center tabular-nums text-neutral-600">
                      9983
                    </TableCell>
                    <TableCell className="py-2 text-right font-semibold tabular-nums">
                      1 pkg
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-8 border-t border-neutral-300 pt-6 text-xs">
            <div>
              <p className="font-semibold text-neutral-900">
                Receiver's Signature
              </p>
              <div className="mt-10 border-t border-neutral-400 pt-1 text-2xs text-neutral-600">
                Received goods in good condition
              </div>
            </div>
            <div className="text-right">
              <p className="font-semibold text-neutral-900">
                For {companyName}
              </p>
              <div className="mt-10 border-t border-neutral-400 pt-1 text-2xs text-neutral-600">
                Authorized Dispatcher
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
