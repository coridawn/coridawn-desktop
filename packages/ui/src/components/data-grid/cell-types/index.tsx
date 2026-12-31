"use client";

/**
 * Cell type renderers and editors for the DataGrid.
 * Each cell type has a renderer (for display) and an editor (for inline editing).
 */

import React, { useState, useRef, useEffect } from "react";
import Decimal from "decimal.js";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@coridawn/ui/components/ui/popover";
import { Input } from "@coridawn/ui/components/ui/input";
import { Calendar } from "@coridawn/ui/components/ui/calendar";
import { cn } from "@coridawn/ui/lib/utils";
import {
  XIcon,
  PlusIcon,
  ExternalLinkIcon,
  PaperclipIcon,
  StarIcon,
  TrendingUpIcon,
  CheckIcon,
  SearchIcon,
  ExpandCellIcon,
} from "@coridawn/ui/components/ui/icons";
import type {
  BadgeStatusVariant,
  CellRendererProps,
  CellEditorProps,
  CellType,
  CellTypeConfig,
  ColumnDataType,
  SelectOptionItem,
} from "../types";
import { parseExpression } from "../utils/expressionParser";

/**
 * Strips insignificant trailing zeros from Postgres numeric strings using decimal.js.
 * E.g. "72000.000000" -> "72000", "72000.500000" -> "72000.50", "0.000000" -> "0".
 */
export function stripTrailingZeros(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).replace(/,/g, "").replace(/[₹\s]/g, "").trim();
  if (!str) return "";
  try {
    const dec = new Decimal(str);
    if (!dec.isFinite()) return str;
    if (dec.isZero()) return "0";
    // Preserve up to 2 decimals when a non-integer has tenths (e.g. 72000.5 -> 72000.50),
    // otherwise trim trailing zeros past the decimal point.
    const normalized = dec.toFixed();
    if (!normalized.includes(".")) return normalized;
    const trimmed = normalized.replace(/\.?0+$/, "");
    const [intPart = "0", fracPart] = trimmed.split(".");
    if (!fracPart) return intPart;
    if (fracPart.length === 1) return `${intPart}.${fracPart}0`;
    return `${intPart}.${fracPart}`;
  } catch {
    return str;
  }
}

// ============================================================================
// Type definitions
// ============================================================================

export interface CellTypeDefinition {
  type: CellType;
  render: (props: CellRendererProps) => React.ReactNode;
  edit?: (props: CellEditorProps) => React.ReactNode;
  getValue?: (value: unknown) => unknown;
  validate?: (value: unknown, config?: CellTypeConfig) => string | null;
}

export interface CellTypeRegistry {
  [key: string]: CellTypeDefinition;
}

// ============================================================================
// Utility functions
// ============================================================================

function toString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "string" ? parseFloat(value) : (value as number);
  return isNaN(num) ? null : num;
}

function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(String(value));
  return isNaN(date.getTime()) ? null : date;
}

function formatDate(value: unknown): string {
  const date = toDate(value);
  if (!date) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatDateTime(value: unknown): string {
  const date = toDate(value);
  if (!date) return "";
  return `${formatDate(date)}, ${date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
}

function formatDateInputValue(value: unknown): string {
  return toDate(value)?.toISOString().split("T")[0] ?? "";
}

function formatNumber(value: unknown, decimals = 2): string {
  const num = toNumber(value);
  if (num === null) return "";
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCurrency(value: unknown, symbol = "₹"): string {
  const num = toNumber(value);
  if (num === null) return "";
  return `${symbol}${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPercent(value: unknown): string {
  const num = toNumber(value);
  if (num === null) return "";
  return `${num.toFixed(2)}%`;
}

type BadgeVariant = NonNullable<React.ComponentProps<typeof Badge>["variant"]>;

function getStatusVariant(
  value: unknown,
  variants?: Record<string, BadgeVariant>,
): BadgeVariant {
  if (!variants) return "default";
  return variants[toString(value)] ?? "default";
}

// ============================================================================
// Cell Renderers
// ============================================================================

const renderers: Record<
  CellType,
  (props: CellRendererProps) => React.ReactNode
> = {
  text: ({ value }) => String(value ?? ""),

  longText: ({ value }) => (
    <div
      className="max-w-xs truncate tooltip-trigger"
      title={String(value ?? "")}
    >
      {String(value ?? "")}
    </div>
  ),

  number: ({ value, column }) => {
    const decimals = column.cellTypeConfig?.decimalPlaces ?? 2;
    return (
      <span className="tabular-nums text-right">
        {formatNumber(value, decimals)}
      </span>
    );
  },

  money: ({ value, column }) => {
    const currency = column.cellTypeConfig?.currency ?? "INR";
    const symbol = currency === "INR" ? "₹" : currency;
    return (
      <span className="tabular-nums text-right">
        {formatCurrency(value, symbol)}
      </span>
    );
  },

  quantity: ({ value, column }) => {
    const unit = column.cellTypeConfig?.unit;
    const decimals = column.cellTypeConfig?.decimalPlaces ?? 3;
    const formatted = formatNumber(value, decimals);
    return unit ? (
      <span className="tabular-nums text-right">
        {formatted} <span className="text-muted-foreground ml-1">{unit}</span>
      </span>
    ) : (
      <span className="tabular-nums text-right">{formatted}</span>
    );
  },

  percent: ({ value }) => (
    <span className="tabular-nums text-right">{formatPercent(value)}</span>
  ),

  date: ({ value }) => (
    <span className="text-left tabular-nums">{formatDate(value)}</span>
  ),

  dateTime: ({ value }) => (
    <span className="text-left tabular-nums">{formatDateTime(value)}</span>
  ),

  boolean: ({ value }) => (
    <div className="flex items-center justify-start">
      <Checkbox
        checked={value === true || value === "true" || value === 1}
        disabled
        aria-label={value ? "True" : "False"}
      />
    </div>
  ),

  status: ({ value, column }) => {
    const variant = getStatusVariant(
      String(value ?? ""),
      column.statusVariants,
    );
    return (
      <Badge variant={variant} className="inline-flex">
        {String(value ?? "")
          .charAt(0)
          .toUpperCase() + String(value ?? "").slice(1)}
      </Badge>
    );
  },

  tags: ({ value }) => {
    const tags = Array.isArray(value)
      ? value
      : String(value ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
    return (
      <div className="flex flex-wrap gap-1">
        {tags.map((tag, i) => (
          <Badge key={i} variant="secondary" className="gap-1">
            {tag}
          </Badge>
        ))}
      </div>
    );
  },

  reference: ({ value, column }) => {
    const label = column.cellTypeConfig?.referenceEntity
      ? `${column.cellTypeConfig.referenceEntity}: `
      : "";
    return (
      <span
        className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
        title="Click to open"
      >
        {label}
        {String(value ?? "")}
        <ExternalLinkIcon className="h-3 w-3 opacity-50" />
      </span>
    );
  },

  avatar: ({ value }) => {
    const name = String(value ?? "");
    const initials = name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
    const colors = [
      "bg-chart-1",
      "bg-chart-2",
      "bg-chart-3",
      "bg-chart-4",
      "bg-chart-5",
    ];
    const color = colors[name.length % colors.length];
    return (
      <div className="flex items-center gap-2">
        <div
          className={cn(
            "w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium text-invert-foreground",
            color,
          )}
        >
          {initials}
        </div>
        <span>{name}</span>
      </div>
    );
  },

  attachment: ({ value }) => {
    const count = Array.isArray(value)
      ? value.length
      : parseInt(String(value ?? "0"), 10);
    return (
      <div className="flex items-center gap-1 text-muted-foreground">
        <PaperclipIcon className="size-4" />
        <span>{count}</span>
      </div>
    );
  },

  progress: ({ value, column }) => {
    const num =
      typeof value === "string" ? parseFloat(value) : (value as number);
    const min = column.cellTypeConfig?.min ?? 0;
    const max = column.cellTypeConfig?.max ?? 100;
    const percentage = Math.max(
      0,
      Math.min(100, ((num - min) / (max - min)) * 100),
    );
    return (
      <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${percentage}%` }}
        />
      </div>
    );
  },

  sparkline: () => {
    return (
      <div className="w-24 h-8 relative" title="Sparkline">
        <TrendingUpIcon className="h-4 w-4 text-muted-foreground" />
      </div>
    );
  },

  rating: ({ value }) => {
    const num =
      typeof value === "string" ? parseFloat(value) : (value as number);
    const stars = Math.round(Math.max(0, Math.min(5, num)));
    return (
      <div className="flex items-center gap-0.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <StarIcon
            key={i}
            className={cn(
              "h-4 w-4",
              i < stars ? "fill-current text-chart-4" : "text-muted-foreground",
            )}
          />
        ))}
      </div>
    );
  },

  drCrBalance: ({ value }) => {
    const num =
      typeof value === "string" ? parseFloat(value) : (value as number);
    const isDr = num >= 0;
    return (
      <span
        className={cn(
          "tabular-nums font-medium",
          isDr ? "text-success" : "text-destructive",
        )}
      >
        {formatCurrency(Math.abs(num))} {isDr ? "Dr" : "Cr"}
      </span>
    );
  },

  ageingBucket: ({ value }) => {
    const bucket = String(value ?? "");
    const colors: Record<string, string> = {
      "0-30": "text-success",
      "31-60": "text-chart-4",
      "61-90": "text-warning",
      "90+": "text-destructive",
    };
    return (
      <Badge variant="outline" className={colors[bucket] ?? ""}>
        {bucket}
      </Badge>
    );
  },

  stockLevel: ({ value, column }) => {
    const num =
      typeof value === "string" ? parseFloat(value) : (value as number);
    const min = column.cellTypeConfig?.min ?? 0;
    const max = column.cellTypeConfig?.max ?? 100;
    const percentage = Math.max(0, Math.min(100, (num / max) * 100));
    const isLow = num <= min;
    return (
      <div className="flex items-center gap-2">
        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
          <div
            className={cn(
              "h-full transition-all duration-300",
              isLow ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${percentage}%` }}
          />
        </div>
        <span
          className={cn(
            "tabular-nums text-xs",
            isLow ? "text-destructive" : "",
          )}
        >
          {formatNumber(num, 0)}
        </span>
      </div>
    );
  },

  gstRate: ({ value }) => {
    const rate = String(value ?? "");
    return (
      <Badge variant="secondary" className="text-xs">
        {rate}%
      </Badge>
    );
  },

  custom: ({ value, column }) => {
    if (column.cellRenderer) {
      return column.cellRenderer({
        value,
        row: {},
        column,
        isEditing: false,
        isSelected: false,
        isFocused: false,
      });
    }
    return String(value ?? "");
  },
};

// ============================================================================
// Cell Editors
// ============================================================================

function TextEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [localValue, setLocalValue] = useState(() => {
    if (column?.meta?.formatEditValue) {
      return column.meta.formatEditValue(value, row);
    }
    if (column?.formatEditValue) {
      return column.formatEditValue(value, row);
    }
    return String(value ?? "");
  });

  useEffect(() => {
    ref.current?.focus();
    const len = ref.current?.value.length ?? 0;
    if (len > 1) {
      ref.current?.select();
    } else {
      ref.current?.setSelectionRange(len, len);
    }
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === "Tab") {
      return;
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <input
      ref={ref}
      type="text"
      aria-label={column?.label ?? column?.meta?.label ?? "Edit cell"}
      value={localValue}
      onChange={(e) => {
        setLocalValue(e.target.value);
        onChange(e.target.value);
      }}
      onKeyDown={handleKeyDown}
      onBlur={onCommit}
      className="cd-grid-cell-editor-flush text-left"
    />
  );
}

function LongTextEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const len = ref.current?.value.length ?? 0;
    ref.current?.setSelectionRange(len, len);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onCommit();
    }
  };

  return (
    <div
      className="cd-grid-cell-popout"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-grid-border px-2.5 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {column?.label ?? column?.meta?.label ?? "Notes"}
        </span>
        <span
          className="inline-flex items-center gap-1 text-xs text-muted-foreground"
          title="Press Esc to cancel or click outside to save"
        >
          <ExpandCellIcon className="size-3" aria-hidden="true" />
          <span>Shift+Space</span>
        </span>
      </div>
      <textarea
        ref={ref}
        aria-label={column?.label ?? column?.meta?.label ?? "Edit cell"}
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={onCommit}
        className="min-h-24 w-full flex-1 resize-y border-0 bg-transparent p-2.5 text-sm leading-relaxed text-foreground outline-none"
        rows={4}
      />
    </div>
  );
}

function resolveNumericEditValue(
  rawInput: string,
  decimals: number,
  parseFn?: (input: string) => unknown,
): string {
  const cleaned = rawInput.replace(/,/g, "").replace(/[₹\s]/g, "").trim();
  if (!cleaned) return "";
  if (parseFn) {
    const parsed = parseFn(cleaned);
    return parsed === null || parsed === undefined ? "" : String(parsed);
  }
  const exprResult = parseExpression(cleaned);
  if (exprResult.success) {
    try {
      return new Decimal(exprResult.value).toFixed(decimals);
    } catch {
      return cleaned;
    }
  }
  try {
    const dec = new Decimal(cleaned);
    return dec.isFinite() ? dec.toFixed(decimals) : cleaned;
  } catch {
    return cleaned;
  }
}

function NumberEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused: _isFocused,
  currencyPrefix,
}: CellEditorProps & { currencyPrefix?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const formatFn = column?.meta?.formatEditValue ?? column?.formatEditValue;
  const parseFn = column?.meta?.parseEditValue ?? column?.parseEditValue;
  const [localValue, setLocalValue] = useState(() =>
    formatFn ? formatFn(value, row) : stripTrailingZeros(value),
  );
  const decimals = column?.cellTypeConfig?.decimalPlaces ?? 2;

  useEffect(() => {
    ref.current?.focus();
    const len = ref.current?.value.length ?? 0;
    if (len > 1) {
      ref.current?.select();
    } else {
      ref.current?.setSelectionRange(len, len);
    }
  }, []);

  const syncParsed = (raw: string) => {
    const resolved = resolveNumericEditValue(
      raw,
      decimals,
      parseFn ? (inp) => parseFn(inp, row) : undefined,
    );
    onChange(resolved);
    return resolved;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === "Tab") {
      syncParsed(localValue);
      return;
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value);
    onChange(e.target.value);
  };

  if (currencyPrefix) {
    return (
      <div className="flex h-full w-full items-center bg-transparent">
        <span
          aria-hidden="true"
          className="select-none ps-3 text-label text-muted-foreground"
        >
          {currencyPrefix}
        </span>
        <input
          ref={ref}
          type="text"
          inputMode="decimal"
          aria-label={column?.label ?? column?.meta?.label ?? "Edit amount"}
          value={localValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            syncParsed(localValue);
            onCommit();
          }}
          className="cd-grid-cell-editor-flush min-w-0 flex-1 ps-1 text-right tabular-nums"
          placeholder="0"
        />
      </div>
    );
  }

  return (
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      aria-label={column?.label ?? column?.meta?.label ?? "Edit number"}
      value={localValue}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        syncParsed(localValue);
        onCommit();
      }}
      className="cd-grid-cell-editor-flush text-right tabular-nums"
      placeholder="0"
    />
  );
}

function MoneyEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  const symbol =
    column?.meta?.currencySymbol ??
    column?.currencySymbol ??
    (column?.cellTypeConfig?.currency === "USD" ? "$" : "₹");
  return (
    <NumberEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
      currencyPrefix={symbol}
    />
  );
}

function QuantityEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  return (
    <NumberEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

function PercentEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  return (
    <NumberEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

function DateEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [inputState, setInputState] = useState(() => ({
    source: value,
    text: formatDateInputValue(value),
  }));
  const localValue =
    inputState.source === value ? inputState.text : formatDateInputValue(value);
  const updateLocalValue = (text: string) =>
    setInputState({ source: value, text });
  const [showCalendar, setShowCalendar] = useState(false);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onChange(localValue);
      onCommit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onChange(localValue);
      onCommit();
    }
  };

  const handleDateSelect = (date: Date) => {
    const isoString = date.toISOString();
    const datePart = isoString.split("T")[0];
    if (datePart) {
      updateLocalValue(datePart);
      onChange(datePart);
    }
    onCommit();
    setShowCalendar(false);
  };

  return (
    <Popover open={showCalendar} onOpenChange={setShowCalendar}>
      <PopoverTrigger
        render={
          <Input
            ref={ref}
            value={localValue}
            onChange={(e) => updateLocalValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setShowCalendar(true)}
            onBlur={(e) => {
              // Delay to allow calendar click
              setTimeout(() => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  if (localValue) {
                    onChange(localValue);
                  }
                  onCommit();
                }
              }, 100);
            }}
            className="w-full h-full bg-transparent border-0 focus:ring-0 text-sm"
            placeholder="dd/mm/yyyy"
          />
        }
      />
      <PopoverContent className="p-2" side="bottom" align="start">
        <Calendar
          mode="single"
          selected={localValue ? new Date(localValue) : undefined}
          onSelect={handleDateSelect}
          required
        />
      </PopoverContent>
    </Popover>
  );
}

function DateTimeEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  // For now, use date editor with time input
  return (
    <DateEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

function BooleanEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Tab") {
      e.preventDefault();
      const newValue = !(value === true || value === "true" || value === 1);
      onChange(newValue);
      onCommit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className="flex items-center justify-center h-full">
      <Checkbox
        ref={ref}
        checked={value === true || value === "true" || value === 1}
        onCheckedChange={(checked) => {
          onChange(checked);
        }}
        onKeyDown={handleKeyDown}
        onBlur={onCommit}
        className="mt-0"
      />
    </div>
  );
}

function StatusEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const options: SelectOptionItem[] = React.useMemo(() => {
    const explicit = column?.meta?.selectOptions ?? column?.selectOptions;
    if (explicit && explicit.length > 0) return explicit;
    const enumVals = column?.meta?.enumValues ?? column?.enumValues;
    if (enumVals && enumVals.length > 0) {
      return enumVals.map((ev) => ({
        value: ev.value,
        label: ev.label,
        variant: (column?.meta?.statusVariants?.[ev.value] ??
          column?.statusVariants?.[ev.value] ??
          "secondary") as BadgeStatusVariant,
      }));
    }
    const variants =
      column?.meta?.statusVariants ?? column?.statusVariants ?? {};
    return Object.entries(variants).map(([key, variant]) => ({
      value: key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      variant: variant as BadgeStatusVariant,
    }));
  }, [column]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  const currentStr = String(value ?? "");

  useEffect(() => {
    const t = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const selectOption = (opt: SelectOptionItem) => {
    onChange(opt.value);
    setOpen(false);
    // Defer commit slightly so React state & inlineEdit ref receive opt.value first
    window.setTimeout(() => onCommit(), 0);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onCancel();
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            className="flex h-full w-full items-center justify-between gap-2 px-3 text-left text-label text-foreground outline-none"
          >
            <span className="truncate">
              {options.find((o) => o.value === currentStr)?.label ??
                (currentStr || "Select…")}
            </span>
          </button>
        }
      />
      <PopoverContent
        align="start"
        sideOffset={2}
        className="w-56 p-1.5"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center gap-1.5 border-b border-grid-border px-2 pb-1.5">
          <SearchIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                const picked = filtered[activeIdx];
                if (picked) selectOption(picked);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                onCancel();
              }
            }}
            placeholder="Find an option..."
            aria-label="Filter options"
            className="w-full border-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          role="listbox"
          aria-label={column?.label ?? "Options"}
          className="flex max-h-56 flex-col gap-0.5 overflow-y-auto"
        >
          {filtered.length === 0 ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">
              No matching options
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected =
                opt.value === currentStr || opt.label === currentStr;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => selectOption(opt)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs transition-colors",
                    idx === activeIdx
                      ? "bg-surface-hover"
                      : "hover:bg-surface-hover",
                  )}
                >
                  <Badge variant={opt.variant ?? "secondary"}>
                    {opt.label}
                  </Badge>
                  {isSelected && (
                    <CheckIcon
                      className="size-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function TagsEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [tags, setTags] = useState<string[]>(() => {
    if (Array.isArray(value)) return value;
    return String(value ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  });
  const [inputValue, setInputValue] = useState("");

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const addTag = () => {
    const tag = inputValue.trim();
    if (tag && !tags.includes(tag)) {
      const newTags = [...tags, tag];
      setTags(newTags);
      onChange(newTags);
      setInputValue("");
    }
  };

  const removeTag = (tag: string) => {
    const newTags = tags.filter((t) => t !== tag);
    setTags(newTags);
    onChange(newTags);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      addTag();
      onCommit();
    } else if (e.key === "Backspace" && !inputValue && tags.length > 0) {
      const lastTag = tags[tags.length - 1];
      if (lastTag) removeTag(lastTag);
    }
  };

  const handleBlur = () => {
    addTag();
    onCommit();
  };

  return (
    <div className="flex flex-wrap gap-1 p-1 h-full">
      {tags.map((tag) => (
        <Badge key={tag} variant="secondary" className="gap-1">
          {tag}
          <button
            type="button"
            onClick={() => removeTag(tag)}
            className="ml-1 p-0 hover:opacity-70"
          >
            <XIcon className="h-3 w-3" />
          </button>
        </Badge>
      ))}
      <Input
        ref={ref}
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        className="flex-1 min-w-25 h-6 text-xs py-0"
        placeholder="Add tag..."
      />
    </div>
  );
}

function ReferenceEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);
  const entity = column?.cellTypeConfig?.referenceEntity;
  const allowCreate = column?.cellTypeConfig?.allowCreate;
  const [searchValue, setSearchValue] = useState(String(value ?? ""));
  const [showDropdown, setShowDropdown] = useState(false);
  // In real implementation, this would fetch from API
  const mockOptions = [
    { value: "1", label: "Sharma Traders" },
    { value: "2", label: "Gupta Steel" },
    { value: "3", label: "Mehta & Sons" },
    { value: "4", label: "Patel Enterprises" },
    { value: "5", label: "Singh Brothers" },
  ];

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const filteredOptions = mockOptions.filter((opt) =>
    opt.label.toLowerCase().includes(searchValue.toLowerCase()),
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
      setShowDropdown(false);
    } else if (e.key === "Tab") {
      e.preventDefault();
      onCommit();
      setShowDropdown(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setShowDropdown(true);
    }
  };

  const handleSelect = (option: { value: string; label: string }) => {
    onChange(option.value);
    setSearchValue(option.label);
    onCommit();
    setShowDropdown(false);
  };

  return (
    <div className="relative">
      <Input
        ref={ref}
        value={searchValue}
        onChange={(e) => {
          setSearchValue(e.target.value);
          setShowDropdown(true);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => setShowDropdown(true)}
        onBlur={(e) => {
          setTimeout(() => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              onCommit();
              setShowDropdown(false);
            }
          }, 100);
        }}
        className="w-full h-full bg-transparent border-0 focus:ring-0 text-sm"
        placeholder={`Search ${entity ?? "reference"}...`}
      />
      {showDropdown && (
        <div className="absolute z-10 w-full mt-1 rounded-popover border-0 bg-popover shadow-popover max-h-60 overflow-auto">
          {filteredOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => handleSelect(opt)}
              className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
            >
              {opt.label}
            </button>
          ))}
          {allowCreate &&
            searchValue &&
            !filteredOptions.some((o) => o.label === searchValue) && (
              <button
                onClick={() => {
                  onChange(searchValue);
                  onCommit();
                  setShowDropdown(false);
                }}
                className="w-full px-3 py-2 text-left text-sm text-primary hover:bg-accent flex items-center gap-2"
              >
                <PlusIcon className="h-3 w-3" />
                Create "{searchValue}"
              </button>
            )}
        </div>
      )}
    </div>
  );
}

function AvatarEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  return (
    <TextEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

function ProgressEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  return (
    <NumberEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

function RatingEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [rating, setRating] = useState(() => {
    const num =
      typeof value === "string" ? parseFloat(value) : (value as number);
    return Math.round(Math.max(0, Math.min(5, num)));
  });

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setRating((r) => Math.min(5, r + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setRating((r) => Math.max(0, r - 1));
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      onChange(rating);
      onCommit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div
      ref={ref}
      className="flex items-center gap-1 h-full"
      onKeyDown={handleKeyDown}
      onBlur={onCommit}
      tabIndex={0}
      role="spinbutton"
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={rating}
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <button
          key={i}
          type="button"
          onClick={() => {
            setRating(i + 1);
            onChange(i + 1);
            onCommit();
          }}
          className={cn(
            "p-0.5",
            i < rating ? "text-chart-4" : "text-muted-foreground",
          )}
        >
          <StarIcon className="h-5 w-5" />
        </button>
      ))}
    </div>
  );
}

// Custom editors would be provided by the user
function CustomEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row,
  column,
  isFocused,
}: CellEditorProps) {
  if (column?.cellEditor) {
    return column.cellEditor({
      value,
      row,
      column,
      onChange,
      onCommit,
      onCancel,
      isFocused,
    });
  }
  return (
    <TextEditor
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      row={row}
      column={column}
      isFocused={isFocused}
    />
  );
}

const editors: Record<CellType, (props: CellEditorProps) => React.ReactNode> = {
  text: TextEditor,
  longText: LongTextEditor,
  number: NumberEditor,
  money: MoneyEditor,
  quantity: QuantityEditor,
  percent: PercentEditor,
  date: DateEditor,
  dateTime: DateTimeEditor,
  boolean: BooleanEditor,
  status: StatusEditor,
  tags: TagsEditor,
  reference: ReferenceEditor,
  avatar: AvatarEditor,
  attachment: () => null, // Not editable
  progress: ProgressEditor,
  sparkline: () => null, // Not editable
  rating: RatingEditor,
  drCrBalance: () => null, // Not editable - computed
  ageingBucket: () => null, // Not editable - computed
  stockLevel: () => null, // Not editable - computed
  gstRate: () => null, // Not editable - computed
  custom: CustomEditor,
};

// ============================================================================
// Registry
// ============================================================================

export const cellTypeRegistry: CellTypeRegistry = {};

Object.keys(renderers).forEach((type) => {
  cellTypeRegistry[type] = {
    type: type as CellType,
    render: renderers[type as CellType],
    edit: editors[type as CellType],
  };
});

export function getCellRenderer(
  type: CellType,
): (props: CellRendererProps) => React.ReactNode {
  return renderers[type] ?? renderers.text;
}

const NON_EDITABLE_CELL_TYPES = new Set<CellType>([
  "attachment",
  "sparkline",
  "drCrBalance",
  "ageingBucket",
  "stockLevel",
  "gstRate",
]);

/** Returns false for computed/read-only cell types whose default editor returns null. */
export function isCellTypeEditable(type: CellType): boolean {
  return !NON_EDITABLE_CELL_TYPES.has(type);
}

export function getCellEditor(
  type: CellType,
): ((props: CellEditorProps) => React.ReactNode | null) | undefined {
  if (NON_EDITABLE_CELL_TYPES.has(type)) return undefined;
  return editors[type] ?? editors.text;
}

export function registerCellType(definition: CellTypeDefinition) {
  cellTypeRegistry[definition.type] = definition;
  renderers[definition.type] = definition.render;
  if (definition.edit) {
    editors[definition.type] = definition.edit;
  }
}

export function getCellTypeFromDataType(dataType: ColumnDataType): CellType {
  const mapping: Record<ColumnDataType, CellType> = {
    text: "text",
    number: "number",
    date: "date",
    currency: "money",
    status: "status",
    enum: "status",
    boolean: "boolean",
    documentNumber: "text",
    party: "text",
    percent: "percent",
    quantity: "quantity",
    dateTime: "dateTime",
    reference: "reference",
    avatar: "avatar",
    attachment: "attachment",
    progress: "progress",
    sparkline: "sparkline",
    rating: "rating",
    drCrBalance: "drCrBalance",
    ageingBucket: "ageingBucket",
    stockLevel: "stockLevel",
    gstRate: "gstRate",
    title: "text",
    longText: "longText",
    note: "longText",
    qty: "quantity",
    money: "money",
    tax: "gstRate",
    datetime: "dateTime",
    select: "status",
    relation: "reference",
    stock: "stockLevel",
    inventory: "stockLevel",
    person: "text",
    media: "attachment",
    formula: "text",
    computed: "text",
    ai: "text",
  };
  return mapping[dataType] ?? "text";
}
