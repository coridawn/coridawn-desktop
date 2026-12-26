"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@coridawn/ui/components/ui/input-group";
import type {
  ControlSize,
  ControlVariant,
} from "@coridawn/ui/lib/control-styles";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { formatIndianDecimalString } from "@coridawn/ui/lib/inline-math";

export type DiscountFieldMode = "percent" | "flat" | "per_unit" | "free_qty";

const MODE_META: Record<
  DiscountFieldMode,
  { short: string; label: string; placeholder: string }
> = {
  percent: { short: "%", label: "Percent (%)", placeholder: "0" },
  flat: { short: "₹", label: "Flat (₹)", placeholder: "0.00" },
  per_unit: { short: "₹/u", label: "Per unit (₹/u)", placeholder: "0.00" },
  free_qty: { short: "+Free", label: "Free qty (+Free)", placeholder: "0" },
};

const MODES: readonly DiscountFieldMode[] = [
  "percent",
  "flat",
  "per_unit",
  "free_qty",
];

export interface DiscountFieldProps {
  id?: string;
  mode: DiscountFieldMode;
  value: string;
  onChange: (next: { mode: DiscountFieldMode; value: string }) => void;
  /** Optional line gross / qty used to render subtle deduction caption (`−₹X.XX` or `+N free`). */
  computedDeduction?: string | null;
  disabled?: boolean;
  invalid?: boolean;
  size?: ControlSize;
  variant?: ControlVariant;
  className?: string;
  "aria-label"?: string;
}

/**
 * Multi-mode inline discount control:
 * numeric input on the left + compact flush mode selector (`%` | `₹` | `₹/u` | `+Free`)
 * on the right, strictly styled with Coridawn `InputGroup` OKLCH tokens.
 */
export function DiscountField({
  id,
  mode,
  value,
  onChange,
  computedDeduction,
  disabled = false,
  invalid = false,
  size = "md",
  variant = "default",
  className,
  "aria-label": ariaLabel = "Discount",
}: DiscountFieldProps) {
  const caption = React.useMemo(() => {
    if (mode === "free_qty") {
      try {
        const d = new Decimal((value ?? "").trim() || "0");
        return d.gt(0) ? `+${d.toString()} free` : null;
      } catch {
        return null;
      }
    }
    if (!computedDeduction) return null;
    try {
      const d = new Decimal(computedDeduction);
      if (d.lte(0)) return null;
      return `−₹${formatIndianDecimalString(d.toFixed(2))}`;
    } catch {
      return null;
    }
  }, [computedDeduction, mode, value]);

  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <InputGroup invalid={invalid} size={size} variant={variant}>
        <InputGroupInput
          id={id}
          aria-label={ariaLabel}
          type="text"
          inputMode="decimal"
          value={value}
          disabled={disabled}
          placeholder={MODE_META[mode].placeholder}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
              onChange({ mode, value: raw });
            }
          }}
          className="min-w-0 text-right tabular-nums"
        />
        <InputGroupAddon align="inline-end" className="pr-1">
          <Select
            value={mode}
            disabled={disabled}
            onValueChange={(nextMode) => {
              if (
                nextMode === "percent" ||
                nextMode === "flat" ||
                nextMode === "per_unit" ||
                nextMode === "free_qty"
              ) {
                onChange({ mode: nextMode, value });
              }
            }}
          >
            <SelectTrigger
              aria-label="Discount mode"
              className="h-6 border-0 bg-surface-secondary px-1.5 text-xs font-medium text-foreground shadow-none hover:bg-surface-hover"
            >
              <SelectValue>{MODE_META[mode].short}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MODES.map((m) => (
                <SelectItem key={m} value={m}>
                  {MODE_META[m].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </InputGroupAddon>
      </InputGroup>
      {caption && (
        <p className="text-right text-xs text-muted-foreground tabular-nums">
          {caption}
        </p>
      )}
    </div>
  );
}
