"use client";

import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface PercentTextProps {
  /** Percentage as decimal string (e.g., "18.5" for 18.5%) */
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
 * basis points, color coding, and alignment.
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
  const num = new Decimal(value);
  const isPositive = num.isPositive();
  const isNegative = num.isNegative();

  let displayValue: string;
  let displaySign = "";

  if (displayAs === "bps") {
    // Convert to basis points (1% = 100 bps)
    const bps = num.mul(100).toFixed(0);
    displayValue = `${bps} bps`;
  } else {
    const formatted = num.toFixed(decimals);
    displayValue = showSign ? `${formatted}%` : formatted;
    if (showPlus && isPositive) {
      displaySign = "+";
    }
  }

  const baseClasses = cn(
    alignRight && "text-right",
    tabular && "font-mono tabular-nums",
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
    <span className={cn(baseClasses, colorClasses)}>
      {displaySign}
      {displayValue}
    </span>
  );
}

/**
 * PercentInput component — accepts percentage or basis points input.
 */
export function PercentInput({
  value,
  onChange,
  className,
  placeholder = "0.00",
  disabled = false,
  required = false,
  error,
  displayAs = "percent",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  displayAs?: "percent" | "bps";
}) {
  const [displayState, setDisplayState] = React.useState(() => ({
    source: value,
    text: value,
  }));
  const displayValue =
    displayState.source === value ? displayState.text : value;
  const updateDisplayValue = (text: string) =>
    setDisplayState({ source: value, text });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    updateDisplayValue(raw);

    let parsed: string;
    if (displayAs === "bps") {
      // Convert bps to percent (divide by 100)
      parsed = new Decimal(raw).div(100).toFixed(4);
    } else {
      parsed = new Decimal(raw).toFixed(4);
    }
    onChange(parsed);
  };

  return (
    <div className={cn("relative", className)}>
      <input
        type="number"
        step={displayAs === "bps" ? "1" : "0.01"}
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className={cn(
          "pr-10 py-2",
          "bg-background border border-input rounded-md",
          "font-mono tabular-nums text-right px-3",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          error && "border-destructive focus-visible:ring-destructive",
        )}
        {...props}
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono tabular-nums">
        {displayAs === "bps" ? "bps" : "%"}
      </span>
      {error && (
        <p className="mt-1 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

import React from "react";
