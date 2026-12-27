"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { formatNumber, normalizeNumberInput } from "@coridawn/i18n";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { cn } from "@coridawn/ui/lib/utils";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";

/**
 * Safely evaluates simple arithmetic expressions such as "500*2" or "18500-500"
 * using a pure recursive descent parser (no eval / Function).
 */
export function evaluateMathExpression(raw: string): string | null {
  const compact = raw.replace(/₹|\s+/g, "");
  const sanitized = compact.replace(
    /(?:\d[\d,]*(?:\.\d*)?|\.\d+)/g,
    (token) => normalizeNumberInput(token) ?? token,
  );
  if (!sanitized) return null;
  if (!/^[0-9+\-*/().]+$/.test(sanitized)) return null;

  let pos = 0;

  const parseExpression = (): Decimal | null => {
    let val = parseTerm();
    if (!val) return null;
    while (pos < sanitized.length) {
      const ch = sanitized[pos];
      if (ch === "+") {
        pos += 1;
        const rhs = parseTerm();
        if (!rhs) return null;
        val = val.plus(rhs);
      } else if (ch === "-") {
        pos += 1;
        const rhs = parseTerm();
        if (!rhs) return null;
        val = val.minus(rhs);
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): Decimal | null => {
    let val = parseFactor();
    if (!val) return null;
    while (pos < sanitized.length) {
      const ch = sanitized[pos];
      if (ch === "*") {
        pos += 1;
        const rhs = parseFactor();
        if (!rhs) return null;
        val = val.times(rhs);
      } else if (ch === "/") {
        pos += 1;
        const divisor = parseFactor();
        if (!divisor || divisor.isZero()) return null;
        val = val.div(divisor);
      } else {
        break;
      }
    }
    return val;
  };

  const parseFactor = (): Decimal | null => {
    const ch = sanitized[pos];
    if (ch === "+") {
      pos += 1;
      return parseFactor();
    }
    if (ch === "-") {
      pos += 1;
      const inner = parseFactor();
      return inner ? inner.neg() : null;
    }
    if (ch === "(") {
      pos += 1;
      const inner = parseExpression();
      if (sanitized[pos] === ")") pos += 1;
      return inner;
    }
    const start = pos;
    while (pos < sanitized.length && /[0-9.]/.test(sanitized[pos] ?? "")) {
      pos += 1;
    }
    if (start === pos) return null;
    try {
      return new Decimal(sanitized.slice(start, pos));
    } catch {
      return null;
    }
  };

  const result = parseExpression();
  if (pos !== sanitized.length || !result || !result.isFinite()) {
    return null;
  }
  return result.toString();
}

export interface InlineNumericProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  decimals?: number;
  className?: string;
  textClassName?: string;
  valueClassName?: string;
  align?: "left" | "right" | "center";
  aiFilled?: boolean;
  error?: string;
  invalid?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  dataTestId?: string;
  showCurrencySymbol?: boolean;
  min?: number;
  fullWidth?: boolean;
}

function InlineNumericBase({
  id,
  value,
  onChange,
  ariaLabel,
  placeholder = "0",
  decimals = 2,
  className,
  textClassName = "text-table",
  valueClassName,
  align = "right",
  aiFilled = false,
  error,
  invalid = false,
  onKeyDown,
  dataTestId,
  showCurrencySymbol = false,
  min = 0,
  fullWidth = false,
}: InlineNumericProps) {
  const effectiveTextClass = cn(textClassName, valueClassName);
  const hasError = invalid || Boolean(error);
  const [isEditing, setIsEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!isEditing) {
      setDraft(value);
    }
  }, [value, isEditing]);

  React.useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commit = React.useCallback(
    (rawInput: string) => {
      setIsEditing(false);
      const evaluated = evaluateMathExpression(rawInput);
      if (evaluated !== null) {
        const d = new Decimal(evaluated);
        const clamped = d.lt(min) ? new Decimal(min) : d;
        const formatted =
          decimals > 0
            ? clamped.toFixed(decimals)
            : clamped.isInteger()
              ? clamped.toString()
              : clamped.toDecimalPlaces(4).toString();
        onChange(formatted);
        setDraft(formatted);
      } else {
        setDraft(value);
      }
    },
    [decimals, min, onChange, value],
  );

  const displayFormatted = React.useMemo(() => {
    if (showCurrencySymbol) {
      const cleaned = evaluateMathExpression(value || "0") ?? "0";
      return formatInr(cleaned);
    }
    if (!value) return placeholder;
    try {
      const d = new Decimal(value);
      const visibleValue =
        decimals === 0 && !d.isInteger()
          ? d.toDecimalPlaces(3).toString()
          : d.toString();
      return formatNumber(visibleValue);
    } catch {
      return value;
    }
  }, [decimals, placeholder, showCurrencySymbol, value]);

  if (isEditing) {
    return (
      <div
        className={cn(
          "relative inline-flex items-center",
          fullWidth ? "w-full min-w-20" : "min-w-20",
          className,
        )}
      >
        <Input
          ref={inputRef}
          id={id}
          data-testid={dataTestId}
          aria-label={
        ariaLabel
          ? `${ariaLabel}: ${displayFormatted}`
          : displayFormatted
      }
          aria-invalid={hasError}
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            const liveVal = evaluateMathExpression(next);
            if (liveVal !== null && !/[+\-*/]$/.test(next.trim())) {
              onChange(liveVal);
            }
          }}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setDraft(value);
              setIsEditing(false);
            }
            onKeyDown?.(e);
          }}
          placeholder={placeholder}
          className={cn(
            "flex w-full items-center gap-1.5 rounded-control bg-surface text-foreground tabular-nums",
            align === "left"
              ? "justify-start text-left **:data-[slot=input]:text-left"
              : align === "center"
                ? "justify-center text-center **:data-[slot=input]:text-center"
                : "justify-end text-right **:data-[slot=input]:text-right",
            effectiveTextClass,
            hasError && "ring-destructive",
          )}
        />
      </div>
    );
  }

  return (
    <Button
      id={id}
      type="button"
      variant="tertiary"
      data-testid={dataTestId}
      aria-label={
        ariaLabel
          ? `${ariaLabel}: ${displayFormatted}`
          : displayFormatted
      }
      onClick={() => setIsEditing(true)}
      className={cn(
        "h-auto min-h-0 whitespace-nowrap rounded-control border-0 bg-transparent px-2 py-0.5 font-normal text-paper-foreground shadow-none tabular-nums transition-colors duration-150 motion-reduce:transition-none",
        fullWidth && "w-full",
        align === "left"
          ? "justify-start text-left"
          : align === "center"
            ? "justify-center text-center"
            : "justify-end text-right",
        "hover:bg-muted",
        aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
        hasError && "ring-1 ring-destructive bg-badge-critical/20",
        effectiveTextClass,
        className,
      )}
    >
      <span
        className={cn(
          "tabular-nums whitespace-nowrap",
          align === "left"
            ? "text-left"
            : align === "center"
              ? "text-center"
              : "text-right",
        )}
      >
        {displayFormatted}
      </span>
    </Button>
  );
}

export function InlineCurrencyInput(
  props: Omit<InlineNumericProps, "showCurrencySymbol" | "decimals"> & {
    decimals?: number;
  },
) {
  return (
    <InlineNumericBase
      showCurrencySymbol
      decimals={props.decimals ?? 2}
      {...props}
    />
  );
}

export function InlineNumberInput(
  props: Omit<InlineNumericProps, "showCurrencySymbol" | "decimals"> & {
    decimals?: number;
  },
) {
  return (
    <InlineNumericBase
      showCurrencySymbol={false}
      decimals={props.decimals ?? 0}
      {...props}
    />
  );
}
