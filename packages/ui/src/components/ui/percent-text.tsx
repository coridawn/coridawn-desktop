"use client";

import * as React from "react";
import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface PercentTextProps {
  /** Percentage as decimal string (e.g., "18" or "18.5" for 18.5%) */
  value: string;
  /** Decimal places to show (default: 2) */
  decimals?: number;
  /** Show % sign */
  showSign?: boolean;
  /** Show + for positive values */
  showPlus?: boolean;
  /** Right-align (for table cells) */
  alignRight?: boolean;
  /** Use tabular numerals */
  tabular?: boolean;
  /** Custom className */
  className?: string;
  /** Color based on value (green for positive, red for negative) */
  colorByValue?: boolean;
  /** Show as fraction (e.g., "18.5%") or basis points (e.g., "1850 bps") */
  displayAs?: "percent" | "bps";
}

/**
 * PercentText display component — handles percentage formatting,
 * basis points, color coding, and tabular alignment.
 */
export function PercentText({
  value,
  decimals = 2,
  showSign = true,
  showPlus = false,
  alignRight = true,
  tabular = true,
  className,
  colorByValue = false,
  displayAs = "percent",
}: PercentTextProps) {
  let num: Decimal;
  try {
    num = new Decimal(value || "0");
  } catch {
    num = new Decimal(0);
  }
  const isPositive = num.isPositive() && !num.isZero();
  const isNegative = num.isNegative();

  let displayValue: string;
  let displaySign = "";

  if (displayAs === "bps") {
    const bps = num.mul(100).toFixed(0);
    displayValue = `${bps} bps`;
  } else {
    const formatted = num.toFixed(decimals).replace(/\.00$/, "");
    displayValue = showSign ? `${formatted}%` : formatted;
    if (showPlus && isPositive) {
      displaySign = "+";
    }
  }

  const baseClasses = cn(
    alignRight && "text-right",
    tabular && "tabular-nums",
    "whitespace-nowrap",
    className,
  );

  let colorClasses = "";
  if (colorByValue) {
    if (isPositive) colorClasses = "text-success";
    else if (isNegative) colorClasses = "text-destructive";
    else colorClasses = "text-muted-foreground";
  }

  return (
    <span data-percent="" className={cn(baseClasses, colorClasses)}>
      {displaySign}
      {displayValue}
    </span>
  );
}

export const Percent = PercentText;

/**
 * PercentInput component — accepts percentage or basis points input.
 */
export function PercentInput({
  value,
  onChange,
  className,
  placeholder = "0",
  disabled = false,
  required = false,
  error,
  displayAs = "percent",
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  displayAs?: "percent" | "bps";
  id?: string;
  "aria-label"?: string;
}) {
  const [prevValue, setPrevValue] = React.useState(value);
  const [text, setText] = React.useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    setText(value);
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setText(raw);
    try {
      const d = new Decimal(raw || "0");
      const parsed =
        displayAs === "bps" ? d.div(100).toFixed(4) : d.toFixed(2);
      onChange(parsed);
    } catch {
      // keep typing
    }
  };

  return (
    <div className={cn("relative flex flex-col gap-1", className)}>
      <div className="relative flex items-center">
        <Input
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          className="w-28 sm:h-8 h-9 [&_input]:pr-7 [&_input]:text-right [&_input]:tabular-nums"
        />
        <span className="pointer-events-none absolute right-2.5 text-muted-foreground text-xs tabular-nums">
          {displayAs === "bps" ? "bps" : "%"}
        </span>
      </div>
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
