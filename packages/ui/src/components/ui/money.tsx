"use client";

import * as React from "react";
import { formatINR, formatINRCompact, formatNumber } from "@indisoftpro/i18n";
import { Decimal } from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";

export interface MoneyProps {
  /** The amount as a decimal string (e.g., "1234567.50") */
  value: string;
  /** Show in compact form (e.g., "₹12.35 L") with full value in tooltip */
  compact?: boolean;
  /** Show Dr/Cr suffix based on sign (only when Advanced mode explicitly asks for it) */
  showDrCr?: boolean;
  /** Show negative values in parentheses */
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
  /**
   * When false (e.g., opening stock value per DATA-01 / U8), negative numbers
   * are clamped to 0.00 and never displayed with a minus sign or red colour.
   */
  allowNegative?: boolean;
  /** Whether a negative value represents a loss / amount owed (renders danger red) */
  negativeDanger?: boolean;
}

/**
 * Money display component — handles Indian number formatting (lakh/crore),
 * tabular numerals, right alignment, and DATA-01 non-negative guard.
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
  allowNegative = true,
  negativeDanger = true,
}: MoneyProps) {
  let num: Decimal;
  try {
    num = new Decimal(value || "0");
  } catch {
    num = new Decimal(0);
  }
  if (!allowNegative && num.isNegative()) {
    num = new Decimal(0);
  }
  const isZero = num.isZero();
  const isNegative = num.isNegative();
  const absValue = num.abs().toFixed(decimals);

  if (isZero && zeroAsDash) {
    return (
      <span
        data-money=""
        className={cn(
          "text-muted-foreground",
          alignRight && "text-right",
          tabular && "tabular-nums",
          className,
        )}
      >
        —
      </span>
    );
  }

  const formatted = compact ? formatINRCompact(absValue) : formatINR(absValue);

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
      data-money=""
      className={cn(
        alignRight && "text-right",
        tabular && "tabular-nums",
        isNegative && !parentheses && negativeDanger && "text-destructive",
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
 */
export function MoneyInput({
  value,
  onChange,
  className,
  placeholder = "0.00",
  disabled = false,
  required = false,
  error,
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
  id?: string;
  "aria-label"?: string;
}) {
  const formatDisplay = React.useCallback((raw: string): string => {
    const cleaned = raw.trim().replace(/[₹,\s]/g, "");
    if (!cleaned) return "";
    try {
      return formatNumber(cleaned, 2);
    } catch {
      return raw;
    }
  }, []);

  const [isFocused, setIsFocused] = React.useState(false);
  const [prevValue, setPrevValue] = React.useState(value);
  const [text, setText] = React.useState(() => formatDisplay(value));

  if (value !== prevValue) {
    setPrevValue(value);
    if (!isFocused) {
      setText(formatDisplay(value));
    }
  }

  const parseShorthand = (input: string): string => {
    const trimmed = input
      .trim()
      .replace(/[₹,\s]/g, "")
      .toUpperCase();
    if (!trimmed) return "0.00";

    const shorthandMatch = /^(-?[\d.]+)\s*(K|L|CR|M)?$/i.exec(trimmed);
    if (!shorthandMatch) return "0.00";

    let num: Decimal;
    try {
      num = new Decimal(shorthandMatch[1] ?? "0");
    } catch {
      return "0.00";
    }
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

  return (
    <div className={cn("relative flex flex-col gap-1 w-full", className)}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute inset-y-0 inline-s-0 z-10 flex items-center ps-3 pe-1.5 text-label font-medium text-muted-foreground select-none">
          ₹
        </span>
        <Input
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={text}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          className="w-full [&_input]:ps-7 [&_input]:pe-3 [&_input]:text-left [&_input]:tabular-nums"
          onFocus={() => {
            setIsFocused(true);
            setText((curr) => curr.replace(/[₹,\s]/g, ""));
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setText(raw);
            onChange(parseShorthand(raw));
          }}
          onBlur={() => {
            setIsFocused(false);
            const parsed = parseShorthand(text);
            setText(formatDisplay(parsed));
            onChange(parsed);
          }}
        />
      </div>
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
