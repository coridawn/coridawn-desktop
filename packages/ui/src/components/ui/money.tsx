"use client";

import { formatINR, formatINRCompact } from "@indisoftpro/i18n";
import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface MoneyProps {
  /** The amount as a decimal string (e.g., "1234567.50") */
  value: string;
  /** Show in compact form (e.g., "12.35 L") with full value in tooltip */
  compact?: boolean;
  /** Show Dr/Cr suffix based on sign */
  showDrCr?: boolean;
  /** Show negative values in parentheses (accounting style) */
  parentheses?: boolean;
  /** Right-align the number (for table cells) */
  alignRight?: boolean;
  /** Use tabular numerals for alignment in columns */
  tabular?: boolean;
  /** Custom className */
  className?: string;
  /** Decimal places to show (default: 2) */
  decimals?: number;
  /** Show zero as dash */
  zeroAsDash?: boolean;
}

/**
 * Money display component — handles Indian number formatting (lakh/crore),
 * tabular numerals, Dr/Cr suffixes, parentheses for negatives, and compact mode.
 */
export function Money({
  value,
  compact = false,
  showDrCr = false,
  parentheses = false,
  alignRight = true,
  tabular = true,
  className,
  decimals = 2,
  zeroAsDash = false,
}: MoneyProps) {
  const num = new Decimal(value);
  const isZero = num.isZero();
  const isNegative = num.isNegative();
  const absValue = num.abs().toFixed(decimals);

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
      </span>
    );
  }

  let formatted: string;
  if (compact) {
    formatted = formatINRCompact(absValue);
  } else {
    formatted = formatINR(absValue);
  }

  let displayValue = formatted;
  if (parentheses && isNegative) {
    displayValue = `(${formatted})`;
  } else if (showDrCr) {
    displayValue = `${formatted} ${isNegative ? "Cr" : "Dr"}`;
  } else if (isNegative && !parentheses) {
    displayValue = `-${formatted}`;
  }

  return (
    <span
      className={cn(
        alignRight && "text-right",
        tabular && "font-mono tabular-nums",
        isNegative && !parentheses && "text-destructive",
        className,
      )}
      title={compact ? formatINR(absValue) : undefined}
    >
      {displayValue}
    </span>
  );
}

/**
 * Money input component — accepts shorthand (5k, 2.5L, 1cr) and converts to decimal string.
 * Shows rupee prefix and Indian grouping while typing.
 */
export function MoneyInput({
  value,
  onChange,
  className,
  placeholder = "0.00",
  disabled = false,
  required = false,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
}) {
  const [displayState, setDisplayState] = React.useState(() => ({
    source: value,
    text: value,
  }));
  const displayValue =
    displayState.source === value ? displayState.text : value;
  const updateDisplayValue = (text: string) =>
    setDisplayState({ source: value, text });

  const parseShorthand = (input: string): string => {
    const trimmed = input.trim().toUpperCase();
    if (!trimmed) return "0";

    // Handle shorthand: k/K = thousand, L/l = lakh, Cr/cr = crore
    const shorthandMatch = trimmed.match(/^([\d.]+)\s*([KLM]?|CR?)?$/i);
    if (!shorthandMatch) return "0";

    const num = new Decimal(shorthandMatch[1] ?? "0");
    const suffix = shorthandMatch[2]?.toUpperCase();

    switch (suffix) {
      case "K":
        return num.mul(1000).toFixed(2);
      case "L":
        return num.mul(100000).toFixed(2);
      case "CR":
        return num.mul(10000000).toFixed(2);
      case "M":
        return num.mul(1000000).toFixed(2);
      default:
        return num.toFixed(2);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const parsed = parseShorthand(raw);
    updateDisplayValue(raw);
    onChange(parsed);
  };

  const handleBlur = () => {
    // On blur, format the display value properly
    const parsed = parseShorthand(displayValue);
    const formatted = formatINR(parsed);
    updateDisplayValue(formatted);
  };

  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-medium">
        ₹
      </span>
      <input
        type="text"
        value={displayValue}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className={cn(
          "pl-8 pr-4 py-2",
          "bg-background border border-input rounded-md",
          "font-mono tabular-nums text-right",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "placeholder:text-muted-foreground/50",
          error && "border-destructive focus-visible:ring-destructive",
          className,
        )}
        {...props}
      />
      {error && (
        <p className="mt-1 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

import React from "react";
