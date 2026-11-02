"use client";

import { formatNumber } from "@indisoftpro/i18n";
import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface QuantityProps {
  /** The quantity as a decimal string (e.g., "1234.50") */
  value: string;
  /** Unit of measure (e.g., "PCS", "KG", "MTR", "BOX") */
  unit?: string;
  /** Show unit after value */
  showUnit?: boolean;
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
  decimals = 2,
  alignRight = true,
  tabular = true,
  className,
  zeroAsDash = false,
}: QuantityProps) {
  const num = new Decimal(value);
  const isZero = num.isZero();
  const formatted = formatNumber(num.abs().toFixed(decimals));

  if (isZero && zeroAsDash) {
    return (
      <span
        className={cn(
          "text-muted-foreground",
          alignRight && "text-right",
          tabular && "font-mono tabular-nums",
          className,
        )}
      >
        —
        {unit && showUnit && (
          <span className="ml-1 text-xs font-normal">{unit}</span>
        )}
      </span>
    );
  }

  return (
    <span
      className={cn(
        alignRight && "text-right",
        tabular && "font-mono tabular-nums",
        className,
      )}
    >
      {formatted}
      {unit && showUnit && (
        <span className="ml-1 text-xs font-normal text-muted-foreground">
          {unit}
        </span>
      )}
    </span>
  );
}

/**
 * Quantity input component — accepts decimal input with unit selection.
 */
export function QuantityInput({
  value,
  onChange,
  unit,
  onUnitChange,
  units = ["PCS", "KG", "MTR", "BOX", "LTR", "NOS"],
  className,
  placeholder = "0.00",
  disabled = false,
  required = false,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  onUnitChange?: (unit: string) => void;
  units?: string[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <input
        type="number"
        step="0.01"
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className={cn(
          "flex-1 w-24",
          "bg-background border border-input rounded-md",
          "font-mono tabular-nums text-right px-3 py-2",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          error && "border-destructive focus-visible:ring-destructive",
        )}
        {...props}
      />
      {unit && (
        <select
          value={unit}
          onChange={(e) => onUnitChange?.(e.target.value)}
          disabled={disabled}
          className={cn(
            "w-24",
            "bg-background border border-input rounded-md",
            "px-2 py-2 text-sm",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "disabled:opacity-50 disabled:cursor-not-allowed",
          )}
        >
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      )}
      {error && (
        <p className="mt-1 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

import React from "react";
