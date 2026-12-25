"use client";

import * as React from "react";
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
 * PercentInput / PercentageInput component — accepts percentage or basis points input,
 * with optional clamping (e.g. `0–100`) and quick presets (e.g. GST slabs `["0","5","12","18","28"]`).
 */
export function PercentInput({
  value,
  onChange,
  className,
  placeholder = "0",
  disabled = false,
  readOnly = false,
  required = false,
  error,
  invalid,
  ai,
  min = "0",
  max = "100",
  presets,
  size = "md",
  variant = "default",
  displayAs = "percent",
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  error?: string;
  invalid?: boolean;
  ai?: boolean;
  min?: string;
  max?: string;
  presets?: readonly string[];
  size?: ControlSize;
  variant?: ControlVariant;
  displayAs?: "percent" | "bps";
  id?: string;
  "aria-label"?: string;
}) {
  const [isFocused, setIsFocused] = React.useState(false);
  const [text, setText] = React.useState(value);

  React.useEffect(() => {
    if (!isFocused) {
      setText(value);
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setText(raw);
  };

  const handleBlur = () => {
    setIsFocused(false);
    try {
      let d = new Decimal(text || "0");
      if (displayAs === "percent") {
        if (min !== undefined && d.lt(min)) d = new Decimal(min);
        if (max !== undefined && d.gt(max)) d = new Decimal(max);
      }
      const parsed = displayAs === "bps" ? d.div(100).toFixed(4) : d.toFixed(2);
      setText(parsed);
      onChange(parsed);
    } catch {
      setText(value);
    }
  };

  return (
    <div className={cn("relative flex min-w-0 flex-col gap-1", className)}>
      <InputGroup
        ai={ai}
        className="w-full"
        invalid={invalid ?? Boolean(error)}
        size={size}
        variant={variant}
      >
        <InputGroupInput
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={() => setIsFocused(true)}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          className="min-w-0 text-right tabular-nums"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText className="text-xs tabular-nums">
            {displayAs === "bps" ? "bps" : "%"}
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      {presets && presets.length > 0 && !disabled && !readOnly && (
        <div className="flex flex-wrap items-center gap-1">
          {presets.map((p) => {
            let active = false;
            try {
              active = new Decimal(value || "0").eq(p);
            } catch {
              active = false;
            }
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  const formatted = new Decimal(p).toFixed(2);
                  setText(formatted);
                  onChange(formatted);
                }}
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs tabular-nums transition-colors",
                  active
                    ? "bg-primary/15 font-medium text-primary"
                    : "bg-surface-secondary text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {p}%
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const PercentageInput = PercentInput;
