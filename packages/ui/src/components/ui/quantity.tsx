"use client";

import * as React from "react";
import { formatNumber, normalizeNumberInput } from "@coridawn/i18n";
import { Decimal } from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@coridawn/ui/components/ui/input-group";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@coridawn/ui/components/ui/select";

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

const WHOLE_NUMBER_UNITS = new Set([
  "NOS",
  "NO",
  "PCS",
  "PC",
  "UNIT",
  "UNITS",
  "BOX",
  "BAG",
  "PKT",
  "DOZ",
  "SET",
  "PAIR",
  "ROLL",
  "BDL",
  "PACK",
]);

/** Infer display decimal places from a unit symbol when item decimalPlaces isn't provided. */
export function inferUnitDecimals(unit?: string): number {
  const key = (unit ?? "").trim().toUpperCase();
  if (!key) return 0;
  return WHOLE_NUMBER_UNITS.has(key) ? 0 : 2;
}

/** Format a quantity string respecting unit precision without trailing .0000 noise. */
export function formatQuantityValue(
  value: string,
  decimals?: number,
  unit?: string,
): string {
  let num: Decimal;
  try {
    num = new Decimal(value || "0");
  } catch {
    num = new Decimal(0);
  }
  const targetDecimals = decimals ?? inferUnitDecimals(unit);
  const abs = num.abs();
  const rendered =
    targetDecimals === 0 && !abs.isInteger()
      ? abs.toDecimalPlaces(4).toString()
      : abs.toFixed(targetDecimals);
  return `${num.isNegative() ? "-" : ""}${formatNumber(rendered)}`;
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
  /** Decimal places to show (defaults to the unit's decimal precision) */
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
  decimals,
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
  const formatted = formatQuantityValue(value, decimals, unit);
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

export interface AlternateUnitOption {
  symbol: string;
  label?: string;
  /** Factor multiplying 1 of this unit into the base unit (Decimal string). */
  toBaseFactor: string;
}

/**
 * Quantity input component — `InputGroup` with inline unit suffix badge or clickable
 * alternate-unit switcher and live base-unit conversion caption (Decimal.js).
 */
export function QuantityInput({
  value,
  onChange,
  unit,
  onUnitChange,
  units,
  alternateUnits,
  baseUnit,
  size = "md",
  variant = "default",
  invalid,
  ai,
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
  alternateUnits?: AlternateUnitOption[];
  baseUnit?: string;
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  ai?: boolean;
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

  const allUnits = React.useMemo(() => {
    if (alternateUnits && alternateUnits.length > 0) {
      return alternateUnits.map((a) => a.symbol);
    }
    return units ?? [];
  }, [alternateUnits, units]);

  const conversionCaption = React.useMemo(() => {
    if (!alternateUnits || !unit || !baseUnit) return null;
    if (unit.toLowerCase() === baseUnit.toLowerCase()) return null;
    const match = alternateUnits.find(
      (a) => a.symbol.toLowerCase() === unit.toLowerCase(),
    );
    if (!match) return null;
    try {
      const qty = new Decimal(draft || "0");
      const factor = new Decimal(match.toBaseFactor || "1");
      if (!qty.isFinite() || !factor.isFinite() || qty.lte(0)) return null;
      const baseQty = qty
        .times(factor)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      return `= ${formatQuantityValue(baseQty.toString(), undefined, baseUnit)} ${formatUnitLabel(baseUnit, false)}`;
    } catch {
      return null;
    }
  }, [alternateUnits, unit, baseUnit, draft]);

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <InputGroup
        ai={ai}
        invalid={invalid ?? Boolean(error)}
        size={size}
        variant={variant}
      >
        <InputGroupInput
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
          className="min-w-0 text-right tabular-nums"
        />
        {allUnits.length > 0 && onUnitChange ? (
          <InputGroupAddon align="inline-end" className="pr-1">
            <Select
              value={unit}
              onValueChange={(val) => {
                if (val) onUnitChange(val);
              }}
              disabled={disabled}
            >
              <SelectTrigger className="h-6 border-0 bg-surface-secondary px-1.5 text-xs font-medium text-foreground shadow-none hover:bg-surface-hover">
                <SelectValue placeholder="Unit">
                  {unit ? formatUnitLabel(unit, false) : "Unit"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {allUnits.map((u) => (
                  <SelectItem key={u} value={u}>
                    {formatUnitLabel(u, true)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </InputGroupAddon>
        ) : unit ? (
          <InputGroupAddon align="inline-end">
            <InputGroupText className="text-xs font-medium text-muted-foreground">
              {formatUnitLabel(unit, false)}
            </InputGroupText>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {conversionCaption && !error && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {conversionCaption}
        </p>
      )}
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const QtyInput = QuantityInput;
