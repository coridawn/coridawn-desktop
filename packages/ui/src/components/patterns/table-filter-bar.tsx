"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  ArrowUpDownIcon,
  ChevronDownIcon,
  SearchIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface FilterPillOption {
  value: string;
  label: string;
  count?: number;
}

export interface SortPopoverOption {
  id: string;
  label: string;
  columnId: string;
  direction: "asc" | "desc";
}

export interface FilterPillProps {
  label: string;
  /** Mode controls how selections inside the popover behave. */
  mode?: "multi" | "single" | "date-range" | "custom";
  options?: FilterPillOption[];
  selectedValues?: string[];
  onSelectedValuesChange?: (next: string[]) => void;
  /** When mode="single" */
  value?: string;
  onValueChange?: (next: string) => void;
  /** When mode="date-range" */
  dateFrom?: string;
  dateTo?: string;
  onDateRangeChange?: (from: string, to: string) => void;
  /** Search inside large option lists */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Custom summary shown on the pill when active */
  activeSummary?: string;
  /** Optional custom popover body when mode="custom" */
  children?: React.ReactNode;
  onClear?: () => void;
  className?: string;
}

/**
 * Shopify Polaris (Sept 2026) rounded-full FilterPill with floating Checklist / Radio / DateRange Popover.
 */
export function FilterPill({
  label,
  mode = "multi",
  options = [],
  selectedValues = [],
  onSelectedValuesChange,
  value,
  onValueChange,
  dateFrom = "",
  dateTo = "",
  onDateRangeChange,
  searchable,
  searchPlaceholder = "Search...",
  activeSummary,
  children,
  onClear,
  className,
}: FilterPillProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [optionQuery, setOptionQuery] = React.useState("");

  const isActive = React.useMemo(() => {
    if (activeSummary) return true;
    if (mode === "multi") return selectedValues.length > 0;
    if (mode === "single") return Boolean(value && value !== "all");
    if (mode === "date-range") return Boolean(dateFrom || dateTo);
    return false;
  }, [activeSummary, dateFrom, dateTo, mode, selectedValues.length, value]);

  const resolvedLabel = React.useMemo(() => {
    if (activeSummary) return activeSummary;
    if (mode === "multi" && selectedValues.length > 0) {
      if (selectedValues.length === 1) {
        return (
          options.find((o) => o.value === selectedValues[0])?.label ??
          selectedValues[0]!
        );
      }
      return `${label} (${selectedValues.length})`;
    }
    if (mode === "single" && value && value !== "all") {
      return options.find((o) => o.value === value)?.label ?? value;
    }
    if (mode === "date-range" && (dateFrom || dateTo)) {
      if (dateFrom && dateTo) return `${dateFrom} - ${dateTo}`;
      return dateFrom ? `From ${dateFrom}` : `Up to ${dateTo}`;
    }
    return label;
  }, [
    activeSummary,
    dateFrom,
    dateTo,
    label,
    mode,
    options,
    selectedValues,
    value,
  ]);

  const filteredOptions = React.useMemo(() => {
    const q = optionQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [optionQuery, options]);

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (onClear) {
      onClear();
      return;
    }
    if (mode === "multi") {
      onSelectedValuesChange?.([]);
    } else if (mode === "single") {
      onValueChange?.("all");
    } else if (mode === "date-range") {
      onDateRangeChange?.("", "");
    }
  };

  return (
    <div
      data-slot="filter-pill"
      className={cn(
        "inline-flex items-center rounded-full border transition-colors",
        isActive
          ? "border-border bg-surface-selected text-foreground"
          : "border-border bg-surface text-foreground hover:bg-surface-hover",
        className,
      )}
    >
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setOptionQuery("");
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              aria-label={`Filter by ${label}`}
              className={cn(
                "h-7 rounded-full px-2.5 text-xs font-medium",
                isActive && "pe-1.5",
              )}
            >
              <span className="truncate max-w-44">{resolvedLabel}</span>
              {!isActive && (
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
              )}
            </Button>
          }
        />
        <PopoverPopup align="start" className="w-64 p-2.5">
          {mode === "custom" ? (
            <div className="flex flex-col gap-2">
              {children}
              {isActive && (
                <div className="pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => handleClear()}
                    className="h-auto px-1 py-0.5 text-xs font-medium text-primary"
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>
          ) : mode === "date-range" ? (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">
                  From date
                </span>
                <DateField
                  size="sm"
                  ariaLabel={`${label} from date`}
                  placeholder="dd/mm/yyyy"
                  value={dateFrom}
                  onChange={(nextFrom) =>
                    onDateRangeChange?.(nextFrom, dateTo)
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-muted-foreground">
                  To date
                </span>
                <DateField
                  size="sm"
                  ariaLabel={`${label} to date`}
                  placeholder="dd/mm/yyyy"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(nextTo) =>
                    onDateRangeChange?.(dateFrom, nextTo)
                  }
                />
              </div>
              {(dateFrom || dateTo) && (
                <div className="pt-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      onDateRangeChange?.("", "");
                      setOpen(false);
                    }}
                    className="h-auto px-1 py-0.5 text-xs font-medium text-primary"
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {(searchable || options.length > 7) && (
                <Input
                  size="sm"
                  value={optionQuery}
                  onChange={(e) => setOptionQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={`Search ${label}`}
                />
              )}
              <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
                {filteredOptions.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-muted-foreground">
                    No matching options
                  </p>
                ) : (
                  filteredOptions.map((opt) => {
                    if (mode === "single") {
                      const selected = (value ?? "all") === opt.value;
                      return (
                        <Button
                          key={opt.value}
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => {
                            onValueChange?.(opt.value);
                            setOpen(false);
                          }}
                          className={cn(
                            "justify-start gap-2.5 px-2 font-normal",
                            selected && "font-medium text-foreground",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-full border",
                              selected
                                ? "border-invert bg-invert"
                                : "border-border bg-surface",
                            )}
                          >
                            {selected && (
                              <span className="size-1.5 rounded-full bg-surface" />
                            )}
                          </span>
                          <span className="flex-1 truncate text-left">
                            {opt.label}
                          </span>
                          {opt.count !== undefined && (
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {opt.count}
                            </span>
                          )}
                        </Button>
                      );
                    }

                    const checked = selectedValues.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className="flex min-h-7 cursor-pointer items-center gap-2.5 rounded-control px-2 py-1 text-xs text-foreground transition-colors hover:bg-surface-hover"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(isChecked) => {
                            const next = isChecked
                              ? [...selectedValues, opt.value]
                              : selectedValues.filter((v) => v !== opt.value);
                            onSelectedValuesChange?.(next);
                          }}
                        />
                        <span className="flex-1 truncate">{opt.label}</span>
                        {opt.count !== undefined && (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {opt.count}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
              {isActive && (
                <div className="pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => handleClear()}
                    className="h-auto px-1 py-0.5 text-xs font-medium text-primary"
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>
          )}
        </PopoverPopup>
      </Popover>
      {isActive && (
        <Button
          type="button"
          size="icon"
          variant="tertiary"
          aria-label={`Clear ${label} filter`}
          onClick={handleClear}
          className="me-1 size-5 rounded-full text-muted-foreground hover:bg-fill-secondary-hover hover:text-foreground"
        >
          <XIcon className="size-3" />
        </Button>
      )}
    </div>
  );
}

export interface SortPopoverPillProps {
  options: SortPopoverOption[];
  value: string;
  onChange: (optionId: string, option: SortPopoverOption) => void;
  label?: string;
  className?: string;
}

/**
 * Shopify Polaris `⇅ Sort` secondary pill opening a floating radio popover.
 */
export function SortPopoverPill({
  options,
  value,
  onChange,
  label = "Sort",
  className,
}: SortPopoverPillProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Sort records"
            className={cn("gap-1.5", className)}
          >
            <ArrowUpDownIcon
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span>{label}</span>
          </Button>
        }
      />
      <PopoverPopup align="end" className="w-60 p-2">
        <div className="flex flex-col gap-0.5" role="radiogroup" aria-label={label}>
          {options.map((opt) => {
            const selected = opt.id === value;
            return (
              <Button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                size="sm"
                variant="tertiary"
                onClick={() => {
                  onChange(opt.id, opt);
                  setOpen(false);
                }}
                className={cn(
                  "justify-start gap-2.5 px-2 font-normal",
                  selected && "font-medium text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border",
                    selected
                      ? "border-invert bg-invert"
                      : "border-border bg-surface",
                  )}
                >
                  {selected && (
                    <span className="size-1.5 rounded-full bg-surface" />
                  )}
                </span>
                <span className="truncate">{opt.label}</span>
              </Button>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export interface TableFilterBarProps {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  sortOptions?: SortPopoverOption[];
  sortValue?: string;
  onSortChange?: (optionId: string, option: SortPopoverOption) => void;
  /** Optional right-side view toggles / extra toolbar controls in Row 1 */
  rightControls?: React.ReactNode;
  /** FilterPill items placed on Row 2 */
  pills?: React.ReactNode;
  /** Whether any filter pill or search is currently active (displays `Clear all`) */
  hasActiveFilters?: boolean;
  onClearAll?: () => void;
  className?: string;
}

/**
 * Shopify Polaris 2-Row Filter & Search Bar:
 * Row 1: Left Search Input + Right `⇅ Sort` popover + optional view controls
 * Row 2: Horizontal `rounded-full` `FilterPill` strip + `Clear all` trigger
 */
export function TableFilterBar({
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  searchAriaLabel = "Search records",
  sortOptions,
  sortValue,
  onSortChange,
  rightControls,
  pills,
  hasActiveFilters = false,
  onClearAll,
  className,
}: TableFilterBarProps): React.ReactElement {
  return (
    <div
      data-slot="table-filter-bar"
      className={cn("flex flex-col gap-2.5", className)}
    >
      {/* Row 1: Search + Sort + right controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-52 flex-1 max-w-md">
          {onSearchChange && (
            <>
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                size="sm"
                type="search"
                value={search ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchAriaLabel}
                className="ps-8 pe-8 text-label"
              />
              {search && search.length > 0 && (
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="Clear search"
                  onClick={() => onSearchChange("")}
                  className="absolute right-1 top-1/2 size-6 -translate-y-1/2 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3.5" />
                </Button>
              )}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {sortOptions &&
            sortOptions.length > 0 &&
            sortValue &&
            onSortChange && (
              <SortPopoverPill
                options={sortOptions}
                value={sortValue}
                onChange={onSortChange}
              />
            )}
          {rightControls}
        </div>
      </div>

      {/* Row 2: Filter Pills + Clear all */}
      {(pills || hasActiveFilters) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {pills}
          {hasActiveFilters && onClearAll && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={onClearAll}
              className="h-7 rounded-full px-2.5 text-xs font-medium text-foreground"
            >
              Clear all
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
