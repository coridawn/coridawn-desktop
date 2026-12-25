"use client";

/**
 * Cell type renderers and editors for the DataGrid.
 * Each cell type has a renderer (for display) and an editor (for inline editing).
 */

import React, { useState, useRef, useEffect } from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@coridawn/ui/components/ui/select";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@coridawn/ui/components/ui/popover";
import { Input } from "@coridawn/ui/components/ui/input";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { Calendar } from "@coridawn/ui/components/ui/calendar";
import { cn } from "@coridawn/ui/lib/utils";
import {
  XIcon,
  PlusIcon,
  ExternalLinkIcon,
  PaperclipIcon,
  StarIcon,
  TrendingUpIcon,
} from "@coridawn/ui/components/ui/icons";
import type {
  CellRendererProps,
  CellEditorProps,
  CellType,
  CellTypeConfig,
  ColumnDataType,
} from "../types";
import { parseExpression } from "../utils/expressionParser";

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

  date: ({ value }) => <span className="text-center">{formatDate(value)}</span>,

  dateTime: ({ value }) => (
    <span className="text-center">{formatDateTime(value)}</span>
  ),

  boolean: ({ value }) => (
    <div className="flex items-center justify-center">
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
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onCommit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onCommit();
    }
  };

  return (
    <Input
      ref={ref}
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={onCommit}
      className="w-full h-full bg-transparent border-0 focus:ring-0 text-sm"
    />
  );
}

function LongTextEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column: _column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onCommit();
    }
    // Enter creates new line in textarea
  };

  return (
    <Textarea
      ref={ref}
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={onCommit}
      className="w-full h-full bg-transparent border-0 focus:ring-0 text-sm resize-none"
      rows={3}
    />
  );
}

function NumberEditor({
  value,
  onChange,
  onCommit,
  onCancel,
  row: _row,
  column,
  isFocused: _isFocused,
}: CellEditorProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [localValue, setLocalValue] = useState(String(value ?? ""));
  const decimals = column?.cellTypeConfig?.decimalPlaces ?? 2;

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      // Try to parse as expression first
      const result = parseExpression(localValue);
      if (result.success) {
        onChange(result.value.toFixed(decimals));
      } else {
        const num = parseFloat(localValue);
        if (!isNaN(num)) {
          onChange(num.toFixed(decimals));
        }
      }
      onCommit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const result = parseExpression(localValue);
      if (result.success) {
        onChange(result.value.toFixed(decimals));
      } else {
        const num = parseFloat(localValue);
        if (!isNaN(num)) {
          onChange(num.toFixed(decimals));
        }
      }
      onCommit();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value);
    onChange(e.target.value);
  };

  return (
    <Input
      ref={ref}
      value={localValue}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        const result = parseExpression(localValue);
        if (result.success) {
          onChange(result.value.toFixed(decimals));
        } else {
          const num = parseFloat(localValue);
          if (!isNaN(num)) {
            onChange(num.toFixed(decimals));
          }
        }
        onCommit();
      }}
      className="w-full h-full bg-transparent border-0 focus:ring-0 text-sm text-right tabular-nums"
      placeholder="0.00"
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
  // Similar to NumberEditor but with currency symbol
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
  const ref = useRef<HTMLButtonElement>(null);
  const variants = column?.statusVariants ?? {};
  const options = Object.entries(variants).map(([key]) => key);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Tab") {
      e.preventDefault();
      onCommit();
    }
  };

  return (
    <Select value={String(value ?? "")} onValueChange={onChange}>
      <SelectTrigger
        ref={ref}
        onKeyDown={handleKeyDown}
        onBlur={onCommit}
        className="w-full h-full"
      >
        <SelectValue placeholder="Select status" />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt} value={opt}>
            {opt.charAt(0).toUpperCase() + opt.slice(1)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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

export function getCellEditor(
  type: CellType,
): (props: CellEditorProps) => React.ReactNode | null {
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
