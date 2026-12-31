"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  ArrowUpDownIcon,
  AutoFitColumnsIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  ColumnsIcon,
  CopyIcon,
  CornerDownLeftIcon,
  CsvIcon,
  ExpandCellIcon,
  EyeIcon,
  EyeOffIcon,
  GripVerticalIcon,
  KeyboardIcon,
  ListTreeIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SpreadsheetIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import type { RowData } from "@tanstack/react-table";
import {
  FILTER_OPERATORS_BY_TYPE,
  type ColumnDataType,
  type DataGridColumnDef,
  type DataGridFeatures,
  type DataGridToolbarConfig,
  type FilterClause,
  type FilterOperator,
  type SavedGridView,
  type SortItem,
  type TableDensity,
} from "../types";
import {
  filterRequiresRange,
  filterRequiresValue,
  getColumnType,
  getOperatorLabel,
} from "../filter-utils";

export interface ManagedGridColumnItem {
  id: string;
  label: string;
  visible: boolean;
  canHide: boolean;
  pin: "start" | "end" | false;
  canPin: boolean;
  dataType: ColumnDataType;
  operators: FilterOperator[];
  enumValues?: readonly string[];
}

export interface UnifiedDataGridToolbarProps {
  features: Required<DataGridFeatures>;
  toolbarConfig?: DataGridToolbarConfig;
  columns: ManagedGridColumnItem[];
  density: TableDensity;
  onDensityChange: (density: TableDensity) => void;
  globalFilter: string;
  onGlobalFilterChange: (value: string) => void;
  filterClauses: FilterClause[];
  onFilterClausesChange: (clauses: FilterClause[]) => void;
  onClearAllFilters: () => void;
  groupBy: string[];
  onGroupByChange: (cols: string[]) => void;
  groupableColumns: Array<{ id: string; label: string }>;
  onToggleColumnVisibility: (columnId: string, visible: boolean) => void;
  onPinColumn: (columnId: string, pin: "left" | "right" | false) => void;
  onMoveColumn: (columnId: string, direction: -1 | 1) => void;
  onResetView: () => void;
  onAutoFitAll?: () => void;
  showGridlines: boolean;
  onGridlinesChange: (show: boolean) => void;
  showZebra: boolean;
  onZebraChange: (show: boolean) => void;
  wrapText?: boolean;
  onWrapTextChange?: (wrap: boolean) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenShortcuts?: () => void;
  onExportCsv: () => void;
  onExportXlsx: () => void;
  onCopyTsv: () => void;
  canRefresh: boolean;
  isRevalidating: boolean;
  lastUpdatedAt: number | null;
  onRefresh: () => void;
  savedViews?: SavedGridView[];
  activeViewId?: string;
  onSelectView?: (viewId: string) => void;
  onSaveView?: (name: string) => void;
  sorting?: SortItem[];
  sortingCount?: number;
  onSetSorting?: (next: SortItem[]) => void;
  onClearSorting?: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  searchOpen?: boolean;
  onSearchOpenChange?: (open: boolean) => void;
  extra?: React.ReactNode;
}

export function UnifiedDataGridToolbar({
  features,
  toolbarConfig,
  columns,
  density,
  onDensityChange,
  globalFilter,
  onGlobalFilterChange,
  filterClauses,
  onFilterClausesChange,
  onClearAllFilters,
  groupBy,
  onGroupByChange,
  groupableColumns,
  onToggleColumnVisibility,
  onMoveColumn,
  onResetView,
  onAutoFitAll,
  showGridlines,
  onGridlinesChange,
  showZebra,
  onZebraChange,
  wrapText = false,
  onWrapTextChange,
  isFullscreen,
  onToggleFullscreen,
  onOpenShortcuts,
  onExportCsv,
  onExportXlsx,
  onCopyTsv,
  canRefresh,
  isRevalidating,
  onRefresh,
  savedViews,
  activeViewId,
  onSelectView,
  onSaveView,
  sorting = [],
  onSetSorting,
  onClearSorting,
  searchInputRef,
  onSearchOpenChange,
  extra,
}: UnifiedDataGridToolbarProps): React.ReactElement | null {
  const localSearchRef = React.useRef<HTMLInputElement | null>(null);
  const resolvedSearchRef = searchInputRef ?? localSearchRef;
  const searchBarRef = React.useRef<HTMLDivElement | null>(null);

  // Unified Search + Filter dropdown state (Shopify 2-step flow)
  const [filterMenuOpen, setFilterMenuOpen] = React.useState(false);
  const [selectedFilterColId, setSelectedFilterColId] = React.useState<
    string | null
  >(null);
  const [highlightedColIdx, setHighlightedColIdx] = React.useState(0);
  const [draftOp, setDraftOp] = React.useState<FilterOperator>("contains");
  const [draftValue, setDraftValue] = React.useState("");
  const [draftValueEnd, setDraftValueEnd] = React.useState("");

  // Unified Display & Columns popover state
  const [displayOpen, setDisplayOpen] = React.useState(false);
  const [sortPickerOpen, setSortPickerOpen] = React.useState(false);
  const [dragColId, setDragColId] = React.useState<string | null>(null);

  // Save view popover
  const [savePopoverOpen, setSavePopoverOpen] = React.useState(false);
  const [saveViewName, setSaveViewName] = React.useState("");

  const filterableColumns = React.useMemo(
    () => columns.filter((c) => c.operators.length > 0),
    [columns],
  );
  const selectedFilterCol = React.useMemo(
    () =>
      selectedFilterColId
        ? (filterableColumns.find((c) => c.id === selectedFilterColId) ?? null)
        : null,
    [filterableColumns, selectedFilterColId],
  );

  // Close filter dropdown on outside click
  React.useEffect(() => {
    if (!filterMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        searchBarRef.current &&
        !searchBarRef.current.contains(e.target as Node)
      ) {
        setFilterMenuOpen(false);
        setSelectedFilterColId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFilterMenuOpen(false);
        setSelectedFilterColId(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [filterMenuOpen]);

  const showSearch = toolbarConfig?.showSearch ?? features.globalSearch;
  const showFilters = toolbarConfig?.showFilters ?? features.filterBuilder;
  const showColumns =
    toolbarConfig?.showColumns ??
    (features.columnVisibility || features.columnPinning);
  const showDensity = toolbarConfig?.showDensity ?? features.densityControl;
  const showSort = features.sorting;
  const showExport = toolbarConfig?.showExport ?? features.export;
  const showGridlinesToggle =
    toolbarConfig?.showGridlinesToggle ?? features.gridlinesToggle;
  const showZebraToggle =
    toolbarConfig?.showZebraToggle ?? features.zebraToggle;
  const showGrouping = features.grouping && groupableColumns.length > 0;
  const customActions = toolbarConfig?.customActions ?? [];

  const hasSavedViews = features.savedViews && (savedViews?.length ?? 0) > 0;
  const hasDisplayControls =
    showColumns ||
    showSort ||
    showGrouping ||
    showDensity ||
    showGridlinesToggle ||
    showZebraToggle ||
    showExport;

  const hasToolbarRow =
    showSearch ||
    showFilters ||
    hasDisplayControls ||
    canRefresh ||
    customActions.length > 0 ||
    Boolean(extra);

  if (!hasSavedViews && !hasToolbarRow && filterClauses.length === 0) {
    return null;
  }

  const primarySort = sorting[0] ?? null;
  const primarySortCol = primarySort
    ? columns.find((c) => c.id === primarySort.id)
    : null;
  const hiddenColumnsCount = columns.filter(
    (c) => c.canHide && !c.visible,
  ).length;
  const hasActiveControls =
    hiddenColumnsCount > 0 ||
    sorting.length > 0 ||
    groupBy.length > 0 ||
    density === "compact" ||
    wrapText;
  const activeGroupLabel =
    groupBy.length > 0
      ? (groupableColumns.find((g) => g.id === groupBy[0])?.label ?? groupBy[0])
      : null;

  const beginFilterColumn = (col: ManagedGridColumnItem) => {
    setSelectedFilterColId(col.id);
    setDraftOp(col.operators[0] ?? "contains");
    setDraftValue("");
    setDraftValueEnd("");
    setFilterMenuOpen(true);
  };

  const commitFilterClause = (explicitValue?: string) => {
    if (!selectedFilterCol) return;
    const needsVal = filterRequiresValue(draftOp);
    const needsRange = filterRequiresRange(draftOp);
    const val = (explicitValue ?? draftValue).trim();
    if (needsVal && !val) return;
    if (needsRange && (!val || !draftValueEnd.trim())) return;

    const nextClause: FilterClause = {
      id: selectedFilterCol.id,
      operator: draftOp,
      value: !needsVal ? null : needsRange ? [val, draftValueEnd.trim()] : val,
    };
    onFilterClausesChange([...filterClauses, nextClause]);
    setSelectedFilterColId(null);
    setDraftValue("");
    setDraftValueEnd("");
    setFilterMenuOpen(false);
    resolvedSearchRef.current?.focus();
  };

  const handleSortFieldSelect = (colId: string) => {
    if (!onSetSorting) return;
    const nextDesc = primarySort?.id === colId ? primarySort.desc : false;
    onSetSorting([{ id: colId, desc: nextDesc }]);
  };

  const handleSortDirSelect = (desc: boolean) => {
    if (!onSetSorting) return;
    const targetId = primarySort?.id ?? columns[0]?.id;
    if (!targetId) return;
    onSetSorting([{ id: targetId, desc }]);
  };

  const handleColumnDrop = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const fromIdx = columns.findIndex((c) => c.id === sourceId);
    const toIdx = columns.findIndex((c) => c.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const dir: -1 | 1 = toIdx > fromIdx ? 1 : -1;
    const steps = Math.abs(toIdx - fromIdx);
    for (let s = 0; s < steps; s += 1) {
      onMoveColumn(sourceId, dir);
    }
  };

  return (
    <div className="flex flex-col border-b border-grid-border bg-card">
      <div className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-1.5">
        {/* Saved Views selector (when enabled) */}
        {hasSavedViews && savedViews && onSelectView && (
          <Select
            value={activeViewId ?? savedViews[0]?.id ?? ""}
            onValueChange={(val) => {
              if (val) onSelectView(val);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Saved view"
              className="h-8 w-auto min-w-20 rounded-control border-grid-border bg-card px-3 text-label font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {savedViews.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Optional caller extra (e.g., AccountGroupCombobox) */}
        {extra && <div className="flex items-center gap-1.5">{extra}</div>}

        {/* Unified Shopify Search & Filter Bar */}
        {(showSearch || showFilters) && (
          <div ref={searchBarRef} className="relative min-w-48 flex-1">
            <div
              className={cn(
                "flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-control border border-grid-border bg-card px-2.5 py-0.5 transition-colors",
                filterMenuOpen
                  ? "border-ring ring-2 ring-ring/20"
                  : "hover:border-grid-border-strong",
              )}
              onClick={() => {
                resolvedSearchRef.current?.focus();
              }}
            >
              <SearchIcon
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />

              {/* Inline active filter chips (Shopify style: "Field is [Value]") */}
              {filterClauses.map((clause, index) => {
                const colLabel =
                  columns.find((c) => c.id === clause.id)?.label ?? clause.id;
                const valueText = Array.isArray(clause.value)
                  ? `${clause.value[0]} – ${clause.value[1]}`
                  : clause.value === null
                    ? ""
                    : String(clause.value);
                return (
                  <span
                    key={`${clause.id}-${clause.operator}-${index}`}
                    className="inline-flex items-center overflow-hidden rounded-md bg-surface-secondary text-xs leading-none"
                  >
                    <span className="px-1.5 py-1 text-foreground">
                      {colLabel}{" "}
                      {getOperatorLabel(clause.operator).toLowerCase()}
                    </span>
                    {valueText && (
                      <span className="bg-info/15 px-1.5 py-1 font-medium text-info-foreground">
                        {valueText}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove filter on ${colLabel}`}
                      className="inline-flex size-5 items-center justify-center text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFilterClausesChange(
                          filterClauses.filter((_, i) => i !== index),
                        );
                      }}
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                );
              })}

              {/* Active draft chip preview while picking operator/value */}
              {selectedFilterCol && (
                <span className="inline-flex items-center rounded-md bg-surface-secondary px-1.5 py-1 text-xs leading-none text-foreground">
                  {selectedFilterCol.label}{" "}
                  {getOperatorLabel(draftOp).toLowerCase()}
                </span>
              )}

              {/* Inline Search input */}
              {showSearch && (
                <input
                  ref={resolvedSearchRef}
                  type="text"
                  value={globalFilter}
                  onFocus={() => {
                    onSearchOpenChange?.(true);
                    if (showFilters && filterableColumns.length > 0) {
                      setFilterMenuOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    onGlobalFilterChange(e.target.value);
                    if (e.target.value.length > 0 && !selectedFilterCol) {
                      setFilterMenuOpen(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Backspace" &&
                      globalFilter === "" &&
                      !selectedFilterCol &&
                      filterClauses.length > 0
                    ) {
                      onFilterClausesChange(filterClauses.slice(0, -1));
                    } else if (
                      filterMenuOpen &&
                      !selectedFilterCol &&
                      filterableColumns.length > 0
                    ) {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setHighlightedColIdx(
                          (i) => (i + 1) % filterableColumns.length,
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setHighlightedColIdx(
                          (i) =>
                            (i - 1 + filterableColumns.length) %
                            filterableColumns.length,
                        );
                      } else if (e.key === "Enter") {
                        const target = filterableColumns[highlightedColIdx];
                        if (target) {
                          e.preventDefault();
                          beginFilterColumn(target);
                        }
                      }
                    }
                  }}
                  placeholder={
                    filterClauses.length > 0
                      ? "Add filter or search…"
                      : "Search and filter"
                  }
                  aria-label="Search and filter"
                  className="min-w-24 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                />
              )}

              {/* Quick + Add filter trigger */}
              {showFilters && filterableColumns.length > 0 && (
                <button
                  type="button"
                  aria-label="Add filter"
                  aria-expanded={filterMenuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFilterColId(null);
                    setFilterMenuOpen((prev) => !prev);
                  }}
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}

              {/* Clear all filters / search */}
              {(filterClauses.length > 0 || globalFilter.length > 0) && (
                <button
                  type="button"
                  aria-label="Clear search and filters"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClearAllFilters();
                    setSelectedFilterColId(null);
                    setFilterMenuOpen(false);
                  }}
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Shopify 2-Step Filter Dropdown */}
            {showFilters && filterMenuOpen && filterableColumns.length > 0 && (
              <div
                role="dialog"
                aria-label="Filter columns"
                className="absolute start-0 top-full z-40 mt-1.5 w-72 rounded-popover bg-popover p-1.5 text-popover-foreground shadow-popover"
              >
                {!selectedFilterCol ? (
                  <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                    {filterableColumns.map((col, idx) => {
                      const active = idx === highlightedColIdx;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onMouseEnter={() => setHighlightedColIdx(idx)}
                          onClick={() => beginFilterColumn(col)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-control px-2.5 py-1.5 text-left text-sm transition-colors",
                            active
                              ? "bg-surface-hover text-foreground"
                              : "text-foreground/85 hover:bg-surface-hover",
                          )}
                        >
                          <span className="truncate">{col.label}</span>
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
                    {/* Value / enum input area */}
                    {filterRequiresValue(draftOp) && (
                      <div className="flex flex-col gap-1.5">
                        {selectedFilterCol.enumValues &&
                        selectedFilterCol.enumValues.length > 0 ? (
                          <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
                            {selectedFilterCol.enumValues.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => commitFilterClause(opt)}
                                className="flex w-full items-center justify-between rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <Checkbox
                                    checked={false}
                                    tabIndex={-1}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{opt}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Input
                              autoFocus
                              size="sm"
                              type={
                                selectedFilterCol.dataType === "date"
                                  ? "date"
                                  : "text"
                              }
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitFilterClause();
                                }
                              }}
                              placeholder={`Enter ${selectedFilterCol.label.toLowerCase()}…`}
                              className="flex-1"
                            />
                            {filterRequiresRange(draftOp) && (
                              <Input
                                size="sm"
                                type={
                                  selectedFilterCol.dataType === "date"
                                    ? "date"
                                    : "text"
                                }
                                value={draftValueEnd}
                                onChange={(e) =>
                                  setDraftValueEnd(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitFilterClause();
                                  }
                                }}
                                placeholder="To…"
                                className="w-24"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Operator list (Shopify Is / Is not style) */}
                    <div className="flex flex-col gap-0.5 border-t border-grid-border pt-1.5">
                      {selectedFilterCol.operators.map((op) => {
                        const isSelected = op === draftOp;
                        return (
                          <button
                            key={op}
                            type="button"
                            onClick={() => {
                              setDraftOp(op);
                              if (!filterRequiresValue(op)) {
                                const nextClause: FilterClause = {
                                  id: selectedFilterCol.id,
                                  operator: op,
                                  value: null,
                                };
                                onFilterClausesChange([
                                  ...filterClauses,
                                  nextClause,
                                ]);
                                setSelectedFilterColId(null);
                                setFilterMenuOpen(false);
                              }
                            }}
                            className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                          >
                            <span className="inline-flex size-4 items-center justify-center">
                              {isSelected && (
                                <CheckIcon
                                  className="size-3.5 text-foreground"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <span>{getOperatorLabel(op)}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Apply / Back footer */}
                    {filterRequiresValue(draftOp) &&
                      !(
                        selectedFilterCol.enumValues &&
                        selectedFilterCol.enumValues.length > 0
                      ) && (
                        <div className="flex items-center justify-between gap-2 border-t border-grid-border pt-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            onClick={() => setSelectedFilterColId(null)}
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            disabled={!draftValue.trim()}
                            onClick={() => commitFilterClause()}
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

        {/* Right-side compact control cluster (uniform h-8, gap-1.5) */}
        <div className="ms-auto flex items-center gap-1.5">
          {customActions.map((action, index) => {
            const btn = (
              <Button
                key={`${action.label}-${index}`}
                type="button"
                shape="control"
                variant="tertiary"
                size="sm"
                onClick={action.onClick}
                className="h-8 gap-1.5 px-3 text-label"
              >
                {action.icon}
                <span>{action.label}</span>
              </Button>
            );
            if (!action.shortcut) return btn;
            return (
              <Tooltip key={`${action.label}-${index}`}>
                <TooltipTrigger render={btn} />
                <TooltipPopup>
                  {action.label} ({action.shortcut})
                </TooltipPopup>
              </Tooltip>
            );
          })}

          {/* Active state pills for Group / Sort / Hidden Fields */}
          {activeGroupLabel && (
            <button
              type="button"
              onClick={() => onGroupByChange([])}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
              title="Clear grouping"
            >
              <ListTreeIcon className="size-3" aria-hidden="true" />
              <span>Group · {activeGroupLabel}</span>
              <XIcon className="size-3" aria-hidden="true" />
            </button>
          )}
          {primarySortCol && onClearSorting && (
            <button
              type="button"
              onClick={onClearSorting}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-secondary px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
              title="Clear sort"
            >
              <ArrowUpDownIcon className="size-3" aria-hidden="true" />
              <span>
                Sort · {primarySortCol.label}
                {primarySort?.desc ? " ↓" : " ↑"}
              </span>
              <XIcon className="size-3" aria-hidden="true" />
            </button>
          )}
          {hiddenColumnsCount > 0 && (
            <button
              type="button"
              onClick={() => setDisplayOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-secondary px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <EyeOffIcon className="size-3.5" aria-hidden="true" />
              <span>{hiddenColumnsCount} hidden</span>
            </button>
          )}

          {onAutoFitAll && features.columnResizing && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    shape="control"
                    variant="tertiary"
                    aria-label="Auto-fit all columns"
                    onClick={onAutoFitAll}
                    className="size-8 rounded-control text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <AutoFitColumnsIcon
                      className="size-4"
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipPopup>Auto-fit all columns (Alt+Shift+F)</TooltipPopup>
            </Tooltip>
          )}

          {/* Single Compact Columns / Sort / Display Popover Button */}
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
                          aria-label="Display, sort, and columns"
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
                <TooltipPopup>Display, sort &amp; columns</TooltipPopup>
              </Tooltip>
              <PopoverPopup
                align="end"
                sideOffset={6}
                className="w-72 p-0 text-sm"
              >
                {/* Sort by & Group by & Display toggles */}
                <div className="flex flex-col gap-1.5 p-2.5">
                  {showSort && onSetSorting && (
                    <div className="relative flex items-center justify-between gap-2">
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
                            {columns.map((col) => {
                              const active = primarySort?.id === col.id;
                              return (
                                <button
                                  key={col.id}
                                  type="button"
                                  onClick={() => handleSortFieldSelect(col.id)}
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
                            onClick={() => handleSortDirSelect(false)}
                            className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                          >
                            <span className="inline-flex size-4 items-center justify-center">
                              {primarySort && !primarySort.desc && (
                                <CheckIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <span
                              className={cn(
                                primarySort &&
                                  !primarySort.desc &&
                                  "font-semibold",
                              )}
                            >
                              Ascending
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSortDirSelect(true)}
                            className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-surface-hover"
                          >
                            <span className="inline-flex size-4 items-center justify-center">
                              {primarySort?.desc && (
                                <CheckIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <span
                              className={cn(
                                primarySort?.desc && "font-semibold",
                              )}
                            >
                              Descending
                            </span>
                          </button>
                          {primarySort && onClearSorting && (
                            <>
                              <div className="my-1 h-px bg-grid-border" />
                              <button
                                type="button"
                                onClick={() => {
                                  onClearSorting();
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

                  {showGrouping && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm text-foreground">
                        <ListTreeIcon
                          className="size-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Group by</span>
                      </span>
                      <Select
                        value={groupBy[0] ?? "__none__"}
                        onValueChange={(val) =>
                          onGroupByChange(
                            !val || val === "__none__" ? [] : [val],
                          )
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label="Group by column"
                          className="h-7 w-32 rounded-control border-0 bg-surface-secondary px-2 text-xs font-medium"
                        >
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">None</SelectItem>
                          {groupableColumns.map((g) => (
                            <SelectItem key={g.id} value={g.id}>
                              {g.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {showDensity && (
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

                  {onWrapTextChange && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
                      <span className="text-sm text-foreground">Wrap text</span>
                      <Switch
                        checked={wrapText}
                        onCheckedChange={(checked) =>
                          onWrapTextChange(Boolean(checked))
                        }
                        aria-label="Wrap text"
                      />
                    </label>
                  )}

                  {showGridlinesToggle && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
                      <span className="text-sm text-foreground">Gridlines</span>
                      <Switch
                        checked={showGridlines}
                        onCheckedChange={(checked) =>
                          onGridlinesChange(Boolean(checked))
                        }
                        aria-label="Show gridlines"
                      />
                    </label>
                  )}

                  {showZebraToggle && (
                    <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5">
                      <span className="text-sm text-foreground">
                        Zebra rows
                      </span>
                      <Switch
                        checked={showZebra}
                        onCheckedChange={(checked) =>
                          onZebraChange(Boolean(checked))
                        }
                        aria-label="Zebra striping"
                      />
                    </label>
                  )}
                </div>

                {/* Columns reorder + eye visibility list (Shopify style) */}
                {showColumns && (
                  <div className="border-t border-grid-border p-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Columns
                      </span>
                      <div className="flex items-center gap-2.5">
                        {onAutoFitAll && features.columnResizing && (
                          <button
                            type="button"
                            onClick={() => {
                              onAutoFitAll();
                              setDisplayOpen(false);
                            }}
                            className="text-xs font-medium text-primary transition-colors hover:underline"
                          >
                            Auto-fit all
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onResetView}
                          className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                        >
                          Reset defaults
                        </button>
                      </div>
                    </div>
                    <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
                      {columns.map((col) => (
                        <div
                          key={col.id}
                          draggable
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
                            <GripVerticalIcon
                              className="size-3.5 shrink-0 cursor-grab text-muted-foreground/70"
                              aria-hidden="true"
                            />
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
                          {col.canHide && (
                            <button
                              type="button"
                              aria-label={
                                col.visible
                                  ? `Hide ${col.label} column`
                                  : `Show ${col.label} column`
                              }
                              onClick={() =>
                                onToggleColumnVisibility(col.id, !col.visible)
                              }
                              className={cn(
                                "inline-flex size-6 shrink-0 items-center justify-center rounded-control transition-colors hover:bg-surface-secondary",
                                col.visible
                                  ? "text-foreground"
                                  : "text-muted-foreground/60",
                              )}
                            >
                              {col.visible ? (
                                <EyeIcon
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              ) : (
                                <EyeOffIcon
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Export actions footer */}
                {showExport && (
                  <div className="flex items-center gap-1 border-t border-grid-border p-2">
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
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      className="flex-1 gap-1.5 text-xs"
                      onClick={() => {
                        onExportXlsx();
                        setDisplayOpen(false);
                      }}
                    >
                      <SpreadsheetIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      <span>Excel</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      className="flex-1 gap-1.5 text-xs"
                      onClick={() => {
                        onCopyTsv();
                        setDisplayOpen(false);
                      }}
                    >
                      <CopyIcon className="size-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </Button>
                  </div>
                )}
              </PopoverPopup>
            </Popover>
          )}

          {/* Compact Refresh icon */}
          {canRefresh && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    variant="tertiary"
                    aria-label="Refresh data"
                    onClick={onRefresh}
                    disabled={isRevalidating}
                    className="size-8 rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <RefreshCwIcon
                      className={cn("size-4", isRevalidating && "animate-spin")}
                      aria-hidden="true"
                    />
                  </Button>
                }
              />
              <TooltipPopup>Refresh data</TooltipPopup>
            </Tooltip>
          )}

          {features.shortcutsOverlay && onOpenShortcuts && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    shape="control"
                    variant="tertiary"
                    aria-label="Keyboard shortcuts"
                    onClick={onOpenShortcuts}
                    className="size-8 rounded-control text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <KeyboardIcon className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup>Keyboard shortcuts (?)</TooltipPopup>
            </Tooltip>
          )}

          {features.fullscreen && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    shape="control"
                    variant="tertiary"
                    aria-label={
                      isFullscreen ? "Exit fullscreen" : "Fullscreen grid"
                    }
                    onClick={onToggleFullscreen}
                    className={cn(
                      "size-8 rounded-control text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                      isFullscreen && "bg-surface-secondary text-foreground",
                    )}
                  >
                    <ExpandCellIcon className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup>
                {isFullscreen ? "Exit fullscreen (Esc)" : "Fullscreen grid"}
              </TooltipPopup>
            </Tooltip>
          )}

          {/* Compact Save View button when filters are active */}
          {onSaveView && filterClauses.length > 0 && (
            <Popover open={savePopoverOpen} onOpenChange={setSavePopoverOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    className="h-8 rounded-full px-2.5 text-xs font-medium text-foreground hover:bg-surface-hover"
                  >
                    Save
                  </Button>
                }
              />
              <PopoverPopup align="end" sideOffset={6} className="w-60 p-3">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Save current view
                  </span>
                  <Input
                    size="sm"
                    value={saveViewName}
                    onChange={(e) => setSaveViewName(e.target.value)}
                    placeholder="View name…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && saveViewName.trim()) {
                        onSaveView(saveViewName.trim());
                        setSaveViewName("");
                        setSavePopoverOpen(false);
                      }
                    }}
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => setSavePopoverOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={!saveViewName.trim()}
                      onClick={() => {
                        onSaveView(saveViewName.trim());
                        setSaveViewName("");
                        setSavePopoverOpen(false);
                      }}
                    >
                      Save
                    </Button>
                  </div>
                </div>
              </PopoverPopup>
            </Popover>
          )}
        </div>
      </div>
    </div>
  );
}

export function buildManagedColumnItems<TData extends RowData>(
  orderedColumns: DataGridColumnDef<TData>[],
  visibility: Record<string, boolean>,
  pinning: { start?: string[]; end?: string[] },
): ManagedGridColumnItem[] {
  return orderedColumns
    .filter(
      (c) =>
        !c.isRowNumber &&
        !c.isExpand &&
        c.id !== "__select" &&
        c.id !== "__gutter",
    )
    .map((col, idx) => {
      const id = String(col.id ?? col.accessorKey ?? `col-${idx}`);
      const dataType = getColumnType(col as Record<string, unknown>);
      const operators =
        col.filterOperators ?? FILTER_OPERATORS_BY_TYPE[dataType] ?? [];
      const pin = pinning.start?.includes(id)
        ? "start"
        : pinning.end?.includes(id)
          ? "end"
          : false;
      return {
        id,
        label:
          col.label ??
          col.meta?.headerTitle ??
          (typeof col.header === "string" ? col.header : id),
        visible: visibility[id] !== false,
        canHide: col.enableHiding !== false,
        pin,
        canPin: col.pinnable !== false && col.enablePinning !== false,
        dataType,
        operators,
      };
    });
}
