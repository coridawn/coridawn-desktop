"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import {
  SearchIcon,
  DownloadIcon,
  TableIcon,
  FileTextIcon,
  SpreadsheetIcon,
  ArrowUpDownIcon,
  ColumnsIcon,
  XIcon,
  ArrowUpIcon,
  ArrowDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Filters,
  type FilterFieldDef,
  type ActiveFilter,
} from "@indisoftpro/ui/components/ui/filters";
import {
  parseSearchQuery,
  tokenToActiveFilter,
  type SortSpec,
} from "@indisoftpro/ui/lib/table-query";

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

/**
 * DataToolbar per B1–B5:
 * Search with live modifier tokenizing & `/` shortcut, reference "Add filter +" popover (`f` shortcut),
 * Sort menu, Column chooser, Density switcher, and Export menu.
 */
export function DataToolbar({
  search,
  onSearchChange,
  recordCount,
  searchPlaceholder = "Search across fields or type field:value...",
  searchAriaLabel,
  filterFields,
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
  const filterTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const [searchFocused, setSearchFocused] = React.useState(false);
  const searchSegment = (search ?? "").split(/\s+/).at(-1) ?? "";
  const searchColonIndex = searchSegment.indexOf(":");
  const searchFieldId =
    searchColonIndex > 0
      ? searchSegment.slice(0, searchColonIndex).replace(/^-/, "").toLowerCase()
      : "";
  const searchField = filterFields?.find(
    (field) => field.id.toLowerCase() === searchFieldId,
  );
  const valueQuery =
    searchColonIndex > 0
      ? searchSegment.slice(searchColonIndex + 1).replace(/^"|"$/g, "")
      : "";
  const searchFieldOptions = (searchField?.options ?? []).filter((option) =>
    option.label.toLowerCase().includes(valueQuery.toLowerCase()),
  );
  const searchFieldSuggestions = (filterFields ?? []).filter((field) => {
    const query = searchSegment.replace(/^-/, "").toLowerCase();
    return (
      !query ||
      field.id.toLowerCase().includes(query) ||
      field.label.toLowerCase().includes(query)
    );
  });

  const parsedSearch = React.useMemo(
    () => parseSearchQuery(search ?? "", filterFields),
    [search, filterFields],
  );

  // Keyboard shortcuts: `/` focuses search, `f` opens filter popover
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
        !e.altKey
      ) {
        if (filterTriggerRef.current) {
          e.preventDefault();
          filterTriggerRef.current.click();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleRemoveToken = (rawToken: string) => {
    if (!onSearchChange || !search) return;
    const next = search.replace(rawToken, "").replace(/\s+/g, " ").trim();
    onSearchChange(next);
  };

  const applySearchSuggestion = (token: string) => {
    if (!onSearchChange) return;
    const currentSearch = search ?? "";
    const lastSpace = currentSearch.lastIndexOf(" ");
    const prefix = lastSpace === -1 ? "" : currentSearch.slice(0, lastSpace + 1);
    onSearchChange(`${prefix}${token}`);
    searchInputRef.current?.focus();
  };

  const applySort = (
    columnId: string,
    direction: SortSpec["direction"],
  ) => {
    const activeIndex = sorts.findIndex((sort) => sort.columnId === columnId);
    if (activeIndex === -1) {
      if (sorts.length < 3) {
        onSortsChange?.([...sorts, { columnId, direction }]);
      }
      return;
    }

    if (sorts[activeIndex]?.direction === direction) {
      onSortsChange?.(sorts.filter((sort) => sort.columnId !== columnId));
      return;
    }

    onSortsChange?.(
      sorts.map((sort) =>
        sort.columnId === columnId ? { ...sort, direction } : sort,
      ),
    );
  };

  const moveSort = (index: number, offset: -1 | 1) => {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= sorts.length) return;
    const next = [...sorts];
    [next[index], next[targetIndex]] = [next[targetIndex]!, next[index]!];
    onSortsChange?.(next);
  };

  const handleConvertTokensToFilters = () => {
    if (!onFiltersChange || !onSearchChange || parsedSearch.tokens.length === 0)
      return;
    const converted = parsedSearch.tokens.map(tokenToActiveFilter);
    const merged = [...activeFilters];
    for (const c of converted) {
      const idx = merged.findIndex((m) => m.fieldId === c.fieldId);
      if (idx !== -1) {
        merged[idx] = c;
      } else {
        merged.push(c);
      }
    }
    onFiltersChange(merged);
    onSearchChange(parsedSearch.freeText);
  };

  return (
    <div
      data-slot="data-toolbar"
      className={cn("flex flex-col gap-2 py-2", className)}
    >
      {/* 2-Row Shopify Polaris Header: Row 1 Search + Sort/View Controls; Row 2 Filter Pills + Clear all */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-60 flex-1 flex-wrap items-center gap-2">
          {typeof recordCount === "number" && (
            <span
              data-slot="data-toolbar-record-count"
              aria-live="polite"
              aria-atomic="true"
              className="shrink-0 text-xs text-muted-foreground"
            >
              <span className="font-medium tabular-nums text-foreground">
                {recordCount.toLocaleString()}
              </span>{" "}
              {recordCount === 1 ? "record" : "records"}
            </span>
          )}
          {onSearchChange && (
            <div className="relative min-w-56 max-w-md flex-1">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground z-10" />
              <Input
                ref={searchInputRef}
                size="sm"
                value={search ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder={searchPlaceholder}
                className="ps-8 text-label [&_input]:ps-0 [&_input]:w-full"
                type="search"
                aria-label={searchAriaLabel ?? "Search records"}
              />
              {search && search.length > 0 && (
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="Clear search"
                  onClick={() => onSearchChange("")}
                  className="absolute right-1 top-1/2 -translate-y-1/2"
                >
                  <XIcon className="size-3.5" />
                </Button>
              )}

              {/* Field suggestions support quick filters; unqualified input remains global search. */}
              {searchFocused &&
                (search?.trim().length ?? 0) < 80 && (
                  <div
                    className="absolute left-0 top-full z-30 mt-1 w-full rounded-popover border-0 bg-popover p-2 shadow-popover"
                  >
                    <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">
                      {searchField
                        ? `Filter ${searchField.label} by value`
                        : filterFields?.length
                          ? "Search all fields or filter by field"
                          : "Search all records"}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {searchField
                        ? searchFieldOptions.map((option) => {
                            const value = /\s/.test(option.value)
                              ? `"${option.value.replaceAll('"', '\\"')}"`
                              : option.value;
                            const token = `${searchField.id}:${value}`;
                            return (
                              <Button
                                key={option.value}
                                type="button"
                                size="sm"
                                variant="secondary"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applySearchSuggestion(token);
                                }}
                                className="font-normal"
                              >
                                {option.label}
                              </Button>
                            );
                          })
                        : searchFieldSuggestions.map((field) => (
                        <Button
                          key={field.id}
                          type="button"
                          size="sm"
                          variant="secondary"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySearchSuggestion(`${field.id}:`);
                          }}
                          className="font-normal"
                          title={`Filter by ${field.label}`}
                        >
                          <span>{field.label}</span>
                          <span className="text-muted-foreground">
                            {field.id}:
                          </span>
                        </Button>
                      ))}
                    </div>
                    {searchField && searchFieldOptions.length === 0 && (
                      <p className="px-2 pt-1 text-xs text-muted-foreground">
                        {searchField.type === "number" ||
                        searchField.type === "money"
                          ? "Use >, >=, <, <=, or min..max for numeric filters."
                          : searchField.type === "date"
                            ? "Try today, this-month, or a date range."
                            : "Keep typing a value to filter this field."}
                      </p>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Multi-column sort controls with explicit priority */}
          {sortableColumns && sortableColumns.length > 0 && onSortsChange && (
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Sort options"
                  >
                    <ArrowUpDownIcon className="size-3.5 text-muted-foreground" />
                    <span>Sort</span>
                    {sorts.length > 0 && (
                      <span
                        data-qty=""
                        className="ml-0.5 inline-flex items-center justify-center rounded-full bg-surface-selected px-1.5 text-badge font-semibold tabular-nums text-foreground"
                      >
                        {sorts.length}
                      </span>
                    )}
                  </Button>
                }
              />
              <PopoverPopup align="end" className="w-80 p-2">
                <div className="flex items-center justify-between border-b border-border-subdued px-1 pb-1.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-foreground">
                      Sort by
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Up to 3 columns; order sets priority
                    </span>
                  </div>
                  {sorts.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => onSortsChange([])}
                      className="h-auto px-1 py-0.5 text-xs font-medium text-primary"
                    >
                      Clear
                    </Button>
                  )}
                </div>
                <div className="mt-1.5 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                  {sortableColumns.map((column) => {
                    const activeIndex = sorts.findIndex(
                      (sort) => sort.columnId === column.id,
                    );
                    const activeSort = sorts[activeIndex];
                    return (
                      <div
                        key={column.id}
                        className="flex items-center gap-1.5 py-0.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          {activeSort && (
                            <span
                              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-selected text-xs font-semibold tabular-nums text-foreground"
                              aria-label={`Sort priority ${activeIndex + 1}`}
                            >
                              {activeIndex + 1}
                            </span>
                          )}
                          <span className="truncate text-sm text-foreground">
                            {column.label}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            activeSort?.direction === "asc"
                              ? "secondary"
                              : "tertiary"
                          }
                          aria-label={`Sort ${column.label} ascending`}
                          aria-pressed={activeSort?.direction === "asc"}
                          disabled={!activeSort && sorts.length >= 3}
                          onClick={() => applySort(column.id, "asc")}
                        >
                          <ArrowUpIcon className="size-3.5" />
                          <span>Asc</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            activeSort?.direction === "desc"
                              ? "secondary"
                              : "tertiary"
                          }
                          aria-label={`Sort ${column.label} descending`}
                          aria-pressed={activeSort?.direction === "desc"}
                          disabled={!activeSort && sorts.length >= 3}
                          onClick={() => applySort(column.id, "desc")}
                        >
                          <ArrowDownIcon className="size-3.5" />
                          <span>Desc</span>
                        </Button>
                        {activeSort && (
                          <div className="flex items-center gap-0.5">
                            <Button
                              type="button"
                              size="icon"
                              variant="tertiary"
                              aria-label={`Move ${column.label} sort priority up`}
                              disabled={activeIndex === 0}
                              onClick={() => moveSort(activeIndex, -1)}
                            >
                              <ArrowUpIcon className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="tertiary"
                              aria-label={`Move ${column.label} sort priority down`}
                              disabled={activeIndex === sorts.length - 1}
                              onClick={() => moveSort(activeIndex, 1)}
                            >
                              <ArrowDownIcon className="size-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </PopoverPopup>
            </Popover>
          )}

          {/* Column chooser control (B5) */}
          {columnOptions && columnOptions.length > 0 && onToggleColumn && (
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Customize columns"
                  >
                    <ColumnsIcon className="size-3.5" />
                    <span>Columns</span>
                  </Button>
                }
              />
              <PopoverPopup align="end" className="w-60 p-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-border">
                  <span className="text-xs font-semibold text-foreground">
                    Visible columns
                  </span>
                  {onResetColumns && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={onResetColumns}
                    >
                      Reset
                    </Button>
                  )}
                </div>
                <div className="mt-1.5 max-h-60 overflow-y-auto flex flex-col gap-1">
                  {columnOptions.map((col, idx) => (
                    <div
                      key={col.id}
                      className="flex min-h-7 items-center justify-between gap-2 rounded-control px-1.5 hover:bg-surface-hover"
                    >
                      <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs text-foreground">
                        <Checkbox
                          checked={col.visible}
                          disabled={col.pinned}
                          onCheckedChange={(val) =>
                            onToggleColumn(col.id, Boolean(val))
                          }
                        />
                        <span className="truncate">{col.label}</span>
                      </label>
                      {onMoveColumn && (
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            disabled={idx === 0}
                            aria-label={`Move ${col.label} left`}
                            onClick={() => onMoveColumn(col.id, "up")}
                          >
                            <ArrowUpIcon className="size-3" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            disabled={idx === columnOptions.length - 1}
                            aria-label={`Move ${col.label} right`}
                            onClick={() => onMoveColumn(col.id, "down")}
                          >
                            <ArrowDownIcon className="size-3" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </PopoverPopup>
            </Popover>
          )}

          {onDensityChange && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label={`Toggle density, currently ${density}`}
              onClick={() =>
                onDensityChange(
                  density === "comfortable" ? "compact" : "comfortable",
                )
              }
              title={`Toggle density (currently ${density})`}
            >
              <TableIcon className="size-3.5 text-muted-foreground" />
              <span className="hidden sm:inline capitalize">{density}</span>
            </Button>
          )}

          {(onExportCsv || onExportExcel) && (
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Export options"
                  >
                    <DownloadIcon className="size-3.5" />
                    <span>Export</span>
                  </Button>
                }
              />
              <MenuPopup align="end">
                {onExportCsv && (
                  <MenuItem onClick={onExportCsv}>
                    <FileTextIcon className="size-4 mr-2" />
                    Export as CSV
                  </MenuItem>
                )}
                {onExportExcel && (
                  <MenuItem onClick={onExportExcel}>
                    <SpreadsheetIcon className="size-4 mr-2" />
                    Export as Excel
                  </MenuItem>
                )}
              </MenuPopup>
            </Menu>
          )}

          {children}
        </div>
      </div>

      {/* Row 2: Filter Pills strip + Clear all */}
      {filterFields && filterFields.length > 0 && onFiltersChange && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Filters
            fields={filterFields}
            value={activeFilters}
            onChange={onFiltersChange}
            triggerRef={filterTriggerRef}
          />
        </div>
      )}

      {/* Live tokenized search modifiers pill bar (B3) */}
      {parsedSearch.tokens.length > 0 && (
        <div
          data-slot="search-tokens"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="text-xs text-muted-foreground">Search tokens:</span>
          {parsedSearch.tokens.map((tok, idx) => (
            <span
              key={`${tok.raw}-${idx}`}
              className="inline-flex h-control-compact items-center gap-1 rounded-control border-0 bg-surface px-2.5 text-label text-foreground shadow-button"
            >
              <span className="font-medium text-muted-foreground">
                {tok.negated ? `-${tok.key}` : tok.key}:
              </span>
              <span className="font-semibold">
                {tok.valueTo ? `${tok.value}..${tok.valueTo}` : tok.value}
              </span>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Remove token ${tok.raw}`}
                onClick={() => handleRemoveToken(tok.raw)}
              >
                <XIcon className="size-3" />
              </Button>
            </span>
          ))}
          {onFiltersChange && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={handleConvertTokensToFilters}
              className="rounded-control px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Pin as filter pills
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
