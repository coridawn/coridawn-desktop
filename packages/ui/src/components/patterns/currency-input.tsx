"use client";

import * as React from "react";
import { Decimal } from "decimal.js";
import { formatNumber } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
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
import { cn } from "@coridawn/ui/lib/utils";

export interface CurrencyInputProps {
  id?: string;
  name?: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  currencySymbol?: string;
  decimals?: number;
  allowNegative?: boolean;
  size?: ControlSize;
  variant?: ControlVariant;
  invalid?: boolean;
  /** Semantic AI-assisted state. */
  ai?: boolean;
  /** @deprecated Use `ai` instead. */
  isAi?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  autoFocus?: boolean;
  "aria-label"?: string;
  className?: string;
}

function parseCurrencyShorthand(
  raw: string,
  decimals: number,
  allowNegative: boolean,
): string | null {
  const cleaned = raw
    .trim()
    .replace(/[₹,\s]/g, "")
    .toUpperCase();
  if (!cleaned) return null;

  const match = /^(-?[\d.]+)\s*(K|L|CR|M)?$/i.exec(cleaned);
  if (!match) return null;

  let num: Decimal;
  try {
    num = new Decimal(match[1] ?? "0");
  } catch {
    return null;
  }

  if (!allowNegative && num.isNegative()) {
    num = num.abs();
  }

  const suffix = match[2]?.toUpperCase();
  switch (suffix) {
    case "K":
      return num.mul(1000).toFixed(decimals);
    case "L":
      return num.mul(100000).toFixed(decimals);
    case "CR":
      return num.mul(10000000).toFixed(decimals);
    case "M":
      return num.mul(1000000).toFixed(decimals);
    default:
      return num.toFixed(decimals);
  }
}

function formatCurrencyDisplay(
  raw: string | null | undefined,
  decimals: number,
): string {
  if (raw == null || raw === "") return "";
  const cleaned = raw.trim().replace(/[₹,\s]/g, "");
  if (!cleaned) return "";
  try {
    return formatNumber(cleaned, decimals);
  } catch {
    return raw;
  }
}

/**
 * Tier 2 CurrencyInput — composes InputGroup with decimal.js precision,
 * Indian lakh/crore display formatting, and shorthand parsing (5k, 2.5L, 1cr).
 */
export function CurrencyInput({
  id,
  name,
  value,
  onChange,
  placeholder = "0.00",
  currencySymbol = "₹",
  decimals = 2,
  allowNegative = false,
  size = "md",
  variant = "default",
  invalid,
  ai,
  isAi,
  disabled = false,
  readOnly = false,
  required = false,
  autoFocus = false,
  "aria-label": ariaLabel,
  className,
}: CurrencyInputProps): React.ReactElement {
  const isAiActive = ai ?? isAi ?? false;
  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(() =>
    formatCurrencyDisplay(value, decimals),
  );

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(formatCurrencyDisplay(value, decimals));
    }
  }, [value, decimals, isFocused]);

  return (
    <InputGroup
      ai={isAiActive}
      className={cn(className)}
      invalid={invalid}
      size={size}
      variant={variant}
    >
      <InputGroupAddon align="inline-start">
        <InputGroupText className="font-medium">
          {currencySymbol}
        </InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        className="text-left tabular-nums"
        disabled={disabled}
        id={id}
        inputMode="decimal"
        name={name}
        onBlur={() => {
          setIsFocused(false);
          const parsed = parseCurrencyShorthand(draft, decimals, allowNegative);
          setDraft(formatCurrencyDisplay(parsed, decimals));
          onChange(parsed);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() === "") {
            onChange(null);
          }
        }}
        onFocus={() => {
          setIsFocused(true);
          setDraft((curr) => curr.replace(/[₹,\s]/g, ""));
        }}
        placeholder={placeholder}
        readOnly={readOnly}
        required={required}
        type="text"
        value={draft}
      />
      {isAiActive && (
        <InputGroupAddon align="inline-end">
          <Badge size="xs" variant="ai-light">
            AI
          </Badge>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
