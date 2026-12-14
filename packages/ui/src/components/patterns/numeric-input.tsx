"use client";

import * as React from "react";
import { Decimal } from "decimal.js";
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

export interface NumericInputProps {
  id?: string;
  name?: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  maxDecimals?: number;
  allowNegative?: boolean;
  min?: string;
  max?: string;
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

function normalizeNumericOnBlur(
  raw: string,
  options: {
    maxDecimals?: number;
    allowNegative: boolean;
    min?: string;
    max?: string;
  },
): string | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;

  let num: Decimal;
  try {
    num = new Decimal(cleaned);
  } catch {
    return null;
  }

  if (!options.allowNegative && num.isNegative()) {
    num = num.abs();
  }
  if (options.min !== undefined) {
    try {
      const minD = new Decimal(options.min);
      if (num.lt(minD)) num = minD;
    } catch {
      // ignore invalid min
    }
  }
  if (options.max !== undefined) {
    try {
      const maxD = new Decimal(options.max);
      if (num.gt(maxD)) num = maxD;
    } catch {
      // ignore invalid max
    }
  }

  if (options.maxDecimals !== undefined) {
    return num.toDecimalPlaces(options.maxDecimals).toString();
  }
  return num.toString();
}

/**
 * Tier 2 NumericInput — composes InputGroup with decimal.js precision,
 * optional prefix/suffix addons, and AI-state badge treatment.
 */
export function NumericInput({
  id,
  name,
  value,
  onChange,
  placeholder = "0",
  prefix,
  suffix,
  maxDecimals,
  allowNegative = false,
  min,
  max,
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
}: NumericInputProps): React.ReactElement {
  const isAiActive = ai ?? isAi ?? false;
  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(() => value ?? "");

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(value ?? "");
    }
  }, [value, isFocused]);

  const inputPattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;

  return (
    <InputGroup
      ai={isAiActive}
      className={cn(className)}
      invalid={invalid}
      size={size}
      variant={variant}
    >
      {prefix != null && (
        <InputGroupAddon align="inline-start">
          <InputGroupText>{prefix}</InputGroupText>
        </InputGroupAddon>
      )}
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
          const normalized = normalizeNumericOnBlur(draft, {
            maxDecimals,
            allowNegative,
            min,
            max,
          });
          setDraft(normalized ?? "");
          onChange(normalized);
        }}
        onChange={(e) => {
          const next = e.target.value.replace(/,/g, "");
          if (next === "" || inputPattern.test(next)) {
            setDraft(next);
            onChange(next === "" || next === "-" || next === "." ? null : next);
          }
        }}
        onFocus={() => setIsFocused(true)}
        placeholder={placeholder}
        readOnly={readOnly}
        required={required}
        type="text"
        value={draft}
      />
      {(suffix != null || isAiActive) && (
        <InputGroupAddon align="inline-end">
          {suffix != null && <InputGroupText>{suffix}</InputGroupText>}
          {isAiActive && (
            <Badge size="xs" variant="ai-light">
              AI
            </Badge>
          )}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
