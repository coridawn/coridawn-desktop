"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";
import { PlusIcon, TrashIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface InlineTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right";
  size?: number;
  minSize?: number;
  maxSize?: number;
  className?: string;
  renderCell: (row: T, index: number) => React.ReactNode;
}

export interface InlineTableProps<T> {
  rows: readonly T[];
  columns: readonly InlineTableColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  onAddRow?: () => void;
  addRowLabel?: string;
  onRemoveRow?: (index: number) => void;
  removeRowLabel?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  disabled?: boolean;
  className?: string;
}

type InlineGridRow<T> = {
  __key: string;
  __index: number;
  __raw: T;
};

/**
 * Editable inline line-items / alternate-unit-conversion table built on top of
 * the unified @coridawn/ui DataGrid engine. Scrolls safely within its container
 * at mobile widths (390px) and shows an actionable empty state when zero rows exist.
 */
export function InlineTable<T>({
  rows,
  columns,
  getRowKey,
  onAddRow,
  addRowLabel = "Add row",
  onRemoveRow,
  removeRowLabel = "Remove row",
  emptyTitle = "No rows added yet",
  emptyDescription = "Add a row to configure values.",
  emptyActionLabel,
  disabled = false,
  className,
}: InlineTableProps<T>): React.ReactElement {
  const getRowKeyRef = React.useRef(getRowKey);
  getRowKeyRef.current = getRowKey;

  const onRemoveRowRef = React.useRef(onRemoveRow);
  onRemoveRowRef.current = onRemoveRow;
  const hasRemoveRow = Boolean(onRemoveRow);

  const wrappedRows = React.useMemo<InlineGridRow<T>[]>(
    () =>
      rows.map((row, idx) => ({
        __key: getRowKeyRef.current(row, idx),
        __index: idx,
        __raw: row,
      })),
    [rows],
  );

  const stableGetRowId = React.useCallback(
    (row: InlineGridRow<T>) => row.__key,
    [],
  );

  // Cell renderers are read through a ref so `gridColumns` keeps a STABLE identity
  // while the user types. Rebuilding column defs on every keystroke remounted every
  // input in the grid, which dropped focus after a single character.
  const columnsRef = React.useRef(columns);
  columnsRef.current = columns;
  const columnSignature = columns
    .map(
      (c) =>
        `${c.key}|${c.align ?? ""}|${c.size ?? ""}|${c.minSize ?? ""}|${c.maxSize ?? ""}|${c.className ?? ""}|${typeof c.header === "string" ? c.header : ""}`,
    )
    .join(",");

  const gridColumns = React.useMemo<
    DataGridColumnDef<InlineGridRow<T>>[]
  >(() => {
    const mapped: DataGridColumnDef<InlineGridRow<T>>[] = columns.map(
      (col) => ({
        id: col.key,
        label: typeof col.header === "string" ? col.header : col.key,
        header: () => col.header,
        ...(col.size !== undefined ? { size: col.size } : {}),
        ...(col.minSize !== undefined ? { minSize: col.minSize } : {}),
        ...(col.maxSize !== undefined ? { maxSize: col.maxSize } : {}),
        cell: ({ row }) => {
          const live = columnsRef.current.find((c) => c.key === col.key) ?? col;
          return live.renderCell(row.original.__raw, row.original.__index);
        },
        enableSorting: false,
        resizable: true,
        meta: {
          rightAlign: col.align === "right",
          headerClassName: cn(
            "text-xs font-medium text-muted-foreground",
            col.align === "right" && "text-right",
            col.className,
          ),
          cellClassName: cn(
            "overflow-visible px-2.5 py-2.5 align-middle tabular-nums whitespace-normal",
            col.align === "right" && "text-right",
            col.className,
          ),
        },
      }),
    );

    if (hasRemoveRow) {
      mapped.push({
        id: "__inline_remove",
        label: "Actions",
        header: () => <span className="sr-only">Actions</span>,
        size: 48,
        minSize: 44,
        maxSize: 56,
        enableSorting: false,
        resizable: false,
        meta: {
          rightAlign: true,
          headerClassName: "w-10 text-right",
          cellClassName: "w-10 text-right align-middle",
        },
        cell: ({ row }) => (
          <Button
            type="button"
            variant="tertiary"
            tone="critical"
            size="icon"
            disabled={disabled}
            aria-label={`${removeRowLabel} ${row.original.__index + 1}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveRowRef.current?.(row.original.__index);
            }}
          >
            <TrashIcon aria-hidden="true" />
          </Button>
        ),
      });
    }

    return mapped;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columns & callbacks tracked via refs + columnSignature
  }, [columnSignature, disabled, hasRemoveRow, removeRowLabel]);

  if (rows.length === 0) {
    return (
      <div
        data-slot="inline-table-empty"
        className={cn(
          "flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-border bg-surface-subdued/60 p-4 sm:flex-row sm:items-center",
          className,
        )}
      >
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
          <p className="text-xs text-muted-foreground">{emptyDescription}</p>
        </div>
        {onAddRow ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={onAddRow}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>{emptyActionLabel ?? addRowLabel}</span>
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-slot="inline-table"
      className={cn("flex min-w-0 flex-col gap-3", className)}
    >
      <div className="min-w-0 overflow-x-auto rounded-xl border border-border-subdued bg-card">
        <DataGrid
          data={wrappedRows}
          columns={gridColumns}
          getRowId={stableGetRowId}
          embedded
          showToolbar={false}
          showPagination={false}
          density="comfortable"
          features={{
            sorting: false,
            multiSort: false,
            columnResizing: true,
            columnPinning: false,
            columnReordering: false,
            columnVisibility: false,
            stickyHeader: false,
            densityControl: false,
            globalSearch: false,
            columnFilters: false,
            inlineEdit: false,
            pagination: false,
            contextMenu: false,
            mobileCardView: false,
            virtualize: false,
          }}
        />
      </div>

      {onAddRow ? (
        <div className="flex items-center">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={onAddRow}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>{addRowLabel}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
