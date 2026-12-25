"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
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
  sortingCount?: number;
  onClearSorting?: () => void;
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
  sortingCount = 0,
  onClearSorting,
  extra,
}: UnifiedDataGridToolbarProps): React.ReactElement | null {
  const [colSearch, setColSearch] = React.useState("");
  const [saveViewName, setSaveViewName] = React.useState("");
  const [savePopoverOpen, setSavePopoverOpen] = React.useState(false);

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

  return (
    <div className="flex flex-col gap-2 border-b border-grid-border bg-card px-3 py-2.5">
      {hasSavedViews && (
        <div
          role="tablist"
          aria-label="Saved views"
          className="flex flex-wrap items-center gap-1.5"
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
                variant={active ? "secondary" : "tertiary"}
                onClick={() => onSelectView?.(view.id)}
                className="rounded-full gap-1.5"
              >
                <span>{view.name}</span>
                {view.count !== undefined && (
                  <Badge variant={active ? "info-light" : "outline"}>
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
                    variant="tertiary"
                    className="rounded-full gap-1 text-muted-foreground"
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

      {hasToolbarRow && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {showSearch && (
              <div className="relative min-w-44 max-w-xs flex-1">
                <SearchIcon
                  className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  size="sm"
                  value={globalFilter}
                  onChange={(e) => onGlobalFilterChange(e.target.value)}
                  placeholder="Search records..."
                  aria-label="Search table"
                  className="ps-8"
                />
              </div>
            )}

            {showFilters && filterableColumns.length > 0 && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      shape="control"
                      variant={filterClauses.length > 0 ? "secondary" : "tertiary"}
                      className={cn(
                        "shrink-0 gap-1.5",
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
                <PopoverPopup align="start" className="w-80 p-3 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      Add filter condition
                    </span>
                    {filterClauses.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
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
              <Select
                value={groupBy[0] ?? "__none__"}
                onValueChange={(v) => {
                  onGroupByChange(!v || v === "__none__" ? [] : [v]);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Group rows by"
                  className={cn(
                    "w-fit min-w-32",
                    activeGroupLabel &&
                      "border-transparent bg-badge-ai text-badge-ai-foreground hover:bg-badge-ai/85",
                  )}
                >
                  <ListTreeIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  <SelectValue placeholder="Group">
                    {activeGroupLabel ? `Grouped by ${activeGroupLabel}` : "Group"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">No grouping</SelectItem>
                  {groupableColumns.map((col) => (
                    <SelectItem key={col.id} value={col.id}>
                      Group: {col.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {sortingCount > 0 && (
              <Button
                type="button"
                size="sm"
                shape="control"
                variant="secondary"
                onClick={onClearSorting}
                title="Clear active sort"
                className="shrink-0 gap-1.5 bg-badge-warning text-badge-warning-foreground hover:bg-badge-warning/85"
              >
                <SortIcon className="size-3.5" aria-hidden="true" />
                <span>
                  Sorted by {sortingCount}{" "}
                  {sortingCount === 1 ? "field" : "fields"}
                </span>
                <XIcon className="size-3 opacity-80" aria-hidden="true" />
              </Button>
            )}

            {extra}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {customActions.map((action, index) => (
              <Button
                key={index}
                type="button"
                variant="tertiary"
                size="sm"
                onClick={action.onClick}
                className="gap-1.5"
              >
                {action.icon}
                <span>{action.label}</span>
              </Button>
            ))}

            {showDensity && (
              <Select
                value={density}
                onValueChange={(v) => {
                  if (
                    v === "compact" ||
                    v === "comfortable" ||
                    v === "spacious"
                  ) {
                    onDensityChange(v);
                  }
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Table density"
                  className="w-fit min-w-28"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">Compact</SelectItem>
                  <SelectItem value="comfortable">Comfortable</SelectItem>
                  <SelectItem value="spacious">Spacious</SelectItem>
                </SelectContent>
              </Select>
            )}

            {showGridlinesToggle && (
              <Button
                type="button"
                variant={showGridlines ? "secondary" : "tertiary"}
                size="sm"
                aria-pressed={showGridlines}
                onClick={() => onGridlinesChange(!showGridlines)}
                className="gap-1.5"
              >
                <TableIcon className="size-3.5" aria-hidden="true" />
                <span>Gridlines</span>
              </Button>
            )}

            {showZebraToggle && (
              <Button
                type="button"
                variant={showZebra ? "secondary" : "tertiary"}
                size="sm"
                aria-pressed={showZebra}
                onClick={() => onZebraChange(!showZebra)}
                className="gap-1.5"
              >
                <TableIcon className="size-3.5" aria-hidden="true" />
                <span>Zebra</span>
              </Button>
            )}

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
                        "gap-1.5",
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
                      Columns &amp; pinning
                    </span>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={onResetView}
                      className="gap-1 text-muted-foreground"
                    >
                      <RefreshCwIcon className="size-3" aria-hidden="true" />
                      <span>Reset view</span>
                    </Button>
                  </div>
                  <Input
                    size="sm"
                    placeholder="Find column..."
                    value={colSearch}
                    onChange={(e) => setColSearch(e.target.value)}
                  />
                  <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                    {filteredColumns.map((col, idx) => (
                      <div
                        key={col.id}
                        className="flex items-center justify-between gap-1.5 rounded-control px-1.5 py-1 hover:bg-surface-hover transition-colors"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs text-foreground">
                          <Checkbox
                            checked={col.visible}
                            disabled={!col.canHide}
                            onCheckedChange={(checked) =>
                              onToggleColumnVisibility(col.id, Boolean(checked))
                            }
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {features.columnPinning && col.canPin && (
                            <>
                              <Button
                                type="button"
                                size="icon"
                                variant={
                                  col.pin === "start" ? "secondary" : "tertiary"
                                }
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
                                variant={
                                  col.pin === "end" ? "secondary" : "tertiary"
                                }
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
                                  variant="tertiary"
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
                                variant="tertiary"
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
                                variant="tertiary"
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

            {showExport && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      shape="control"
                      variant="tertiary"
                      size="sm"
                      className="gap-1.5"
                    >
                      <DownloadIcon className="size-3.5" aria-hidden="true" />
                      <span>Export</span>
                    </Button>
                  }
                />
                <PopoverPopup
                  align="end"
                  className="w-48 p-1.5 flex flex-col gap-0.5"
                >
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    className="w-full justify-start gap-2"
                    onClick={onExportCsv}
                  >
                    <CsvIcon className="size-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    className="w-full justify-start gap-2"
                    onClick={onExportXlsx}
                  >
                    <SpreadsheetIcon className="size-3.5" aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    className="w-full justify-start gap-2"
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
                variant="tertiary"
                size="icon"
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
                variant={isFullscreen ? "secondary" : "tertiary"}
                size="sm"
                aria-pressed={isFullscreen}
                onClick={onToggleFullscreen}
                className="gap-1.5"
              >
                <ArrowExpandIcon className="size-3.5" aria-hidden="true" />
                <span>{isFullscreen ? "Exit fullscreen" : "Fullscreen"}</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {filterClauses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                variant="secondary"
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
            variant="tertiary"
            size="sm"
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
    .filter((c) => !c.isRowNumber && !c.isExpand && c.id !== "__select")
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
