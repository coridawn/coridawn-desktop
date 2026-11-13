/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { amountToWordsINR } from "@indisoftpro/i18n";
import { ChevronDownIcon, PlusIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../indian-states";
import type { FlowPreview } from "@indisoftpro/services/transactions";
import type { DocumentComputedOutput } from "@indisoftpro/services/transactions/document-engine";

export interface TotalsStackProps {
  subtotal: string;
  preview: FlowPreview | null;
  computedTotals?: DocumentComputedOutput["totals"];
  discount: string;
  onDiscountChange: (disc: string) => void;
  charges: Array<{ label: string; amount: string }>;
  onChargesChange: (c: Array<{ label: string; amount: string }>) => void;
  tdsRate: string;
  onTdsRateChange: (rate: string) => void;
  tcsRate: string;
  onTcsRateChange: (rate: string) => void;
  roundOff: string;
  onRoundOffChange: (ro: string) => void;
  total: string;
  className?: string;
}

export function TotalsStack({
  subtotal,
  preview,
  computedTotals,
  discount,
  onDiscountChange,
  charges,
  onChargesChange,
  tdsRate,
  onTdsRateChange,
  tcsRate,
  onTcsRateChange,
  roundOff: _roundOff,
  onRoundOffChange: _onRoundOffChange,
  total,
  className,
}: TotalsStackProps) {
  const [showDiscount, setShowDiscount] = React.useState(Number(discount) > 0);
  const [showTds, setShowTds] = React.useState(Number(tdsRate) > 0);
  const [showTcs, setShowTcs] = React.useState(Number(tcsRate) > 0);
  const [showCharges, setShowCharges] = React.useState(charges.length > 0);
  const [taxExpanded, setTaxExpanded] = React.useState(true);

  const effectiveSubtotal = computedTotals?.subtotal ?? subtotal;
  const effectiveTotal = computedTotals?.grandTotal ?? total;
  const effectiveRoundOff = computedTotals?.roundOff ?? _roundOff;

  // Compute amount in words
  const words = React.useMemo(() => {
    try {
      return computedTotals?.amountInWords || amountToWordsINR(effectiveTotal || "0");
    } catch {
      return "Rupees Zero Only";
    }
  }, [computedTotals?.amountInWords, effectiveTotal]);

  const taxRows = React.useMemo(() => {
    if (computedTotals) {
      const rows: Array<{ label: string; amount: string }> = [];
      if (new Decimal(computedTotals.cgstTotal || "0").gt(0)) {
        rows.push({ label: "CGST", amount: computedTotals.cgstTotal });
      }
      if (new Decimal(computedTotals.sgstTotal || "0").gt(0)) {
        rows.push({ label: "SGST", amount: computedTotals.sgstTotal });
      }
      if (new Decimal(computedTotals.igstTotal || "0").gt(0)) {
        rows.push({ label: "IGST", amount: computedTotals.igstTotal });
      }
      if (new Decimal(computedTotals.cessTotal || "0").gt(0)) {
        rows.push({ label: "Cess", amount: computedTotals.cessTotal });
      }
      return rows;
    }
    if (!preview?.tax) return [];
    const rows: Array<{ label: string; amount: string }> = [];
    if (new Decimal(preview.tax.cgst || "0").gt(0)) {
      rows.push({ label: "CGST", amount: preview.tax.cgst });
    }
    if (new Decimal(preview.tax.sgst || "0").gt(0)) {
      rows.push({ label: "SGST", amount: preview.tax.sgst });
    }
    if (new Decimal(preview.tax.igst || "0").gt(0)) {
      rows.push({ label: "IGST", amount: preview.tax.igst });
    }
    if (new Decimal(preview.tax.cess || "0").gt(0)) {
      rows.push({ label: "Cess", amount: preview.tax.cess });
    }
    return rows;
  }, [computedTotals, preview?.tax]);

  const taxTotal = taxRows.reduce(
    (acc, t) => acc.plus(t.amount || "0"),
    new Decimal(0),
  );

  return (
    <div className={cn("flex flex-col items-end gap-3", className)}>
      {/* Right-aligned Totals Stack Table */}
      <div className="w-full max-w-xs space-y-2 text-xs">
        {/* 1. Subtotal */}
        <div className="flex items-center justify-between text-zinc-600">
          <span>Subtotal</span>
          <span className="tabular-nums font-medium text-zinc-900">{formatInr(effectiveSubtotal)}</span>
        </div>

        {/* 2. Discount row */}
        {showDiscount && (
          <div className="flex items-center justify-between text-zinc-600">
            <div className="flex items-center gap-1">
              <span>Discount</span>
              <button
                type="button"
                onClick={() => {
                  onDiscountChange("0.00");
                  setShowDiscount(false);
                }}
                className="text-zinc-400 hover:text-zinc-600 voucher-no-print"
              >
                <XIcon className="size-3" />
              </button>
            </div>
            <input
              type="text"
              value={discount}
              onChange={(e) => onDiscountChange(e.target.value)}
              className="h-6 w-20 rounded border border-slate-200 bg-white px-1.5 text-right tabular-nums text-xs text-zinc-900"
            />
          </div>
        )}

        {/* 3. Additional Charges */}
        {showCharges &&
          charges.map((c, i) => (
            <div key={i} className="flex items-center justify-between text-zinc-600">
              <div className="flex items-center gap-1">
                <span>{c.label || "Freight / Packing"}</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = charges.filter((_, idx) => idx !== i);
                    onChargesChange(next);
                    if (next.length === 0) setShowCharges(false);
                  }}
                  className="text-zinc-400 hover:text-zinc-600 voucher-no-print"
                >
                  <XIcon className="size-3" />
                </button>
              </div>
              <span className="tabular-nums">{formatInr(c.amount)}</span>
            </div>
          ))}

        {/* 4. GST Tax Breakdown */}
        {taxRows.length > 0 && (
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2">
            <button
              type="button"
              onClick={() => setTaxExpanded(!taxExpanded)}
              className="flex w-full items-center justify-between text-left text-zinc-700 font-medium"
            >
              <div className="flex items-center gap-1">
                <span>GST Tax Breakdown</span>
                <ChevronDownIcon
                  className={cn("size-3 text-zinc-400 transition-transform", taxExpanded && "rotate-180")}
                />
              </div>
              <span className="tabular-nums">{formatInr(taxTotal.toFixed(2))}</span>
            </button>

            {taxExpanded && (
              <div className="mt-1.5 space-y-1 border-t border-slate-200/60 pt-1.5 text-[11px] text-zinc-500">
                {taxRows.map((t: { label: string; amount: string }, idx: number) => (
                  <div key={idx} className="flex items-center justify-between">
                    <span>{t.label}</span>
                    <span className="tabular-nums text-zinc-800">{formatInr(t.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. TDS Row */}
        {showTds && (
          <div className="flex items-center justify-between text-zinc-600">
            <div className="flex items-center gap-1">
              <span>TDS Deduction</span>
              <button
                type="button"
                onClick={() => {
                  onTdsRateChange("0");
                  setShowTds(false);
                }}
                className="text-zinc-400 hover:text-zinc-600 voucher-no-print"
              >
                <XIcon className="size-3" />
              </button>
            </div>
            <span className="tabular-nums text-rose-600">- {tdsRate}%</span>
          </div>
        )}

        {/* 6. TCS Row */}
        {showTcs && (
          <div className="flex items-center justify-between text-zinc-600">
            <div className="flex items-center gap-1">
              <span>TCS Collection</span>
              <button
                type="button"
                onClick={() => {
                  onTcsRateChange("0");
                  setShowTcs(false);
                }}
                className="text-zinc-400 hover:text-zinc-600 voucher-no-print"
              >
                <XIcon className="size-3" />
              </button>
            </div>
            <span className="tabular-nums text-indigo-600">+ {tcsRate}%</span>
          </div>
        )}

        {/* 6b. Round Off Row */}
        {effectiveRoundOff && !new Decimal(effectiveRoundOff).isZero() && (
          <div className="flex items-center justify-between text-zinc-600">
            <span>Round Off</span>
            <span className="tabular-nums font-medium text-zinc-900">
              {new Decimal(effectiveRoundOff).gt(0)
                ? `+${formatInr(effectiveRoundOff)}`
                : formatInr(effectiveRoundOff)}
            </span>
          </div>
        )}

        {/* 7. Total Amount Due */}
        <div className="flex items-baseline justify-between border-t-2 border-slate-900 pt-2 text-base font-bold text-zinc-950">
          <span>Total Amount</span>
          <span className="tabular-nums text-xl">{formatInr(effectiveTotal)}</span>
        </div>
      </div>

      {/* Amount in Words */}
      <div className="w-full text-right text-xs italic text-zinc-500">
        Amount in words: <strong className="font-semibold text-zinc-800">{words}</strong>
      </div>

      {/* Progressive Disclosure Chips for Totals */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 voucher-no-print">
        {!showDiscount && (
          <button
            type="button"
            onClick={() => setShowDiscount(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-slate-400 hover:text-zinc-900"
          >
            <PlusIcon className="size-3" />
            <span>Discount</span>
          </button>
        )}

        {!showCharges && (
          <button
            type="button"
            onClick={() => {
              onChargesChange([{ label: "Freight Charges", amount: "0.00" }]);
              setShowCharges(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-slate-400 hover:text-zinc-900"
          >
            <PlusIcon className="size-3" />
            <span>Additional charges</span>
          </button>
        )}

        {!showTds && (
          <button
            type="button"
            onClick={() => setShowTds(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-slate-400 hover:text-zinc-900"
          >
            <PlusIcon className="size-3" />
            <span>TDS</span>
          </button>
        )}

        {!showTcs && (
          <button
            type="button"
            onClick={() => setShowTcs(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-zinc-600 hover:border-slate-400 hover:text-zinc-900"
          >
            <PlusIcon className="size-3" />
            <span>TCS</span>
          </button>
        )}
      </div>
    </div>
  );
}
