"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";

/**
 * Safely evaluates simple arithmetic expressions such as "500*2" or "18500-500"
 * using a pure recursive descent parser (no eval / Function).
 */
export function evaluateMathExpression(raw: string): string | null {
  const sanitized = raw.replace(/₹|,|\s+/g, "");
  if (!sanitized) return null;
  if (!/^[0-9+\-*/().]+$/.test(sanitized)) return null;

  let pos = 0;

  const parseExpression = (): number => {
    let val = parseTerm();
    while (pos < sanitized.length) {
      const ch = sanitized[pos];
      if (ch === "+") {
        pos += 1;
        val += parseTerm();
      } else if (ch === "-") {
        pos += 1;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < sanitized.length) {
      const ch = sanitized[pos];
      if (ch === "*") {
        pos += 1;
        val *= parseFactor();
      } else if (ch === "/") {
        pos += 1;
        const divisor = parseFactor();
        if (divisor === 0) return Number.NaN;
        val /= divisor;
      } else {
        break;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    const ch = sanitized[pos];
    if (ch === "+") {
      pos += 1;
      return parseFactor();
    }
    if (ch === "-") {
      pos += 1;
      return -parseFactor();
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
    if (start === pos) return Number.NaN;
    return Number(sanitized.slice(start, pos));
  };

  const result = parseExpression();
  if (pos !== sanitized.length || !Number.isFinite(result)) {
    return null;
  }
  return new Decimal(result).toString();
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
      return decimals === 0
        ? d.isInteger()
          ? d.toString()
          : d.toDecimalPlaces(3).toString()
        : d.toFixed(decimals);
    } catch {
      return value;
    }
  }, [decimals, placeholder, showCurrencySymbol, value]);

  if (isEditing) {
    return (
      <div
        className={cn(
          "relative inline-flex items-center",
          fullWidth ? "w-full" : "min-w-20",
          className,
        )}
      >
        <Input
          ref={inputRef}
          id={id}
          data-testid={dataTestId}
          aria-label={ariaLabel || placeholder}
          aria-invalid={hasError}
          type="text"
          inputMode="decimal"
          unstyled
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
            "flex w-full items-center rounded-control bg-surface px-2 py-0.5 text-foreground ring-1 ring-focus shadow-(--p-shadow-input-focus) tabular-nums transition-colors duration-150 motion-reduce:transition-none",
            align === "left"
              ? "justify-start text-left [&_[data-slot=input]]:text-left"
              : align === "center"
                ? "justify-center text-center [&_[data-slot=input]]:text-center"
                : "justify-end text-right [&_[data-slot=input]]:text-right",
            "[&_[data-slot=input]]:p-0 [&_[data-slot=input]]:h-auto [&_[data-slot=input]]:bg-transparent [&_[data-slot=input]]:text-inherit [&_[data-slot=input]]:font-[inherit]",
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
      variant="ghost"
      data-testid={dataTestId}
      aria-label={ariaLabel || placeholder}
      onClick={() => setIsEditing(true)}
      className={cn(
        "h-auto min-h-0 whitespace-nowrap rounded-control border-0 bg-transparent px-2 py-0.5 font-normal text-paper-foreground shadow-none tabular-nums transition-colors duration-150 motion-reduce:transition-none",
        fullWidth && "w-full",
        align === "left"
          ? "justify-start text-left"
          : align === "center"
            ? "justify-center text-center"
            : "justify-end text-right",
        "hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
        aiFilled && "bg-badge-ai/25 ring-1 ring-badge-ai-border/80",
        hasError && "ring-1 ring-destructive bg-badge-critical/20",
        effectiveTextClass,
        className,
      )}
    >
      <span
        className={cn(
          "tabular-nums whitespace-nowrap",
          align === "left" ? "text-left" : align === "center" ? "text-center" : "text-right",
        )}
      >
        {displayFormatted}
      </span>
    </Button>
  );
}

export function InlineCurrencyInput(props: Omit<InlineNumericProps, "showCurrencySymbol" | "decimals"> & { decimals?: number }) {
  return <InlineNumericBase showCurrencySymbol decimals={props.decimals ?? 2} {...props} />;
}

export function InlineNumberInput(props: Omit<InlineNumericProps, "showCurrencySymbol" | "decimals"> & { decimals?: number }) {
  return <InlineNumericBase showCurrencySymbol={false} decimals={props.decimals ?? 0} {...props} />;
}
