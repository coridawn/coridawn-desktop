"use client";

import * as React from "react";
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
  evaluateInlineMathExpression,
  formatIndianDecimalString,
} from "@coridawn/ui/lib/inline-math";

export interface CurrencyInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  currencySymbol?: string;
  decimals?: number;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
  ai?: boolean;
  error?: string;
  caption?: React.ReactNode;
  size?: ControlSize;
  variant?: ControlVariant;
  className?: string;
  inputClassName?: string;
  "aria-label"?: string;
}

/**
 * Indian currency input built on `InputGroup`:
 * - Displays `₹` (or custom symbol) prefix inside the field.
 * - Right-aligned `tabular-nums`, Indian grouping (`1,25,000.00`) on blur.
 * - Raw numeric on focus for frictionless editing.
 * - Supports inline Decimal.js arithmetic (`=12*45`, `1180/1.18`, `2.5L`) on Enter/blur.
 */
export function CurrencyInput({
  id,
  value,
  onChange,
  currencySymbol = "₹",
  decimals = 2,
  placeholder = "0.00",
  disabled = false,
  readOnly = false,
  required = false,
  invalid,
  ai,
  error,
  caption,
  size = "md",
  variant = "default",
  className,
  inputClassName,
  "aria-label": ariaLabel,
}: CurrencyInputProps) {
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(value);

  React.useEffect(() => {
    if (!focused) setDraft(value);
  }, [focused, value]);

  const commitValue = React.useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setDraft("");
        onChange("");
        return;
      }
      const evaluated = evaluateInlineMathExpression(trimmed, decimals);
      if (evaluated !== null) {
        setDraft(evaluated);
        onChange(evaluated);
      } else {
        setDraft(value);
      }
    },
    [decimals, onChange, value],
  );

  const displayValue = focused
    ? draft
    : draft
      ? formatIndianDecimalString(draft, decimals)
      : "";

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <InputGroup
        ai={ai}
        invalid={invalid ?? Boolean(error)}
        size={size}
        variant={variant}
      >
        <InputGroupAddon align="inline-start">
          <InputGroupText className="text-xs font-medium text-muted-foreground select-none">
            {currencySymbol}
          </InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onFocus={() => {
            setDraft((value ?? "").replace(/,/g, ""));
            setFocused(true);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            // Live-propagate plain numbers immediately while allowing expressions until Enter/blur
            if (!next.trim()) {
              onChange("");
            } else if (/^-?\d*\.?\d+$/.test(next.trim())) {
              onChange(next.trim());
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && /[+\-*/()=kKlLrR]/.test(draft)) {
              e.preventDefault();
              commitValue(draft);
            }
          }}
          onBlur={() => {
            setFocused(false);
            commitValue(draft);
          }}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          className={cn(
            "min-w-0 text-right tabular-nums",
            inputClassName,
          )}
        />
      </InputGroup>
      {caption && !error && (
        <p className="text-xs text-muted-foreground tabular-nums">{caption}</p>
      )}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
