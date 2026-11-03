"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { SparklesIcon, InfoIcon } from "@indisoftpro/ui/components/ui/icons";

interface TaxTabProps {
  gstRate: string;
  onGstRateChange: (rate: string) => void;
  taxInclusive: boolean;
  onTaxInclusiveChange: (val: boolean) => void;
  cessRate: string;
  onCessRateChange: (val: string) => void;
  isNonGst: boolean;
  onIsNonGstChange: (val: boolean) => void;
  isNilRated: boolean;
  onIsNilRatedChange: (val: boolean) => void;
  isExempt: boolean;
  onIsExemptChange: (val: boolean) => void;
  reverseCharge: boolean;
  onReverseChargeChange: (val: boolean) => void;
  itcEligibility: string;
  onItcEligibilityChange: (val: string) => void;
  sellingPrice: string;
  fieldProvenance?: Record<string, "user" | "suggested" | "default">;
}

const GST_SLABS = [
  { value: "18", label: "18% GST (Standard Slab)" },
  { value: "12", label: "12% GST (Reduced Slab)" },
  { value: "5", label: "5% GST (Essential Goods & Services)" },
  { value: "28", label: "28% GST (Luxury & Sin Goods)" },
  { value: "0", label: "0% GST (Zero Rated)" },
  { value: "nil", label: "Nil Rated / Fully Exempt" },
];

export function TaxTab({
  gstRate,
  onGstRateChange,
  taxInclusive,
  onTaxInclusiveChange,
  cessRate,
  onCessRateChange,
  isNonGst,
  onIsNonGstChange,
  isNilRated,
  onIsNilRatedChange,
  isExempt,
  onIsExemptChange,
  reverseCharge,
  onReverseChargeChange,
  itcEligibility,
  onItcEligibilityChange,
  sellingPrice,
  fieldProvenance,
}: TaxTabProps) {
  // Live Statutory Tax Calculation Preview
  const taxPreview = React.useMemo(() => {
    try {
      const price = new Decimal(sellingPrice || "100.00");
      const rateNum = gstRate === "nil" ? 0 : Number(gstRate || "18");
      const cessNum = Number(cessRate || "0");
      const totalTaxPercent = new Decimal(rateNum).plus(cessNum);

      if (taxInclusive) {
        // Price includes tax: Taxable = Price / (1 + totalTaxPercent/100)
        const taxable = price.div(new Decimal(1).plus(totalTaxPercent.div(100))).toDecimalPlaces(2);
        const taxAmount = price.minus(taxable).toDecimalPlaces(2);
        const halfRate = new Decimal(rateNum).div(2);
        const cgst = taxable.times(halfRate.div(100)).toDecimalPlaces(2);
        const sgst = taxable.times(halfRate.div(100)).toDecimalPlaces(2);
        const igst = cgst.plus(sgst);
        const cess = taxable.times(new Decimal(cessNum).div(100)).toDecimalPlaces(2);

        return {
          taxable: taxable.toFixed(2),
          cgst: cgst.toFixed(2),
          sgst: sgst.toFixed(2),
          igst: igst.toFixed(2),
          cess: cess.toFixed(2),
          total: price.toFixed(2),
          halfRatePct: halfRate.toFixed(1),
        };
      } else {
        // Price is exclusive: Tax is added on top
        const taxable = price;
        const halfRate = new Decimal(rateNum).div(2);
        const cgst = taxable.times(halfRate.div(100)).toDecimalPlaces(2);
        const sgst = taxable.times(halfRate.div(100)).toDecimalPlaces(2);
        const igst = cgst.plus(sgst);
        const cess = taxable.times(new Decimal(cessNum).div(100)).toDecimalPlaces(2);
        const total = taxable.plus(igst).plus(cess);

        return {
          taxable: taxable.toFixed(2),
          cgst: cgst.toFixed(2),
          sgst: sgst.toFixed(2),
          igst: igst.toFixed(2),
          cess: cess.toFixed(2),
          total: total.toFixed(2),
          halfRatePct: halfRate.toFixed(1),
        };
      }
    } catch {
      return null;
    }
  }, [sellingPrice, gstRate, cessRate, taxInclusive]);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-5 shadow-2xs">
      <div>
        <h3 className="text-xs font-semibold text-foreground">Goods & Services Tax (GST) Rate Profile</h3>
        <p className="text-2xs text-text-secondary">
          Configure statutory rates, inclusive/exclusive pricing, and input tax credit (ITC) treatment.
        </p>
      </div>

      {/* Primary Rate & Inclusive Switch */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="gst-rate-select" className="text-xs font-medium text-text-secondary">
              Applicable GST Rate
            </Label>
            {fieldProvenance?.["gstRate"] === "suggested" && (
              <span className="flex items-center gap-0.5 text-3xs font-semibold text-primary">
                <SparklesIcon className="size-2.5" /> Suggested
              </span>
            )}
          </div>
          <select
            id="gst-rate-select"
            value={gstRate}
            onChange={(e) => onGstRateChange(e.target.value)}
            className="w-full h-8 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {GST_SLABS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="cess-rate-input" className="text-xs font-medium text-text-secondary">
            Cess Rate (%)
          </Label>
          <Input
            id="cess-rate-input"
            value={cessRate}
            onChange={(e) => onCessRateChange(e.target.value)}
            placeholder="0.00"
            className="h-8 text-xs bg-card"
          />
        </div>
      </div>

      {/* Tax Inclusive Switch */}
      <div className="flex items-center justify-between pt-1">
        <div className="space-y-0.5">
          <Label htmlFor="tax-inclusive-switch" className="text-xs font-semibold text-foreground cursor-pointer">
            Price is inclusive of GST
          </Label>
          <p className="text-2xs text-text-secondary">
            When enabled, selling price already includes applicable GST. Invoices will back-calculate taxable value.
          </p>
        </div>
        <Switch
          id="tax-inclusive-switch"
          checked={taxInclusive}
          onCheckedChange={onTaxInclusiveChange}
        />
      </div>

      {/* Live Statutory Tax Breakdown Preview */}
      {taxPreview && (
        <div className="rounded-xl border border-border/80 bg-surface-secondary/40 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-semibold uppercase tracking-wider text-text-secondary">
              Statutory Breakdown Preview (for ₹{sellingPrice || "100.00"})
            </span>
            <span className="text-2xs font-medium text-foreground">
              {taxInclusive ? "Tax Inclusive" : "Tax Exclusive"}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
            <div className="p-2 rounded-lg bg-card border border-border">
              <span className="text-2xs text-text-secondary block">Taxable Base</span>
              <span className="font-semibold text-foreground">₹{taxPreview.taxable}</span>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border">
              <span className="text-2xs text-text-secondary block">
                CGST ({taxPreview.halfRatePct}%)
              </span>
              <span className="font-semibold text-foreground">₹{taxPreview.cgst}</span>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border">
              <span className="text-2xs text-text-secondary block">
                SGST ({taxPreview.halfRatePct}%)
              </span>
              <span className="font-semibold text-foreground">₹{taxPreview.sgst}</span>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border">
              <span className="text-2xs text-text-secondary block">
                IGST (Inter-state {gstRate}%)
              </span>
              <span className="font-semibold text-foreground">₹{taxPreview.igst}</span>
            </div>
          </div>
        </div>
      )}

      {/* Special Tax Treatments & ITC */}
      <div className="pt-2 border-t border-border/80 space-y-3">
        <h4 className="text-xs font-semibold text-foreground">Special Tax Classifications</h4>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card cursor-pointer hover:bg-surface-secondary/50">
            <input
              type="checkbox"
              checked={isExempt}
              onChange={(e) => onIsExemptChange(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span className="text-xs font-medium text-foreground">Exempt Supply</span>
          </label>

          <label className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card cursor-pointer hover:bg-surface-secondary/50">
            <input
              type="checkbox"
              checked={isNilRated}
              onChange={(e) => onIsNilRatedChange(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span className="text-xs font-medium text-foreground">Nil-Rated</span>
          </label>

          <label className="flex items-center gap-2 p-2 rounded-lg border border-border bg-card cursor-pointer hover:bg-surface-secondary/50">
            <input
              type="checkbox"
              checked={isNonGst}
              onChange={(e) => onIsNonGstChange(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span className="text-xs font-medium text-foreground">Non-GST Supply</span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 pt-2">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-card">
            <div className="space-y-0.5">
              <Label htmlFor="rcm-switch" className="text-xs font-medium text-foreground cursor-pointer">
                Reverse Charge (RCM)
              </Label>
              <p className="text-3xs text-text-secondary">Recipient pays GST to Government</p>
            </div>
            <Switch
              id="rcm-switch"
              checked={reverseCharge}
              onCheckedChange={onReverseChargeChange}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="itc-select" className="text-xs font-medium text-text-secondary">
              Input Tax Credit (ITC) Eligibility
            </Label>
            <select
              id="itc-select"
              value={itcEligibility}
              onChange={(e) => onItcEligibilityChange(e.target.value)}
              className="w-full h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground focus:outline-none"
            >
              <option value="eligible">Eligible (Normal business inputs)</option>
              <option value="ineligible">Ineligible (Exempt supplies)</option>
              <option value="blocked">Blocked under Section 17(5)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
