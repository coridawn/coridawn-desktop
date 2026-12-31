"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Input } from "@coridawn/ui/components/ui/input";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowUpDownIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  ColumnsIcon,
  CornerDownLeftIcon,
  CsvIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  PlusIcon,
  SearchIcon,
  SpreadsheetIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import type {
  FilterFieldDef,
  ActiveFilter,
  FilterOperator,
} from "@coridawn/ui/components/ui/filters";
import type { SortSpec } from "@coridawn/ui/lib/table-query";

export interface ToolbarColumnOption {
  id: string;
  label: string;
  visible: boolean;
  pinned?: boolean;
}

export interface ToolbarSortableColumn {
  id: string;
  label: string;
}

export interface DataToolbarProps {
  /** Search text */
  search?: string;
  onSearchChange?: (val: string) => void;
  recordCount?: number;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  /** Filter definitions & state */
  filterFields?: FilterFieldDef[];
  activeFilters?: ActiveFilter[];
  onFiltersChange?: (next: ActiveFilter[]) => void;
  /** Sort control */
  sortableColumns?: ToolbarSortableColumn[];
  sorts?: SortSpec[];
  onSortsChange?: (sorts: SortSpec[]) => void;
  /** Column chooser */
  columnOptions?: ToolbarColumnOption[];
  onToggleColumn?: (columnId: string, visible: boolean) => void;
  onMoveColumn?: (columnId: string, direction: "up" | "down") => void;
  onResetColumns?: () => void;
  /** Density */
  density?: "comfortable" | "compact";
  onDensityChange?: (density: "comfortable" | "compact") => void;
  /** Export callbacks */
  onExportCsv?: () => void;
  onExportExcel?: () => void;
  /** Custom extra actions on the right */
  children?: React.ReactNode;
  className?: string;
}

const OP_LABELS: Record<FilterOperator, string> = {
  contains: "contains",
  starts_with: "starts with",
  equals: "equals",
  is_empty: "is empty",
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  between: "between",
  today: "is today",
  yesterday: "is yesterday",
  this_week: "this week",
  this_month: "this month",
  this_quarter: "this quarter",
  this_fy: "this FY",
  last_fy: "last FY",
  custom_range: "between dates",
  before: "before",
  after: "after",
  is: "is",
  is_not: "is not",
  any_of: "is any of",
};

const VALUELESS_OPERATORS = new Set<FilterOperator>([
  "is_empty",
  "today",
  "yesterday",
  "this_week",
  "this_month",
  "this_quarter",
  "this_fy",
  "last_fy",
]);

function isRangeOperator(op: FilterOperator): boolean {
  return op === "between" || op === "custom_range";
}

function defaultOperatorsForField(field: FilterFieldDef): FilterOperator[] {
  switch (field.type) {
    case "enum":
    case "status":
    case "party":
    case "item":
    case "account":
    case "tags":
      return ["is", "is_not", "any_of"];
    case "number":
    case "money":
      return ["eq", "gt", "lt", "between"];
    case "date":
      return ["is", "before", "after", "custom_range"];
    case "boolean":
      return ["is"];
    case "text":
    default:
      return ["contains", "starts_with", "equals", "is_empty"];
  }
}

function getFilterChipKey(filter: ActiveFilter, index: number): string {
  return `${filter.fieldId}:${filter.operator}:${filter.value}:${filter.valueTo ?? ""}:${(filter.values ?? []).join(",")}:${index}`;
}

function formatFilterValue(
  filter: ActiveFilter,
  field?: FilterFieldDef,
): string {
  if (VALUELESS_OPERATORS.has(filter.operator)) return "";
  if (isRangeOperator(filter.operator) && filter.valueTo) {
    return `${filter.value} – ${filter.valueTo}`;
  }
  const vals = filter.values;
  if (vals && vals.length > 0) {
    return vals
      .map((v) => field?.options?.find((o) => o.value === v)?.label ?? v)
      .join(", ");
  }
  if (!filter.value) return "";
  return (
    field?.options?.find((o) => o.value === filter.value)?.label ?? filter.value
  );
}

/**
 * Unified Shopify-style DataToolbar:
 * Single-row Search & Filter bar with inline chips + 2-step filter popover,
 * and one compact right-side Columns/Sort/Display/Export popover button.
 */
export function DataToolbar({
  search,
  onSearchChange,
  recordCount,
  searchPlaceholder = "Search and filter",
  searchAriaLabel,
  filterFields = [],
  activeFilters = [],
  onFiltersChange,
  sortableColumns,
  sorts = [],
  onSortsChange,
  columnOptions,
  onToggleColumn,
  onMoveColumn,
  onResetColumns,
  density = "comfortable",
  onDensityChange,
  onExportCsv,
  onExportExcel,
  children,
  className,
}: DataToolbarProps): React.ReactElement {
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const searchBarRef = React.useRef<HTMLDivElement | null>(null);

  // 2-step Shopify filter popover
  const [filterMenuOpen, setFilterMenuOpen] = React.useState(false);
  const [selectedFieldId, setSelectedFieldId] = React.useState<string | null>(
    null,
  );
  const [highlightedIdx, setHighlightedIdx] = React.useState(0);
  const [draftOp, setDraftOp] = React.useState<FilterOperator>("is");
  const [draftValue, setDraftValue] = React.useState("");
  const [draftValueEnd, setDraftValueEnd] = React.useState("");

  // Compact Display / Sort / Columns / Export popover
  const [displayOpen, setDisplayOpen] = React.useState(false);
  const [sortPickerOpen, setSortPickerOpen] = React.useState(false);
  const [dragColId, setDragColId] = React.useState<string | null>(null);

  const selectedField = React.useMemo(
    () =>
      selectedFieldId
        ? (filterFields.find((f) => f.id === selectedFieldId) ?? null)
        : null,
    [filterFields, selectedFieldId],
  );

  // Keyboard shortcuts: `/` focuses search, `f` opens filter dropdown
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditable) return;

      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (searchInputRef.current) {
          e.preventDefault();
          searchInputRef.current.focus();
        }
      } else if (
        e.key.toLowerCase() === "f" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        filterFields.length > 0 &&
        onFiltersChange
      ) {
        e.preventDefault();
        setSelectedFieldId(null);
        setFilterMenuOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filterFields.length, onFiltersChange]);

  // Close filter dropdown on outside click or Escape
  React.useEffect(() => {
    if (!filterMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        searchBarRef.current &&
        !searchBarRef.current.contains(e.target as Node)
      ) {
        setFilterMenuOpen(false);
        setSelectedFieldId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFilterMenuOpen(false);
        setSelectedFieldId(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [filterMenuOpen]);

  const beginFieldFilter = (field: FilterFieldDef) => {
    const ops = defaultOperatorsForField(field);
    setSelectedFieldId(field.id);
    setDraftOp(ops[0] ?? "is");
    setDraftValue("");
    setDraftValueEnd("");
    setFilterMenuOpen(true);
  };

  const commitFilter = (explicitValue?: string) => {
    if (!selectedField || !onFiltersChange) return;
    const isValueless = VALUELESS_OPERATORS.has(draftOp);
    const val = isValueless ? "" : (explicitValue ?? draftValue).trim();
    if (!isValueless && !val) return;
    const endVal = isRangeOperator(draftOp) ? draftValueEnd.trim() : "";
    const nextFilter: ActiveFilter = {
      fieldId: selectedField.id,
      operator: draftOp,
      value: val,
      ...(endVal ? { valueTo: endVal } : {}),
      ...(draftOp === "any_of" && val ? { values: [val] } : {}),
    };
    onFiltersChange([...activeFilters, nextFilter]);
    setSelectedFieldId(null);
    setDraftValue("");
    setDraftValueEnd("");
    setFilterMenuOpen(false);
    searchInputRef.current?.focus();
  };

  const primarySort = sorts[0] ?? null;
  const primarySortCol = primarySort
    ? sortableColumns?.find((c) => c.id === primarySort.columnId)
    : null;

  const hasFilters = filterFields.length > 0 && Boolean(onFiltersChange);
  const hasSort = Boolean(sortableColumns?.length && onSortsChange);
  const hasColumns = Boolean(columnOptions?.length && onToggleColumn);
  const hasExport = Boolean(onExportCsv || onExportExcel);
  const hasDisplayControls =
    hasSort || hasColumns || Boolean(onDensityChange) || hasExport;

  const hiddenColsCount = columnOptions?.filter((c) => !c.visible).length ?? 0;
  const hasActiveControls =
    hiddenColsCount > 0 || sorts.length > 0 || density === "compact";

  const handleColumnDrop = (sourceId: string, targetId: string) => {
    if (!columnOptions || !onMoveColumn || sourceId === targetId) return;
    const fromIdx = columnOptions.findIndex((c) => c.id === sourceId);
    const toIdx = columnOptions.findIndex((c) => c.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const dir = toIdx > fromIdx ? "down" : "up";
    const steps = Math.abs(toIdx - fromIdx);
    for (let s = 0; s < steps; s += 1) {
      onMoveColumn(sourceId, dir);
    }
  };

  return (
    <div
      data-slot="data-toolbar"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {/* Unified Shopify Search & Filter Bar */}
      {(onSearchChange || hasFilters) && (
        <div ref={searchBarRef} className="relative min-w-56 flex-1">
          <div
            className={cn(
              "flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-control border border-grid-border bg-card px-3 py-1 transition-colors",
              filterMenuOpen
                ? "border-ring ring-2 ring-ring/20"
                : "hover:border-grid-border-strong",
            )}
            onClick={() => searchInputRef.current?.focus()}
          >
            <SearchIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />

            {/* Inline active filter chips */}
            {activeFilters.map((af, idx) => {
              const field = filterFields.find((f) => f.id === af.fieldId);
              const label = field?.label ?? af.fieldId;
              const opLabel = OP_LABELS[af.operator] ?? af.operator;
              const valueText = formatFilterValue(af, field);
              return (
                <span
                  key={getFilterChipKey(af, idx)}
                  className="inline-flex items-center overflow-hidden rounded-md bg-surface-secondary text-xs leading-none"
                >
                  <span className="px-1.5 py-1 text-foreground">
                    {label} {opLabel}
                  </span>
                  {valueText && (
                    <span className="bg-info/15 px-1.5 py-1 font-medium text-info-foreground">
                      {valueText}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove filter on ${label}`}
                    className="inline-flex size-5 items-center justify-center text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFiltersChange?.(
                        activeFilters.filter((_, i) => i !== idx),
                      );
                    }}
                  >
                    <XIcon className="size-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })}

            {selectedField && (
              <span className="inline-flex items-center rounded-md bg-surface-secondary px-1.5 py-1 text-xs leading-none text-foreground">
                {selectedField.label} {OP_LABELS[draftOp] ?? draftOp}
              </span>
            )}

            {onSearchChange && (
              <input
                ref={searchInputRef}
                type="text"
                value={search ?? ""}
                onFocus={() => {
                  if (hasFilters) setFilterMenuOpen(true);
                }}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  if (e.target.value.length > 0 && !selectedField) {
                    setFilterMenuOpen(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Backspace" &&
                    !(search ?? "") &&
                    !selectedField &&
                    activeFilters.length > 0 &&
                    onFiltersChange
                  ) {
                    onFiltersChange(activeFilters.slice(0, -1));
                  } else if (
                    filterMenuOpen &&
                    !selectedField &&
                    filterFields.length > 0
                  ) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setHighlightedIdx((i) => (i + 1) % filterFields.length);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setHighlightedIdx(
                        (i) =>
                          (i - 1 + filterFields.length) % filterFields.length,
                      );
                    } else if (e.key === "Enter") {
                      const target = filterFields[highlightedIdx];
                      if (target) {
                        e.preventDefault();
                        beginFieldFilter(target);
                      }
                    }
                  }
                }}
                placeholder={
                  activeFilters.length > 0
                    ? "Add filter or search…"
                    : searchPlaceholder
                }
                aria-label={searchAriaLabel ?? "Search and filter records"}
                className="min-w-28 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
            )}

            {hasFilters && (
              <button
                type="button"
                aria-label="Add filter"
                aria-expanded={filterMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFieldId(null);
                  setFilterMenuOpen((prev) => !prev);
                }}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}

            {((search?.length ?? 0) > 0 || activeFilters.length > 0) && (
              <button
                type="button"
                aria-label="Clear search and filters"
                onClick={(e) => {
                  e.stopPropagation();
                  onSearchChange?.("");
                  onFiltersChange?.([]);
                  setSelectedFieldId(null);
                  setFilterMenuOpen(false);
                }}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 2-Step Filter Dropdown */}
          {hasFilters && filterMenuOpen && (
            <div
              role="dialog"
              aria-label="Filter fields"
              className="absolute start-0 top-full z-40 mt-1.5 w-72 rounded-popover bg-popover p-1.5 text-popover-foreground shadow-popover"
            >
              {!selectedField ? (
                <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                  {filterFields.map((field, idx) => {
                    const active = idx === highlightedIdx;
                    return (
                      <button
                        key={field.id}
                        type="button"
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => beginFieldFilter(field)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-control px-2.5 py-1.5 text-left text-sm transition-colors",
                          active
                            ? "bg-surface-hover text-foreground"
                            : "text-foreground/85 hover:bg-surface-hover",
                        )}
                      >
                        <span className="truncate">{field.label}</span>
                        {active && (
                          <span className="inline-flex items-center gap-1 rounded border border-grid-border bg-card px-1.5 py-0.5 text-xs text-muted-foreground">
                            <CornerDownLeftIcon
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>Enter</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col gap-2 p-1">
                  {!VALUELESS_OPERATORS.has(draftOp) &&
                    (selectedField.options &&
                    selectedField.options.length > 0 ? (
                      <div className="flex max-h-44 flex-col gap-0.5 overflow-y-auto">
                        {selectedField.options.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => commitFilter(opt.value)}
                            className="flex w-full items-center justify-between rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Checkbox
                                checked={false}
                                tabIndex={-1}
                                aria-hidden="true"
                              />
                              <span className="truncate">{opt.label}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Input
                          autoFocus
                          size="sm"
                          type={selectedField.type === "date" ? "date" : "text"}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitFilter();
                            }
                          }}
                          placeholder={`Enter ${selectedField.label.toLowerCase()}…`}
                          className="flex-1"
                        />
                        {isRangeOperator(draftOp) && (
                          <Input
                            size="sm"
                            type={
                              selectedField.type === "date" ? "date" : "text"
                            }
                            value={draftValueEnd}
                            onChange={(e) => setDraftValueEnd(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitFilter();
                              }
                            }}
                            placeholder="To…"
                            className="w-24"
                          />
                        )}
                      </div>
                    ))}

                  <div className="flex flex-col gap-0.5 border-t border-grid-border pt-1.5">
                    {defaultOperatorsForField(selectedField).map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => setDraftOp(op)}
                        className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                      >
                        <span className="inline-flex size-4 items-center justify-center">
                          {op === draftOp && (
                            <CheckIcon
                              className="size-3.5 text-foreground"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="capitalize">
                          {OP_LABELS[op] ?? op}
                        </span>
                      </button>
                    ))}
                  </div>

                  {(VALUELESS_OPERATORS.has(draftOp) ||
                    !(
                      selectedField.options && selectedField.options.length > 0
                    )) && (
                    <div className="flex items-center justify-between gap-2 border-t border-grid-border pt-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => setSelectedFieldId(null)}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={
                          !VALUELESS_OPERATORS.has(draftOp) &&
                          !draftValue.trim()
                        }
                        onClick={() => commitFilter()}
                      >
                        Apply
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtle record count + custom right actions + single compact Columns/Sort/Export button */}
      <div className="ms-auto flex items-center gap-1.5">
        {typeof recordCount === "number" && (
          <span
            data-slot="data-toolbar-record-count"
            aria-live="polite"
            aria-atomic="true"
            className="hidden px-1 text-xs tabular-nums text-muted-foreground sm:inline"
          >
            {recordCount.toLocaleString()}{" "}
            {recordCount === 1 ? "record" : "records"}
          </span>
        )}

        {children}

        {hasDisplayControls && (
          <Popover
            open={displayOpen}
            onOpenChange={(next) => {
              setDisplayOpen(next);
              if (!next) setSortPickerOpen(false);
            }}
          >
            <Tooltip disabled={displayOpen}>
              <PopoverTrigger
                render={
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="icon-sm"
                        shape="control"
                        variant="tertiary"
                        aria-label="Sort, columns, and export"
                        className={cn(
                          "relative size-8 rounded-control transition-colors",
                          displayOpen || hasActiveControls
                            ? "bg-surface-secondary text-foreground"
                            : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                        )}
                      >
                        <ColumnsIcon className="size-4" aria-hidden="true" />
                        {hasActiveControls && (
                          <span
                            aria-hidden="true"
                            className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary"
                          />
                        )}
                      </Button>
                    }
                  />
                }
              />
              <TooltipPopup>Sort, columns &amp; export</TooltipPopup>
            </Tooltip>
            <PopoverPopup
              align="end"
              sideOffset={6}
              className="w-72 p-0 text-sm"
            >
              <div className="flex flex-col gap-1.5 p-2.5">
                {hasSort && sortableColumns && onSortsChange && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm text-foreground">
                      <ArrowUpDownIcon
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>Sort by</span>
                    </span>
                    <Popover
                      open={sortPickerOpen}
                      onOpenChange={setSortPickerOpen}
                    >
                      <PopoverTrigger
                        render={
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            className="h-7 gap-1 rounded-control bg-surface-secondary px-2 text-xs font-medium text-foreground hover:bg-surface-hover"
                          >
                            <span className="max-w-28 truncate">
                              {primarySortCol?.label ?? "Default"}
                            </span>
                            <ChevronsUpDownIcon
                              className="size-3 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        }
                      />
                      <PopoverPopup
                        align="end"
                        sideOffset={4}
                        className="w-52 p-1.5 text-sm"
                      >
                        <div className="flex max-h-52 flex-col gap-0.5 overflow-y-auto">
                          {sortableColumns.map((col) => {
                            const active = primarySort?.columnId === col.id;
                            return (
                              <button
                                key={col.id}
                                type="button"
                                onClick={() =>
                                  onSortsChange([
                                    {
                                      columnId: col.id,
                                      direction: active
                                        ? primarySort.direction
                                        : "desc",
                                    },
                                  ])
                                }
                                className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                              >
                                <span className="inline-flex size-4 items-center justify-center">
                                  {active && (
                                    <CheckIcon
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                                <span
                                  className={cn(
                                    "truncate",
                                    active && "font-semibold",
                                  )}
                                >
                                  {col.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="my-1 h-px bg-grid-border" />
                        <button
                          type="button"
                          onClick={() => {
                            const target =
                              primarySort?.columnId ?? sortableColumns[0]?.id;
                            if (target) {
                              onSortsChange([
                                { columnId: target, direction: "asc" },
                              ]);
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                        >
                          <span className="inline-flex size-4 items-center justify-center">
                            {primarySort?.direction === "asc" && (
                              <CheckIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span
                            className={cn(
                              primarySort?.direction === "asc" &&
                                "font-semibold",
                            )}
                          >
                            Ascending
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const target =
                              primarySort?.columnId ?? sortableColumns[0]?.id;
                            if (target) {
                              onSortsChange([
                                { columnId: target, direction: "desc" },
                              ]);
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                        >
                          <span className="inline-flex size-4 items-center justify-center">
                            {primarySort?.direction === "desc" && (
                              <CheckIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span
                            className={cn(
                              primarySort?.direction === "desc" &&
                                "font-semibold",
                            )}
                          >
                            Descending
                          </span>
                        </button>
                        {primarySort && (
                          <>
                            <div className="my-1 h-px bg-grid-border" />
                            <button
                              type="button"
                              onClick={() => {
                                onSortsChange([]);
                                setSortPickerOpen(false);
                              }}
                              className="flex w-full items-center rounded-control px-2 py-1 text-left text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                            >
                              Clear sort
                            </button>
                          </>
                        )}
                      </PopoverPopup>
                    </Popover>
                  </div>
                )}

                {onDensityChange && (
                  <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
                    <span className="text-sm text-foreground">
                      Compact rows
                    </span>
                    <Switch
                      checked={density === "compact"}
                      onCheckedChange={(checked) =>
                        onDensityChange(checked ? "compact" : "comfortable")
                      }
                      aria-label="Compact rows"
                    />
                  </label>
                )}
              </div>

              {hasColumns && columnOptions && onToggleColumn && (
                <div className="border-t border-grid-border p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      Columns
                    </span>
                    {onResetColumns && (
                      <button
                        type="button"
                        onClick={onResetColumns}
                        className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
                    {columnOptions.map((col) => (
                      <div
                        key={col.id}
                        draggable={Boolean(onMoveColumn)}
                        onDragStart={() => setDragColId(col.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragColId) handleColumnDrop(dragColId, col.id);
                          setDragColId(null);
                        }}
                        onDragEnd={() => setDragColId(null)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-control px-1.5 py-1 transition-colors hover:bg-surface-hover",
                          dragColId === col.id && "opacity-50",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {onMoveColumn && (
                            <GripVerticalIcon
                              className="size-3.5 shrink-0 cursor-grab text-muted-foreground/70"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={cn(
                              "truncate text-sm",
                              col.visible
                                ? "text-foreground"
                                : "text-muted-foreground",
                            )}
                          >
                            {col.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={
                            col.visible
                              ? `Hide ${col.label} column`
                              : `Show ${col.label} column`
                          }
                          onClick={() => onToggleColumn(col.id, !col.visible)}
                          className={cn(
                            "inline-flex size-6 shrink-0 items-center justify-center rounded-control transition-colors hover:bg-surface-secondary",
                            col.visible
                              ? "text-foreground"
                              : "text-muted-foreground/60",
                          )}
                        >
                          {col.visible ? (
                            <EyeIcon className="size-4" aria-hidden="true" />
                          ) : (
                            <EyeOffIcon className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasExport && (
                <div className="flex items-center gap-1 border-t border-grid-border p-2">
                  {onExportCsv && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      className="flex-1 gap-1.5 text-xs"
                      onClick={() => {
                        onExportCsv();
                        setDisplayOpen(false);
                      }}
                    >
                      <CsvIcon className="size-3.5" aria-hidden="true" />
                      <span>CSV</span>
                    </Button>
                  )}
                  {onExportExcel && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      className="flex-1 gap-1.5 text-xs"
                      onClick={() => {
                        onExportExcel();
                        setDisplayOpen(false);
                      }}
                    >
                      <SpreadsheetIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      <span>Excel</span>
                    </Button>
                  )}
                </div>
              )}
            </PopoverPopup>
          </Popover>
        )}
      </div>
    </div>
  );
}
