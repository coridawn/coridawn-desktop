"use client";

import * as React from "react";
import { formatNumber, normalizeNumberInput } from "@indisoftpro/i18n";
import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@indisoftpro/ui/components/ui/select";

const UNIT_LABELS: Record<string, string> = {
  NOS: "Numbers (Nos)",
  PCS: "Pieces (pcs)",
  KG: "Kilograms (kg)",
  GM: "Grams (g)",
  G: "Grams (g)",
  LTR: "Litres (ltr)",
  ML: "Millilitres (ml)",
  MTR: "Metres (mtr)",
  BOX: "Boxes (box)",
  BAG: "Bags (bag)",
  PKT: "Packets (pkt)",
  DOZ: "Dozens (doz)",
  SET: "Sets (set)",
  PAIR: "Pairs (pair)",
  ROLL: "Rolls (roll)",
  BDL: "Bundles (bdl)",
  TON: "Tonnes (ton)",
  QTL: "Quintals (qtl)",
  SQFT: "Square feet (sq.ft)",
  SQM: "Square metres (sq.m)",
};

export function formatUnitLabel(unit?: string, expand = false): string {
  if (!unit) return "";
  const trimmed = unit.trim();
  const key = trimmed.toUpperCase();
  if (expand && UNIT_LABELS[key]) {
    return UNIT_LABELS[key]!;
  }
  if (key === "BDL") return "Bundles (bdl)";
  if (key === "NOS") return "Nos";
  if (key === "PCS") return "pcs";
  return trimmed;
}

export interface QuantityProps {
  /** The quantity as a decimal string (e.g., "1234.50") */
  value: string;
  /** Unit of measure (e.g., "PCS", "KG", "MTR", "BOX", "Nos") */
  unit?: string;
  /** Show unit after value */
  showUnit?: boolean;
  /** Expand unit to full name + short form e.g. "Pieces (pcs)" */
  expandUnit?: boolean;
  /** Decimal places to show (default: 2) */
  decimals?: number;
  /** Right-align the number (for table cells) */
  alignRight?: boolean;
  /** Use tabular numerals for alignment in columns */
  tabular?: boolean;
  /** Custom className */
  className?: string;
  /** Show zero as dash */
  zeroAsDash?: boolean;
}

/**
 * Quantity display component — handles decimal quantities with units,
 * tabular numerals, and Indian number formatting for large quantities.
 */
export function Quantity({
  value,
  unit,
  showUnit = true,
  expandUnit = false,
  decimals = 2,
  alignRight = true,
  tabular = true,
  className,
  zeroAsDash = false,
}: QuantityProps) {
  let num: Decimal;
  try {
    num = new Decimal(value || "0");
  } catch {
    num = new Decimal(0);
  }
  const isZero = num.isZero();
  const isNegative = num.isNegative();
  const formatted = `${isNegative ? "-" : ""}${formatNumber(num.abs().toFixed(decimals))}`;
  const unitDisplay = formatUnitLabel(unit, expandUnit);

  if (isZero && zeroAsDash) {
    return (
      <span
        data-qty=""
        className={cn(
          "text-muted-foreground",
          alignRight && "text-right",
          tabular && "tabular-nums",
          className,
        )}
      >
        —
        {unitDisplay && showUnit && (
          <span className="ml-1 font-normal text-xs">{unitDisplay}</span>
        )}
      </span>
    );
  }

  return (
    <span
      data-qty=""
      className={cn(
        alignRight && "text-right",
        tabular && "tabular-nums",
        className,
      )}
    >
      {formatted}
      {unitDisplay && showUnit && (
        <span className="ml-1 font-normal text-muted-foreground text-xs">
          {unitDisplay}
        </span>
      )}
    </span>
  );
}

export const Qty = Quantity;

/**
 * Quantity input component — accepts decimal input with attached unit selector or badge.
 */
export function QuantityInput({
  value,
  onChange,
  unit,
  onUnitChange,
  units,
  className,
  placeholder = "0",
  disabled = false,
  required = false,
  error,
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  onUnitChange?: (unit: string) => void;
  units?: string[];
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  id?: string;
  "aria-label"?: string;
}) {
  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(value);

  React.useEffect(() => {
    if (!isFocused) setDraft(value);
  }, [isFocused, value]);

  let displayValue = draft;
  if (!isFocused && draft) {
    try {
      displayValue = formatNumber(draft);
    } catch {
      displayValue = draft;
    }
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="relative flex items-center gap-1.5">
        <Input
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onFocus={() => {
            setDraft(value);
            setIsFocused(true);
          }}
          onBlur={() => {
            const normalized = normalizeNumberInput(draft);
            if (draft && normalized === null) {
              setDraft(value);
            } else if (normalized !== null) {
              setDraft(normalized);
              onChange(normalized);
            }
            setIsFocused(false);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            if (!next) {
              onChange("");
              return;
            }
            const normalized = normalizeNumberInput(next);
            if (normalized !== null) onChange(normalized);
          }}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          className="w-28 [&_input]:text-left [&_input]:tabular-nums"
        />
        {units && units.length > 0 && onUnitChange ? (
          <Select
            value={unit}
            onValueChange={(val) => {
              if (val) onUnitChange(val);
            }}
            disabled={disabled}
          >
            <SelectTrigger className="w-28 font-medium">
              <SelectValue placeholder="Unit">
                {unit ? formatUnitLabel(unit, false) : "Unit"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {units.map((u) => (
                <SelectItem key={u} value={u}>
                  {formatUnitLabel(u, true)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : unit ? (
          <span className="inline-flex h-[var(--control-h-default)] items-center rounded-control border border-border bg-surface-secondary px-2.5 text-label font-medium text-text-secondary">
            {formatUnitLabel(unit, false)}
          </span>
        ) : null}
      </div>
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const QtyInput = QuantityInput;
