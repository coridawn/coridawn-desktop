"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { ColumnTypeIcon } from "@coridawn/ui/components/ui/column-type-icon";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  ArrowDownIcon,
  ArrowExpandIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ColumnsIcon,
  CopyIcon,
  CsvIcon,
  DownloadIcon,
  EyeOffIcon,
  FilterIcon,
  ListTreeIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SlidersIcon,
  SortIcon,
  SpreadsheetIcon,
  TableIcon,
  UnpinIcon,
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
  showGridlines: boolean;
  onGridlinesChange: (show: boolean) => void;
  showZebra: boolean;
  onZebraChange: (show: boolean) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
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
  onPinColumn,
  onMoveColumn,
  onResetView,
  showGridlines,
  onGridlinesChange,
  showZebra,
  onZebraChange,
  isFullscreen,
  onToggleFullscreen,
  onExportCsv,
  onExportXlsx,
  onCopyTsv,
  canRefresh,
  isRevalidating,
  lastUpdatedAt,
  onRefresh,
  savedViews,
  activeViewId,
  onSelectView,
  onSaveView,
  sorting = [],
  sortingCount,
  onSetSorting,
  onClearSorting,
  searchInputRef,
  searchOpen: controlledSearchOpen,
  onSearchOpenChange,
  extra,
}: UnifiedDataGridToolbarProps): React.ReactElement | null {
  const [colSearch, setColSearch] = React.useState("");
  const [saveViewName, setSaveViewName] = React.useState("");
  const [savePopoverOpen, setSavePopoverOpen] = React.useState(false);
  const [internalSearchOpen, setInternalSearchOpen] = React.useState(
    Boolean(globalFilter),
  );
  const localSearchRef = React.useRef<HTMLInputElement | null>(null);
  const resolvedSearchRef = searchInputRef ?? localSearchRef;
  const isSearchExpanded =
    controlledSearchOpen ?? (internalSearchOpen || globalFilter.length > 0);

  const setSearchOpen = React.useCallback(
    (next: boolean) => {
      if (controlledSearchOpen === undefined) setInternalSearchOpen(next);
      onSearchOpenChange?.(next);
    },
    [controlledSearchOpen, onSearchOpenChange],
  );

  React.useEffect(() => {
    if (isSearchExpanded) {
      resolvedSearchRef.current?.focus();
    }
  }, [isSearchExpanded, resolvedSearchRef]);

  const filterableColumns = React.useMemo(
    () => columns.filter((c) => c.operators.length > 0),
    [columns],
  );
  const [draftColId, setDraftColId] = React.useState(
    () => filterableColumns[0]?.id ?? "",
  );
  const resolvedDraftCol =
    filterableColumns.find((c) => c.id === draftColId) ?? filterableColumns[0];
  const draftOperators = resolvedDraftCol?.operators ?? ["contains"];
  const [draftOp, setDraftOp] = React.useState<FilterOperator>(
    () => draftOperators[0] ?? "contains",
  );
  const [draftValue, setDraftValue] = React.useState("");
  const [draftValueEnd, setDraftValueEnd] = React.useState("");

  React.useEffect(() => {
    if (resolvedDraftCol && !resolvedDraftCol.operators.includes(draftOp)) {
      setDraftOp(resolvedDraftCol.operators[0] ?? "contains");
    }
  }, [resolvedDraftCol, draftOp]);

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
  const showFullscreen = toolbarConfig?.showFullscreen ?? features.fullscreen;
  const showGrouping = features.grouping && groupableColumns.length > 0;
  const customActions = toolbarConfig?.customActions ?? [];

  const hasSavedViews = features.savedViews && (savedViews?.length ?? 0) > 0;
  const hasToolbarRow =
    showSearch ||
    showFilters ||
    showColumns ||
    showDensity ||
    showSort ||
    showExport ||
    showGridlinesToggle ||
    showZebraToggle ||
    showFullscreen ||
    showGrouping ||
    canRefresh ||
    customActions.length > 0 ||
    Boolean(extra);

  if (!hasSavedViews && !hasToolbarRow && filterClauses.length === 0) {
    return null;
  }

  const hiddenColumnsCount = columns.filter(
    (c) => c.canHide && !c.visible,
  ).length;
  const activeGroupLabel = groupBy[0]
    ? (groupableColumns.find((g) => g.id === groupBy[0])?.label ?? groupBy[0])
    : null;
  const activeSortCount = sortingCount ?? sorting.length;

  const filteredColumns = columns.filter((c) =>
    colSearch.trim()
      ? c.label.toLowerCase().includes(colSearch.trim().toLowerCase())
      : true,
  );

  const lastUpdatedText = lastUpdatedAt
    ? `Last updated ${new Date(lastUpdatedAt).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })} — click to refresh`
    : "Click to refresh";

  const addFilterClause = () => {
    if (!resolvedDraftCol) return;
    const requiresVal = filterRequiresValue(draftOp);
    const requiresRange = filterRequiresRange(draftOp);
    if (requiresVal && !requiresRange && !draftValue.trim()) return;
    if (requiresRange && (!draftValue.trim() || !draftValueEnd.trim())) return;

    const value: FilterClause["value"] = !requiresVal
      ? null
      : requiresRange
        ? [draftValue.trim(), draftValueEnd.trim()]
        : draftValue.trim();

    onFilterClausesChange([
      ...filterClauses,
      { id: resolvedDraftCol.id, operator: draftOp, value },
    ]);
    setDraftValue("");
    setDraftValueEnd("");
  };

  const toggleSortColumn = (colId: string) => {
    if (!onSetSorting) return;
    const existing = sorting.find((s) => s.id === colId);
    if (!existing) {
      onSetSorting([...sorting, { id: colId, desc: false }]);
    } else if (!existing.desc) {
      onSetSorting(
        sorting.map((s) => (s.id === colId ? { ...s, desc: true } : s)),
      );
    } else {
      onSetSorting(sorting.filter((s) => s.id !== colId));
    }
  };

  return (
    <div className="flex flex-col bg-card">
      {hasSavedViews && (
        <div
          role="tablist"
          aria-label="Saved views"
          className="flex flex-wrap items-center gap-1 border-b border-grid-border bg-grid-header-bg px-2.5 py-1.5"
        >
          {savedViews?.map((view) => {
            const active = view.id === activeViewId;
            return (
              <Button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={active}
                size="sm"
                shape="control"
                variant={active ? "secondary" : "tertiary"}
                onClick={() => onSelectView?.(view.id)}
                className={cn(
                  "h-7 gap-1.5 px-2.5 text-xs",
                  active && "bg-card text-foreground shadow-100",
                )}
              >
                <span>{view.name}</span>
                {view.count !== undefined && (
                  <Badge variant={active ? "info-light" : "outline"} size="xs">
                    {view.count}
                  </Badge>
                )}
              </Button>
            );
          })}
          {onSaveView && (
            <Popover open={savePopoverOpen} onOpenChange={setSavePopoverOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    shape="control"
                    variant="tertiary"
                    className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    <span>Save view</span>
                  </Button>
                }
              />
              <PopoverPopup align="start" className="w-64 p-3 flex flex-col gap-2">
                <span className="text-xs font-medium text-foreground">
                  Save current view
                </span>
                <Input
                  size="sm"
                  placeholder="View name (e.g. Overdue GST)"
                  value={saveViewName}
                  onChange={(e) => setSaveViewName(e.target.value)}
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
                    shape="control"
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
                      if (!saveViewName.trim()) return;
                      onSaveView(saveViewName.trim());
                      setSaveViewName("");
                      setSavePopoverOpen(false);
                    }}
                  >
                    Save
                  </Button>
                </div>
              </PopoverPopup>
            </Popover>
          )}
        </div>
      )}

      {/* Single-line compact 38px Airtable toolbar */}
      {hasToolbarRow && (
        <div className="flex min-h-9.5 flex-wrap items-center justify-between gap-2 border-b border-grid-border bg-card px-2.5 py-1">
          {/* Left: View indicator + extra caller controls */}
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground/85">
              <TableIcon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                {savedViews?.find((v) => v.id === activeViewId)?.name ??
                  "Grid view"}
              </span>
            </span>
            {extra}
          </div>

          {/* Right: Airtable exact control order */}
          <div className="flex flex-wrap items-center gap-1">
            {showColumns && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      shape="control"
                      variant={hiddenColumnsCount > 0 ? "secondary" : "tertiary"}
                      size="sm"
                      className={cn(
                        "h-7 gap-1.5 px-2 text-xs",
                        hiddenColumnsCount > 0 &&
                          "bg-badge-info text-badge-info-foreground hover:bg-badge-info/85",
                      )}
                    >
                      {hiddenColumnsCount > 0 ? (
                        <EyeOffIcon className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ColumnsIcon className="size-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {hiddenColumnsCount > 0
                          ? `${hiddenColumnsCount} hidden ${hiddenColumnsCount === 1 ? "field" : "fields"}`
                          : "Hide fields"}
                      </span>
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-80 p-3 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-grid-border pb-2">
                    <span className="text-sm font-medium text-foreground">
                      Fields &amp; pinning
                    </span>
                    <Button
                      type="button"
                      shape="control"
                      variant="tertiary"
                      size="sm"
                      onClick={onResetView}
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                    >
                      <RefreshCwIcon className="size-3" aria-hidden="true" />
                      <span>Reset view</span>
                    </Button>
                  </div>
                  <Input
                    size="sm"
                    placeholder="Find a field..."
                    value={colSearch}
                    onChange={(e) => setColSearch(e.target.value)}
                  />
                  <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                    {filteredColumns.map((col, idx) => (
                      <div
                        key={col.id}
                        className="flex items-center justify-between gap-1.5 rounded-md px-1.5 py-1 hover:bg-surface-hover transition-colors"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs text-foreground">
                          <Checkbox
                            checked={col.visible}
                            disabled={!col.canHide}
                            onCheckedChange={(checked) =>
                              onToggleColumnVisibility(col.id, Boolean(checked))
                            }
                          />
                          <ColumnTypeIcon dataType={col.dataType} />
                          <span className="truncate">{col.label}</span>
                        </label>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {features.columnPinning && col.canPin && (
                            <>
                              <Button
                                type="button"
                                size="icon"
                                shape="control"
                                variant={
                                  col.pin === "start" ? "secondary" : "tertiary"
                                }
                                className="size-6"
                                aria-label={`Pin ${col.label} left`}
                                title="Pin left"
                                onClick={() =>
                                  onPinColumn(
                                    col.id,
                                    col.pin === "start" ? false : "left",
                                  )
                                }
                              >
                                <ArrowLeftIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                shape="control"
                                variant={
                                  col.pin === "end" ? "secondary" : "tertiary"
                                }
                                className="size-6"
                                aria-label={`Pin ${col.label} right`}
                                title="Pin right"
                                onClick={() =>
                                  onPinColumn(
                                    col.id,
                                    col.pin === "end" ? false : "right",
                                  )
                                }
                              >
                                <ArrowRightIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                              {col.pin && (
                                <Button
                                  type="button"
                                  size="icon"
                                  shape="control"
                                  variant="tertiary"
                                  className="size-6"
                                  aria-label={`Unpin ${col.label}`}
                                  title="Unpin"
                                  onClick={() => onPinColumn(col.id, false)}
                                >
                                  <UnpinIcon
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                </Button>
                              )}
                            </>
                          )}
                          {features.columnReordering && (
                            <>
                              <Button
                                type="button"
                                size="icon"
                                shape="control"
                                variant="tertiary"
                                className="size-6"
                                aria-label={`Move ${col.label} up`}
                                disabled={idx === 0}
                                onClick={() => onMoveColumn(col.id, -1)}
                              >
                                <ArrowUpIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                shape="control"
                                variant="tertiary"
                                className="size-6"
                                aria-label={`Move ${col.label} down`}
                                disabled={idx === filteredColumns.length - 1}
                                onClick={() => onMoveColumn(col.id, 1)}
                              >
                                <ArrowDownIcon
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </PopoverPopup>
              </Popover>
            )}

            {showFilters && filterableColumns.length > 0 && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={
                        filterClauses.length > 0 ? "secondary" : "tertiary"
                      }
                      className={cn(
                        "h-7 shrink-0 gap-1.5 px-2 text-xs",
                        filterClauses.length > 0 &&
                          "bg-badge-success text-badge-success-foreground hover:bg-badge-success/85",
                      )}
                    >
                      <FilterIcon className="size-3.5" aria-hidden="true" />
                      <span>
                        {filterClauses.length > 0
                          ? `${filterClauses.length} ${filterClauses.length === 1 ? "filter" : "filters"}`
                          : "Filter"}
                      </span>
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-80 p-3 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      Add filter condition
                    </span>
                    {filterClauses.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        shape="control"
                        variant="tertiary"
                        className="h-6 px-2 text-xs"
                        onClick={onClearAllFilters}
                      >
                        Clear all
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Select
                      value={resolvedDraftCol?.id ?? ""}
                      onValueChange={(v) => {
                        if (v) setDraftColId(v);
                      }}
                    >
                      <SelectTrigger size="sm" aria-label="Filter column">
                        <SelectValue placeholder="Column" />
                      </SelectTrigger>
                      <SelectContent>
                        {filterableColumns.map((col) => (
                          <SelectItem key={col.id} value={col.id}>
                            {col.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={draftOp}
                      onValueChange={(v) => {
                        if (v) setDraftOp(v as FilterOperator);
                      }}
                    >
                      <SelectTrigger size="sm" aria-label="Filter operator">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {draftOperators.map((op) => (
                          <SelectItem key={op} value={op}>
                            {getOperatorLabel(op)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {filterRequiresValue(draftOp) &&
                      (filterRequiresRange(draftOp) ? (
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            size="sm"
                            placeholder="From"
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                          />
                          <Input
                            size="sm"
                            placeholder="To"
                            value={draftValueEnd}
                            onChange={(e) => setDraftValueEnd(e.target.value)}
                          />
                        </div>
                      ) : resolvedDraftCol?.enumValues &&
                        resolvedDraftCol.enumValues.length > 0 ? (
                        <Select
                          value={draftValue}
                          onValueChange={(val) => setDraftValue(val ?? "")}
                        >
                          <SelectTrigger size="sm">
                            <SelectValue placeholder="Choose value..." />
                          </SelectTrigger>
                          <SelectContent>
                            {resolvedDraftCol.enumValues.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          size="sm"
                          placeholder="Value..."
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addFilterClause();
                            }
                          }}
                        />
                      ))}

                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={addFilterClause}
                    >
                      <PlusIcon className="size-3.5" aria-hidden="true" />
                      <span>Add condition</span>
                    </Button>
                  </div>
                </PopoverPopup>
              </Popover>
            )}

            {showGrouping && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={activeGroupLabel ? "secondary" : "tertiary"}
                      className={cn(
                        "h-7 shrink-0 gap-1.5 px-2 text-xs",
                        activeGroupLabel &&
                          "bg-badge-ai text-badge-ai-foreground hover:bg-badge-ai/85",
                      )}
                    >
                      <ListTreeIcon className="size-3.5" aria-hidden="true" />
                      <span>
                        {activeGroupLabel
                          ? `Grouped by ${activeGroupLabel}`
                          : "Group"}
                      </span>
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-56 p-1.5 flex flex-col gap-0.5"
                >
                  <Button
                    type="button"
                    size="sm"
                    shape="control"
                    variant={!activeGroupLabel ? "secondary" : "tertiary"}
                    className="h-7 w-full justify-start px-2 text-xs"
                    onClick={() => onGroupByChange([])}
                  >
                    No grouping
                  </Button>
                  {groupableColumns.map((col) => {
                    const isSelected = groupBy[0] === col.id;
                    return (
                      <Button
                        key={col.id}
                        type="button"
                        size="sm"
                        shape="control"
                        variant={isSelected ? "secondary" : "tertiary"}
                        className="h-7 w-full justify-start gap-2 px-2 text-xs"
                        onClick={() => onGroupByChange([col.id])}
                      >
                        <span className="truncate">{col.label}</span>
                      </Button>
                    );
                  })}
                </PopoverPopup>
              </Popover>
            )}

            {showSort && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={activeSortCount > 0 ? "secondary" : "tertiary"}
                      className={cn(
                        "h-7 shrink-0 gap-1.5 px-2 text-xs",
                        activeSortCount > 0 &&
                          "bg-badge-warning text-badge-warning-foreground hover:bg-badge-warning/85",
                      )}
                    >
                      <SortIcon className="size-3.5" aria-hidden="true" />
                      <span>
                        {activeSortCount > 0
                          ? `Sorted by ${activeSortCount} ${activeSortCount === 1 ? "field" : "fields"}`
                          : "Sort"}
                      </span>
                      {activeSortCount > 0 && onClearSorting && (
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label="Clear sorting"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClearSorting();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              onClearSorting();
                            }
                          }}
                          className="inline-flex size-4 items-center justify-center rounded-sm hover:bg-foreground/10"
                        >
                          <XIcon className="size-3" aria-hidden="true" />
                        </span>
                      )}
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-60 p-1.5 flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-xs font-medium text-muted-foreground">
                      Sort by field
                    </span>
                    {activeSortCount > 0 && onClearSorting && (
                      <Button
                        type="button"
                        size="sm"
                        shape="control"
                        variant="tertiary"
                        className="h-6 px-1.5 text-xs"
                        onClick={onClearSorting}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                  {columns.map((col) => {
                    const existing = sorting.find((s) => s.id === col.id);
                    return (
                      <Button
                        key={col.id}
                        type="button"
                        size="sm"
                        shape="control"
                        variant={existing ? "secondary" : "tertiary"}
                        className="h-7 w-full justify-between px-2 text-xs"
                        onClick={() => toggleSortColumn(col.id)}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <ColumnTypeIcon dataType={col.dataType} />
                          <span className="truncate">{col.label}</span>
                        </span>
                        {existing && (
                          <span className="text-xs text-muted-foreground">
                            {existing.desc ? "Z→A" : "A→Z"}
                          </span>
                        )}
                      </Button>
                    );
                  })}
                </PopoverPopup>
              </Popover>
            )}

            {customActions.map((action, index) => (
              <Button
                key={index}
                type="button"
                shape="control"
                variant="tertiary"
                size="sm"
                onClick={action.onClick}
                className="h-7 gap-1.5 px-2 text-xs"
              >
                {action.icon}
                <span>{action.label}</span>
              </Button>
            ))}

            {showDensity && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      shape="control"
                      variant="tertiary"
                      size="icon"
                      className="size-7"
                      aria-label="Row density"
                      title={`Row density: ${density}`}
                    >
                      <SlidersIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-40 p-1.5 flex flex-col gap-0.5"
                >
                  {(["compact", "comfortable", "spacious"] as const).map(
                    (preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        shape="control"
                        variant={density === preset ? "secondary" : "tertiary"}
                        className="h-7 w-full justify-start px-2 text-xs capitalize"
                        onClick={() => onDensityChange(preset)}
                      >
                        {preset}
                      </Button>
                    ),
                  )}
                  {(showGridlinesToggle || showZebraToggle) && (
                    <div className="my-1 h-px bg-grid-border" />
                  )}
                  {showGridlinesToggle && (
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={showGridlines ? "secondary" : "tertiary"}
                      className="h-7 w-full justify-start px-2 text-xs"
                      onClick={() => onGridlinesChange(!showGridlines)}
                    >
                      Gridlines
                    </Button>
                  )}
                  {showZebraToggle && (
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={showZebra ? "secondary" : "tertiary"}
                      className="h-7 w-full justify-start px-2 text-xs"
                      onClick={() => onZebraChange(!showZebra)}
                    >
                      Zebra stripes
                    </Button>
                  )}
                </PopoverPopup>
              </Popover>
            )}

            {showExport && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      shape="control"
                      variant="tertiary"
                      size="icon"
                      className="size-7"
                      aria-label="Export data"
                      title="Export"
                    >
                      <DownloadIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-48 p-1.5 flex flex-col gap-0.5"
                >
                  <Button
                    type="button"
                    shape="control"
                    variant="tertiary"
                    size="sm"
                    className="h-7 w-full justify-start gap-2 px-2 text-xs"
                    onClick={onExportCsv}
                  >
                    <CsvIcon className="size-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </Button>
                  <Button
                    type="button"
                    shape="control"
                    variant="tertiary"
                    size="sm"
                    className="h-7 w-full justify-start gap-2 px-2 text-xs"
                    onClick={onExportXlsx}
                  >
                    <SpreadsheetIcon className="size-3.5" aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </Button>
                  <Button
                    type="button"
                    shape="control"
                    variant="tertiary"
                    size="sm"
                    className="h-7 w-full justify-start gap-2 px-2 text-xs"
                    onClick={onCopyTsv}
                  >
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                    <span>Copy as TSV</span>
                  </Button>
                </PopoverPopup>
              </Popover>
            )}

            {canRefresh && (
              <Button
                type="button"
                shape="control"
                variant="tertiary"
                size="icon"
                className="size-7"
                aria-label="Refresh grid data"
                title={lastUpdatedText}
                onClick={onRefresh}
              >
                <RefreshCwIcon
                  className={cn(
                    "size-3.5",
                    isRevalidating && "animate-spin text-primary",
                  )}
                  aria-hidden="true"
                />
              </Button>
            )}

            {showFullscreen && (
              <Button
                type="button"
                shape="control"
                variant={isFullscreen ? "secondary" : "tertiary"}
                size="icon"
                className="size-7"
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                onClick={onToggleFullscreen}
              >
                <ArrowExpandIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}

            {/* Collapsible Airtable Search on the far right */}
            {showSearch &&
              (isSearchExpanded ? (
                <div className="relative flex items-center">
                  <SearchIcon
                    className="pointer-events-none absolute start-2 size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    ref={resolvedSearchRef}
                    type="search"
                    size="sm"
                    value={globalFilter}
                    onChange={(e) => onGlobalFilterChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        if (globalFilter) {
                          onGlobalFilterChange("");
                        } else {
                          setSearchOpen(false);
                        }
                      }
                    }}
                    onBlur={() => {
                      if (!globalFilter) setSearchOpen(false);
                    }}
                    placeholder="Find in view..."
                    aria-label="Search table"
                    className="h-7 w-52 ps-7 pe-6 text-xs"
                  />
                  <button
                    type="button"
                    aria-label="Close search"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onGlobalFilterChange("");
                      setSearchOpen(false);
                    }}
                    className="absolute end-1.5 inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-3" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  shape="control"
                  variant="tertiary"
                  size="icon"
                  className="size-7"
                  aria-label="Find in view"
                  title="Find in view (Ctrl+F)"
                  onClick={() => setSearchOpen(true)}
                >
                  <SearchIcon className="size-3.5" aria-hidden="true" />
                </Button>
              ))}
          </div>
        </div>
      )}

      {filterClauses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-grid-border bg-grid-header-bg/50 px-2.5 py-1.5">
          {filterClauses.map((clause, index) => {
            const colLabel =
              columns.find((c) => c.id === clause.id)?.label ?? clause.id;
            const valueText = Array.isArray(clause.value)
              ? `${clause.value[0]} – ${clause.value[1]}`
              : clause.value === null
                ? ""
                : String(clause.value);
            return (
              <Badge
                key={`${clause.id}-${clause.operator}-${index}`}
                variant="success-light"
                className="gap-1.5"
              >
                <span>
                  {colLabel} {getOperatorLabel(clause.operator).toLowerCase()}
                  {valueText ? ` "${valueText}"` : ""}
                </span>
                <button
                  type="button"
                  aria-label={`Remove filter on ${colLabel}`}
                  className="inline-flex items-center justify-center rounded-full hover:text-foreground"
                  onClick={() =>
                    onFilterClausesChange(
                      filterClauses.filter((_, i) => i !== index),
                    )
                  }
                >
                  <XIcon className="size-3" aria-hidden="true" />
                </button>
              </Badge>
            );
          })}
          <Button
            type="button"
            shape="control"
            variant="tertiary"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={onClearAllFilters}
          >
            Clear all
          </Button>
        </div>
      )}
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
