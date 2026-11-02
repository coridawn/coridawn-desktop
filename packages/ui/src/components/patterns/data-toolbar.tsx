"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
} from "@indisoftpro/ui/components/ui/icons";
import {
  Filters,
  type FilterFieldDef,
  type ActiveFilter,
} from "@indisoftpro/ui/components/ui/filters";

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
 * DataToolbar per U13:
 * Search with icon, ReUI filters synced to URL or state, density switcher, columns, and export options.
 */
export function DataToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search by party, number or item...",
  searchAriaLabel,
  filterFields,
  activeFilters = [],
  onFiltersChange,
  density = "comfortable",
  onDensityChange,
  onExportCsv,
  onExportExcel,
  children,
  className,
}: DataToolbarProps): React.ReactElement {
  return (
    <div
      data-slot="data-toolbar"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 py-2",
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[240px] max-w-lg">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[180px]">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={searchAriaLabel ?? searchPlaceholder}
              value={search ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-8 sm:h-8"
              type="search"
            />
          </div>
        )}

        {filterFields && onFiltersChange && (
          <Filters
            fields={filterFields}
            value={activeFilters}
            onChange={onFiltersChange}
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        {onDensityChange && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Toggle density, currently ${density}`}
            onClick={() =>
              onDensityChange(
                density === "comfortable" ? "compact" : "comfortable",
              )
            }
            title={`Toggle density (currently ${density})`}
          >
            <TableIcon className="size-4 text-muted-foreground" />
            <span className="hidden sm:inline capitalize text-xs">
              {density}
            </span>
          </Button>
        )}

        {(onExportCsv || onExportExcel) && (
          <Menu>
            <MenuTrigger
              render={
                <Button size="sm" variant="chunky" aria-label="Export options">
                  <DownloadIcon className="size-4" />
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
                  Export as Excel (.xlsx)
                </MenuItem>
              )}
            </MenuPopup>
          </Menu>
        )}

        {children}
      </div>
    </div>
  );
}
