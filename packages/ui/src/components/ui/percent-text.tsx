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
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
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
  const [presetOpen, setPresetOpen] = React.useState(false);
  const [text, setText] = React.useState(value);
  const errorId = React.useId();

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

  const hasPresets =
    Boolean(presets && presets.length > 0) && !disabled && !readOnly;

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
          aria-describedby={error ? errorId : undefined}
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
        <InputGroupAddon
          align="inline-end"
          className={hasPresets ? "pr-1" : undefined}
        >
          {hasPresets ? (
            <Popover open={presetOpen} onOpenChange={setPresetOpen}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    aria-label="Choose tax preset"
                    className="inline-flex h-6 min-h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    {displayAs === "bps" ? "bps" : "%"}
                  </button>
                }
              />
              <PopoverPopup align="end" className="w-40 p-1.5">
                <div className="flex flex-col gap-0.5">
                  <span className="px-2 py-1 text-xs font-medium text-muted-foreground">
                    Quick rates
                  </span>
                  <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                    {presets!.map((p) => {
                      let active: boolean;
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
                            setPresetOpen(false);
                          }}
                          className={cn(
                            "min-h-6 rounded-md px-1.5 py-1 text-center text-xs tabular-nums transition-colors",
                            active
                              ? "bg-primary/15 font-medium text-primary"
                              : "bg-surface-secondary text-foreground hover:bg-surface-hover",
                          )}
                        >
                          {p}%
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-1 border-t border-border-subdued px-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setText("0.00");
                        onChange("0.00");
                        setPresetOpen(false);
                      }}
                      className="min-h-6 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      Exempt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setText("0.00");
                        onChange("0.00");
                        setPresetOpen(false);
                      }}
                      className="min-h-6 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      Nil-rated
                    </button>
                  </div>
                </div>
              </PopoverPopup>
            </Popover>
          ) : (
            <InputGroupText className="text-xs tabular-nums">
              {displayAs === "bps" ? "bps" : "%"}
            </InputGroupText>
          )}
        </InputGroupAddon>
      </InputGroup>
      {error && (
        <p id={errorId} className="text-destructive text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const PercentageInput = PercentInput;
