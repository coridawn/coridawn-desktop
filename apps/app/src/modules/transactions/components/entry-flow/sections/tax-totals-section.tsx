"use client";

import { useMemo } from "react";
import Decimal from "decimal.js";
import type { FlowPreview } from "@indisoftpro/services/transactions";
import {
  lineAmount,
  type EntryFlow,
  type FlowLine,
} from "@indisoftpro/services/transactions/flows";
import { AmountInWords } from "@indisoftpro/ui/components/ui/amount-in-words";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Loader2Icon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { formatInr, formatStateLabel } from "../indian-states";
import type { InvoiceStyleConfig, TaxRateOption } from "../types";
import type { LineExtraMeta } from "./items-section";

export interface TaxTotalsSectionProps {
  flow: EntryFlow;
  items: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  taxRates: TaxRateOption[];
  preview: FlowPreview | null;
  previewPending: boolean;
  companyStateCode: string | null;
  placeOfSupplyStateCode: string;
  onFixMissingState?: () => void;
  amountPaidNow: string;
  styleConfig: InvoiceStyleConfig;
}

interface HsnSummaryBucket {
  hsn: string;
  ratePercent: string;
  taxable: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  cess: Decimal;
  totalTax: Decimal;
}

export function TaxTotalsSection({
  flow,
  items,
  lineMeta,
  taxRates,
  preview,
  previewPending,
  companyStateCode,
  placeOfSupplyStateCode,
  onFixMissingState,
  amountPaidNow,
  styleConfig,
}: TaxTotalsSectionProps) {
  const grossAndDiscount = useMemo(() => {
    let gross = new Decimal(0);
    let discount = new Decimal(0);
    let localTaxable = new Decimal(0);

    for (const line of items) {
      try {
        const q = new Decimal(line.quantity || "0");
        const r = new Decimal(line.rate || "0");
        const d = new Decimal(line.discount || "0");
        gross = gross.plus(q.times(r));
        discount = discount.plus(d);
        localTaxable = localTaxable.plus(lineAmount(line));
      } catch {
        // ignore partial typing
      }
    }

    return {
      gross: gross.toFixed(2),
      discount: discount.toFixed(2),
      localTaxable: localTaxable.toFixed(2),
    };
  }, [items]);

  const taxableValue = preview?.tax.taxableValue ?? grossAndDiscount.localTaxable;
  const cgst = preview?.tax.cgst ?? "0.00";
  const sgst = preview?.tax.sgst ?? "0.00";
  const igst = preview?.tax.igst ?? "0.00";
  const cess = preview?.tax.cess ?? "0.00";
  const roundOff = preview?.tax.roundOff ?? "0.00";
  const grandTotal = preview?.total ?? taxableValue;

  const isInterState =
    Boolean(companyStateCode) &&
    Boolean(placeOfSupplyStateCode) &&
    companyStateCode !== placeOfSupplyStateCode;

  const paidDec = useMemo(() => {
    try {
      const d = new Decimal(amountPaidNow || "0");
      return d.isNegative() ? new Decimal(0) : d;
    } catch {
      return new Decimal(0);
    }
  }, [amountPaidNow]);

  const amountDueDec = useMemo(() => {
    try {
      const total = new Decimal(grandTotal || "0");
      const rem = total.minus(paidDec);
      return rem.isNegative() ? new Decimal(0) : rem;
    } catch {
      return new Decimal(0);
    }
  }, [grandTotal, paidDec]);

  // Build HSN-wise GST summary buckets
  const hsnBuckets = useMemo((): HsnSummaryBucket[] => {
    const map = new Map<string, HsnSummaryBucket>();
    items.forEach((line, idx) => {
      const hsn = lineMeta[line.key]?.hsnSac?.trim() || "—";
      const previewLine = preview?.tax.lines[idx] ?? null;
      const rateObj = taxRates.find((r) => r.id === line.taxRateId);
      const ratePct = previewLine?.ratePercent ?? rateObj?.rate ?? "0.00";
      const bucketKey = `${hsn}::${ratePct}`;

      const existing = map.get(bucketKey) ?? {
        hsn,
        ratePercent: ratePct,
        taxable: new Decimal(0),
        cgst: new Decimal(0),
        sgst: new Decimal(0),
        igst: new Decimal(0),
        cess: new Decimal(0),
        totalTax: new Decimal(0),
      };

      const lineTaxable = previewLine
        ? new Decimal(previewLine.taxableValue || "0")
        : lineAmount(line);
      const lineCgst = new Decimal(previewLine?.cgst || "0");
      const lineSgst = new Decimal(previewLine?.sgst || "0");
      const lineIgst = new Decimal(previewLine?.igst || "0");
      const lineCess = new Decimal(previewLine?.cess || "0");

      existing.taxable = existing.taxable.plus(lineTaxable);
      existing.cgst = existing.cgst.plus(lineCgst);
      existing.sgst = existing.sgst.plus(lineSgst);
      existing.igst = existing.igst.plus(lineIgst);
      existing.cess = existing.cess.plus(lineCess);
      existing.totalTax = existing.totalTax.plus(
        lineCgst.plus(lineSgst).plus(lineIgst).plus(lineCess),
      );

      map.set(bucketKey, existing);
    });
    return Array.from(map.values());
  }, [items, lineMeta, preview?.tax.lines, taxRates]);

  const unresolvedWarnings = preview?.tax.unresolved ?? [];

  return (
    <div className="flex flex-col gap-5">
      {/* Missing State / Unresolved Tax Warning */}
      {unresolvedWarnings.length > 0 && (
        <div
          role="alert"
          className="voucher-no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-zinc-300 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-800"
        >
          <div className="flex items-start gap-2">
            <TriangleAlertIcon
              className="size-4 shrink-0 text-zinc-700 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              {unresolvedWarnings.map((w, i) => (
                <span key={i}>{w}</span>
              ))}
            </div>
          </div>
          {onFixMissingState && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onFixMissingState}
            >
              Set state code
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Amount in Words & HSN-wise Tax Summary */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-7">
          <div className="rounded-sm border border-zinc-200 bg-zinc-50/70 p-3.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Total in Words (Indian System)
              </span>
              <Badge variant="outline">
                {isInterState
                  ? `Inter-state (${formatStateLabel(placeOfSupplyStateCode)})`
                  : `Intra-state (${formatStateLabel(companyStateCode || placeOfSupplyStateCode)})`}
              </Badge>
            </div>
            <AmountInWords
              value={grandTotal || "0.00"}
              className="text-zinc-900"
            />
          </div>

          {styleConfig.showHsnSummary && hsnBuckets.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                HSN / SAC Tax Breakup
              </span>
              <div className="overflow-x-auto rounded-sm border border-zinc-200">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-zinc-50 text-xs">
                      <TableHead>HSN/SAC</TableHead>
                      <TableHead className="text-right">Taxable (₹)</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                      {isInterState ? (
                        <TableHead className="text-right">IGST (₹)</TableHead>
                      ) : (
                        <>
                          <TableHead className="text-right">CGST (₹)</TableHead>
                          <TableHead className="text-right">SGST (₹)</TableHead>
                        </>
                      )}
                      <TableHead className="text-right">Total Tax (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {hsnBuckets.map((b, i) => (
                      <TableRow
                        key={`${b.hsn}-${b.ratePercent}-${i}`}
                        className="text-xs tabular-nums font-mono"
                      >
                        <TableCell>{b.hsn}</TableCell>
                        <TableCell className="text-right">
                          {formatInr(b.taxable.toFixed(2))}
                        </TableCell>
                        <TableCell className="text-right">
                          {Number(b.ratePercent).toFixed(0)}%
                        </TableCell>
                        {isInterState ? (
                          <TableCell className="text-right">
                            {formatInr(b.igst.toFixed(2))}
                          </TableCell>
                        ) : (
                          <>
                            <TableCell className="text-right">
                              {formatInr(b.cgst.toFixed(2))}
                            </TableCell>
                            <TableCell className="text-right">
                              {formatInr(b.sgst.toFixed(2))}
                            </TableCell>
                          </>
                        )}
                        <TableCell className="text-right font-semibold">
                          {formatInr(b.totalTax.toFixed(2))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: FreshBooks-style Subtotal → Discount → GST → Total → Paid → Amount Due Stack */}
        <div className="flex flex-col gap-2 rounded-sm border border-zinc-200 bg-zinc-50/50 p-4 lg:col-span-5 tabular-nums text-xs">
          <div className="flex items-center justify-between text-zinc-600">
            <span>Subtotal (Gross)</span>
            <span className="font-mono">{formatInr(grossAndDiscount.gross)}</span>
          </div>

          {new Decimal(grossAndDiscount.discount).greaterThan(0) && (
            <div className="flex items-center justify-between text-zinc-600">
              <span>Line Discounts</span>
              <span className="font-mono">
                − {formatInr(grossAndDiscount.discount)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-zinc-200 pt-2 font-medium text-zinc-800">
            <span>Taxable Value</span>
            <span className="font-mono">{formatInr(taxableValue)}</span>
          </div>

          {!isInterState ? (
            <>
              <div className="flex items-center justify-between text-zinc-600">
                <span>CGST</span>
                <span className="font-mono">{formatInr(cgst)}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-600">
                <span>SGST</span>
                <span className="font-mono">{formatInr(sgst)}</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-zinc-600">
              <span>IGST</span>
              <span className="font-mono">{formatInr(igst)}</span>
            </div>
          )}

          {new Decimal(cess || "0").greaterThan(0) && (
            <div className="flex items-center justify-between text-zinc-600">
              <span>Compensation Cess</span>
              <span className="font-mono">{formatInr(cess)}</span>
            </div>
          )}

          {!new Decimal(roundOff || "0").isZero() && (
            <div className="flex items-center justify-between text-zinc-500">
              <span>Round-off</span>
              <span className="font-mono">{formatInr(roundOff)}</span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-zinc-300 pt-2.5 text-sm font-semibold text-zinc-900">
            <span className="flex items-center gap-1.5">
              <span>Total ({flow.noun})</span>
              {previewPending && (
                <Loader2Icon
                  className="size-3 animate-spin text-zinc-500"
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="font-mono">{formatInr(grandTotal)}</span>
          </div>

          <div className="flex items-center justify-between text-zinc-600">
            <span>
              {flow.party === "supplier" ? "Amount Paid" : "Amount Received"}
            </span>
            <span className="font-mono">{formatInr(paidDec.toFixed(2))}</span>
          </div>

          <div className="flex items-center justify-between border-t-2 border-double border-zinc-300 pt-2.5 text-sm font-bold text-zinc-900">
            <span>Amount Due (INR)</span>
            <span className="font-mono">
              {formatInr(amountDueDec.toFixed(2))}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
