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

const MODIFIER_SUGGESTIONS = [
  { token: "party:", hint: "Filter by party name" },
  { token: "status:draft", hint: "Draft records only" },
  { token: "-status:posted", hint: "Exclude posted records" },
  { token: "amount:>10000", hint: "Amount greater than ₹10,000" },
  { token: "date:this-month", hint: "Entries in current month" },
  { token: "date:this-fy", hint: "Entries in current financial year" },
  { token: "due:overdue", hint: "Overdue items only" },
];

/**
 * DataToolbar per B1–B5:
 * Search with live modifier tokenizing & `/` shortcut, reference "Add filter +" popover (`f` shortcut),
 * Sort menu, Column chooser, Density switcher, and Export menu.
 */
export function DataToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search or type party:, amount:>10000, date:this-month...",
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

  const parsedSearch = React.useMemo(
    () => parseSearchQuery(search ?? ""),
    [search],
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
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[240px]">
          {onSearchChange && (
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground z-10" />
              <Input
                ref={searchInputRef}
                value={search ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder={searchPlaceholder}
                className="ps-8 pe-8 text-xs [&_input]:ps-8 [&_input]:pe-8"
                type="search"
                aria-label={searchAriaLabel ?? "Search records"}
              />
              {search && search.length > 0 && (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Clear search"
                  onClick={() => onSearchChange("")}
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full"
                >
                  <XIcon className="size-3.5" />
                </Button>
              )}

              {/* Search modifier autocomplete dropdown when focused and empty or ending in ':' */}
              {searchFocused &&
                (!search ||
                  search.endsWith(":") ||
                  search.trim().length < 12) && (
                  <div
                    role="listbox"
                    aria-label="Search modifier suggestions"
                    className="absolute left-0 top-full z-30 mt-1 w-full rounded-xl border border-border bg-popover p-2 shadow-md"
                  >
                    <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">
                      Search modifiers (press / to focus)
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {MODIFIER_SUGGESTIONS.map((s) => (
                        <Button
                          key={s.token}
                          type="button"
                          size="xs"
                          variant="outline"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const prefix = search?.trim()
                              ? `${search.trim()} `
                              : "";
                            onSearchChange(`${prefix}${s.token}`);
                          }}
                          className="rounded-full px-2.5 text-xs font-normal"
                          title={s.hint}
                        >
                          {s.token}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}

          {filterFields && onFiltersChange && (
            <Filters
              fields={filterFields}
              value={activeFilters}
              onChange={onFiltersChange}
              triggerRef={filterTriggerRef}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Sort control menu (B4) */}
          {sortableColumns &&
            sortableColumns.length > 0 &&
            onSortsChange && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      aria-label="Sort options"
                      className="rounded-full px-3"
                    >
                      <ArrowUpDownIcon className="size-3.5" />
                      <span>Sort</span>
                      {sorts.length > 0 && (
                        <span
                          data-qty=""
                          className="ml-0.5 inline-flex items-center justify-center rounded-full bg-tint px-1.5 text-xs font-semibold tabular-nums text-foreground"
                        >
                          {sorts.length}
                        </span>
                      )}
                    </Button>
                  }
                />
                <PopoverPopup align="end" className="w-60 p-2.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-border">
                    <span className="text-xs font-semibold text-foreground">
                      Sort by (Shift+Click headers for multi-sort)
                    </span>
                    {sorts.length > 0 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => onSortsChange([])}
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1">
                    {sortableColumns.map((col) => {
                      const activeSort = sorts.find(
                        (s) => s.columnId === col.id,
                      );
                      return (
                        <div
                          key={col.id}
                          className="flex items-center justify-between gap-1"
                        >
                          <span className="text-xs text-foreground truncate">
                            {col.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="xs"
                              variant={
                                activeSort?.direction === "asc"
                                  ? "default"
                                  : "ghost"
                              }
                              aria-label={`Sort ${col.label} ascending`}
                              onClick={() =>
                                onSortsChange(
                                  activeSort?.direction === "asc"
                                    ? sorts.filter((s) => s.columnId !== col.id)
                                    : [
                                        ...sorts.filter(
                                          (s) => s.columnId !== col.id,
                                        ),
                                        { columnId: col.id, direction: "asc" },
                                      ],
                                )
                              }
                            >
                              <ArrowUpIcon className="size-3" />
                              <span>Asc</span>
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant={
                                activeSort?.direction === "desc"
                                  ? "default"
                                  : "ghost"
                              }
                              aria-label={`Sort ${col.label} descending`}
                              onClick={() =>
                                onSortsChange(
                                  activeSort?.direction === "desc"
                                    ? sorts.filter((s) => s.columnId !== col.id)
                                    : [
                                        ...sorts.filter(
                                          (s) => s.columnId !== col.id,
                                        ),
                                        { columnId: col.id, direction: "desc" },
                                      ],
                                )
                              }
                            >
                              <ArrowDownIcon className="size-3" />
                              <span>Desc</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </PopoverPopup>
              </Popover>
            )}

          {/* Column chooser control (B5) */}
          {columnOptions &&
            columnOptions.length > 0 &&
            onToggleColumn && (
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      aria-label="Customize columns"
                      className="rounded-full px-3"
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
                        size="xs"
                        variant="ghost"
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
                        className="flex h-7 items-center justify-between gap-2 rounded-md px-1.5 hover:bg-accent"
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
                              size="icon-xs"
                              variant="ghost"
                              disabled={idx === 0}
                              aria-label={`Move ${col.label} left`}
                              onClick={() => onMoveColumn(col.id, "up")}
                            >
                              <ArrowUpIcon className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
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
              size="xs"
              variant="outline"
              aria-label={`Toggle density, currently ${density}`}
              onClick={() =>
                onDensityChange(
                  density === "comfortable" ? "compact" : "comfortable",
                )
              }
              title={`Toggle density (currently ${density})`}
              className="rounded-full px-3"
            >
              <TableIcon className="size-3.5 text-muted-foreground" />
              <span className="hidden sm:inline capitalize text-xs">
                {density}
              </span>
            </Button>
          )}

          {(onExportCsv || onExportExcel) && (
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    aria-label="Export options"
                    className="rounded-full px-3"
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
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-tint px-2.5 text-xs text-foreground"
            >
              <span className="font-medium text-muted-foreground">
                {tok.negated ? `-${tok.key}` : tok.key}:
              </span>
              <span className="font-semibold">
                {tok.valueTo ? `${tok.value}..${tok.valueTo}` : tok.value}
              </span>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove token ${tok.raw}`}
                onClick={() => handleRemoveToken(tok.raw)}
                className="rounded-full"
              >
                <XIcon className="size-3" />
              </Button>
            </span>
          ))}
          {onFiltersChange && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={handleConvertTokensToFilters}
              className="rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Pin as filter pills
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
