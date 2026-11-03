"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { SparklesIcon, InfoIcon } from "@indisoftpro/ui/components/ui/icons";
import type { UnitRow } from "@indisoftpro/services/stock";

interface UnitsTabProps {
  units: UnitRow[];
  unitId: string;
  onUnitIdChange: (id: string) => void;
  hasAltUnit: boolean;
  onHasAltUnitChange: (val: boolean) => void;
  altUnit: string;
  onAltUnitChange: (val: string) => void;
  altConversion: string;
  onAltConversionChange: (val: string) => void;
  defaultSalesUnit: string;
  onDefaultSalesUnitChange: (val: string) => void;
  defaultPurchaseUnit: string;
  onDefaultPurchaseUnitChange: (val: string) => void;
  sellingPrice: string;
  fieldProvenance?: Record<string, "user" | "suggested" | "default">;
}

const UQC_MAP: Record<string, { uqc: string; description: string }> = {
  PCS: { uqc: "PCS", description: "PIECES" },
  NOS: { uqc: "NOS", description: "NUMBERS" },
  KGS: { uqc: "KGS", description: "KILOGRAMS" },
  MTR: { uqc: "MTR", description: "METRES" },
  BOX: { uqc: "BOX", description: "BOX" },
  SET: { uqc: "SET", description: "SETS" },
  PRS: { uqc: "PRS", description: "PAIRS" },
  LTR: { uqc: "LTR", description: "LITRES" },
  DOZ: { uqc: "DOZ", description: "DOZEN" },
  SQM: { uqc: "SQM", description: "SQUARE METRES" },
};

export function UnitsTab({
  units,
  unitId,
  onUnitIdChange,
  hasAltUnit,
  onHasAltUnitChange,
  altUnit,
  onAltUnitChange,
  altConversion,
  onAltConversionChange,
  defaultSalesUnit,
  onDefaultSalesUnitChange,
  defaultPurchaseUnit,
  onDefaultPurchaseUnitChange,
  sellingPrice,
  fieldProvenance,
}: UnitsTabProps) {
  const selectedUnit = units.find((u) => u.id === unitId);
  const symbol = (selectedUnit?.symbol || selectedUnit?.name || "NOS").toUpperCase();
  const uqcSuggestion = UQC_MAP[symbol] || { uqc: symbol, description: selectedUnit?.name || "Standard Unit" };

  const conversionExplanation = React.useMemo(() => {
    if (!hasAltUnit || !altConversion) return null;
    try {
      const conv = new Decimal(altConversion);
      if (conv.gt(0)) {
        const sp = new Decimal(sellingPrice || "600");
        const ratePerAlt = sp.div(conv).toFixed(2);
        const twoUnits = conv.times(2).toFixed(0);
        return `At ₹${sp.toFixed(2)} per ${selectedUnit?.name || "Unit"}, rate per ${altUnit || "Piece"} is ₹${ratePerAlt}. Selling 2 ${selectedUnit?.name || "Unit"}s reduces stock by ${twoUnits} ${altUnit || "Piece"}s.`;
      }
    } catch {
      /* ignore */
    }
    return `1 ${selectedUnit?.name || "Unit"} = ${altConversion} ${altUnit}`;
  }, [hasAltUnit, altConversion, sellingPrice, selectedUnit, altUnit]);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-5 shadow-2xs">
      <div>
        <h3 className="text-xs font-semibold text-foreground">Unit of Measurement & Conversions</h3>
        <p className="text-2xs text-text-secondary">
          Configure primary counting unit, alternate retail units, and GST reporting UQC.
        </p>
      </div>

      {/* Primary Unit */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="primary-unit-select" className="text-xs font-medium text-text-secondary">
              Primary Unit
            </Label>
            {fieldProvenance?.["unitId"] === "suggested" && (
              <span className="flex items-center gap-0.5 text-3xs font-semibold text-primary">
                <SparklesIcon className="size-2.5" /> Suggested
              </span>
            )}
          </div>
          <select
            id="primary-unit-select"
            value={unitId}
            onChange={(e) => onUnitIdChange(e.target.value)}
            className="w-full h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.symbol || u.name})
              </option>
            ))}
          </select>
        </div>

        {/* GST UQC Code Suggestion */}
        <div className="space-y-1">
          <Label className="text-xs font-medium text-text-secondary">
            Statutory GST UQC Code
          </Label>
          <div className="flex items-center justify-between h-8 px-3 rounded-lg border border-border/80 bg-surface-secondary/70 text-xs">
            <span className="font-semibold text-foreground">{uqcSuggestion.uqc}</span>
            <span className="text-2xs text-text-secondary">({uqcSuggestion.description})</span>
          </div>
        </div>
      </div>

      {/* Alternate Units Toggle */}
      <div className="pt-2 border-t border-border/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="alt-unit-switch" className="text-xs font-semibold text-foreground cursor-pointer">
              Enable Alternate Units (Compound Conversion)
            </Label>
            <p className="text-2xs text-text-secondary">
              Useful for items bought in bulk (Boxes/Crates) and sold in loose units (Pieces).
            </p>
          </div>
          <Switch
            id="alt-unit-switch"
            checked={hasAltUnit}
            onCheckedChange={onHasAltUnitChange}
          />
        </div>

        {hasAltUnit && (
          <div className="space-y-3 rounded-xl border border-border/80 bg-surface-secondary/40 p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="alt-unit-name" className="text-xs font-medium text-text-secondary">
                  Alternate Unit Name
                </Label>
                <Input
                  id="alt-unit-name"
                  value={altUnit}
                  onChange={(e) => onAltUnitChange(e.target.value)}
                  placeholder="e.g. Piece, Packet"
                  className="h-8 text-xs bg-card"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="alt-conv-factor" className="text-xs font-medium text-text-secondary">
                  Conversion Factor (1 {selectedUnit?.name || "Unit"} = X {altUnit || "Alt"})
                </Label>
                <Input
                  id="alt-conv-factor"
                  value={altConversion}
                  onChange={(e) => onAltConversionChange(e.target.value)}
                  placeholder="e.g. 12"
                  className="h-8 text-xs bg-card"
                />
              </div>
            </div>

            {conversionExplanation && (
              <div className="flex items-start gap-2 rounded-lg bg-card border border-border/70 p-2.5 text-2xs text-text-secondary">
                <InfoIcon className="size-3.5 text-primary shrink-0 mt-0.5" />
                <span>{conversionExplanation}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Default Sales & Purchase Units */}
      <div className="pt-2 border-t border-border/80 grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="default-sales-unit" className="text-xs font-medium text-text-secondary">
            Default Sales Unit
          </Label>
          <select
            id="default-sales-unit"
            value={defaultSalesUnit}
            onChange={(e) => onDefaultSalesUnitChange(e.target.value)}
            className="w-full h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground focus:outline-none"
          >
            <option value="">Same as Primary ({selectedUnit?.name || "Unit"})</option>
            {hasAltUnit && <option value={altUnit}>{altUnit}</option>}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="default-purchase-unit" className="text-xs font-medium text-text-secondary">
            Default Purchase Unit
          </Label>
          <select
            id="default-purchase-unit"
            value={defaultPurchaseUnit}
            onChange={(e) => onDefaultPurchaseUnitChange(e.target.value)}
            className="w-full h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground focus:outline-none"
          >
            <option value="">Same as Primary ({selectedUnit?.name || "Unit"})</option>
            {hasAltUnit && <option value={altUnit}>{altUnit}</option>}
          </select>
        </div>
      </div>
    </div>
  );
}
