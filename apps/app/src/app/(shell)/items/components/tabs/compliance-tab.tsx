"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";

interface ComplianceTabProps {
  eInvoiceApplicable: boolean;
  onEInvoiceApplicableChange: (val: boolean) => void;
  eWayBillThresholdOverride: string;
  onEWayBillThresholdOverrideChange: (val: string) => void;
  countryOfOrigin: string;
  onCountryOfOriginChange: (val: string) => void;
  customsTariffDuty: string;
  onCustomsTariffDutyChange: (val: string) => void;
  mrpBasedTax: boolean;
  onMrpBasedTaxChange: (val: boolean) => void;
  abatementRate: string;
  onAbatementRateChange: (val: string) => void;
}

export function ComplianceTab({
  eInvoiceApplicable,
  onEInvoiceApplicableChange,
  eWayBillThresholdOverride,
  onEWayBillThresholdOverrideChange,
  countryOfOrigin,
  onCountryOfOriginChange,
  customsTariffDuty,
  onCustomsTariffDutyChange,
  mrpBasedTax,
  onMrpBasedTaxChange,
  abatementRate,
  onAbatementRateChange,
}: ComplianceTabProps) {
  return (
    <div className="space-y-6">
      {/* E-Invoice & E-Way Bill */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">E-Invoice & E-Way Bill Parameters</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Statutory electronic reporting rules under the GST Portal / NIC guidelines.
          </p>
        </div>

        <div className="space-y-4 divide-y divide-border">
          <div className="flex items-center justify-between pt-1">
            <div>
              <Label htmlFor="e-invoice-toggle" className="text-xs font-medium text-foreground cursor-pointer">
                E-Invoice Applicability
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Subject to mandatory B2B IRN generation on IRP (Invoice Registration Portal).
              </p>
            </div>
            <Switch
              id="e-invoice-toggle"
              checked={eInvoiceApplicable}
              onCheckedChange={onEInvoiceApplicableChange}
            />
          </div>

          <div className="pt-3 space-y-1.5 max-w-sm">
            <Label htmlFor="eway-thresh" className="text-xs font-medium text-foreground">
              E-Way Bill Threshold Override (₹)
            </Label>
            <MoneyInput
              id="eway-thresh"
              value={eWayBillThresholdOverride}
              onChange={(val) => onEWayBillThresholdOverrideChange(val || "")}
              placeholder="Default: ₹50,000 (standard state limit)"
              className="text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Override standard ₹50,000 threshold if this item has specific state-level exemption limits.
            </p>
          </div>
        </div>
      </div>

      {/* Cross-Border & Customs */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Country of Origin & Customs</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Required for customs declarations, Bill of Entry, and legal metrology disclosures.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">Country of Origin</Label>
            <Select value={countryOfOrigin || "IN"} onValueChange={(val) => onCountryOfOriginChange(val || "IN")}>
              <SelectTrigger className="w-full text-xs">
                <SelectValue placeholder="Select country" />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="IN" className="text-xs">India (IN)</SelectItem>
                <SelectItem value="US" className="text-xs">United States (US)</SelectItem>
                <SelectItem value="CN" className="text-xs">China (CN)</SelectItem>
                <SelectItem value="DE" className="text-xs">Germany (DE)</SelectItem>
                <SelectItem value="JP" className="text-xs">Japan (JP)</SelectItem>
                <SelectItem value="KR" className="text-xs">South Korea (KR)</SelectItem>
                <SelectItem value="VN" className="text-xs">Vietnam (VN)</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customs-duty" className="text-xs font-medium text-foreground">
              Customs Basic Duty Rate (BCD %)
            </Label>
            <Input
              id="customs-duty"
              value={customsTariffDuty}
              onChange={(e) => onCustomsTariffDutyChange(e.target.value)}
              placeholder="e.g. 7.5%"
              className="text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* MRP-Based Valuation */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">MRP-Based Valuation / Abatement</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Statutory GST valuation based on Maximum Retail Price with official abatement percentage.
            </p>
          </div>
          <Switch
            checked={mrpBasedTax}
            onCheckedChange={onMrpBasedTaxChange}
            aria-label="MRP Based Tax"
          />
        </div>

        {mrpBasedTax && (
          <div className="pt-3 border-t border-border space-y-1.5 max-w-xs">
            <Label htmlFor="abatement-rate" className="text-xs font-medium text-foreground">
              Abatement Percentage (%)
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="abatement-rate"
                value={abatementRate}
                onChange={(e) => onAbatementRateChange(e.target.value)}
                placeholder="e.g. 35"
                className="text-xs font-mono"
              />
              <span className="text-xs font-medium text-muted-foreground">%</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Taxable value = MRP minus {abatementRate || "0"}% abatement.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
