"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface InlineTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right";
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

/**
 * Editable inline line-items / alternate-unit-conversion table built on top of
 * installed @indisoftpro/ui Table primitives. Scrolls safely within its container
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
  if (rows.length === 0) {
    return (
      <div
        data-slot="inline-table-empty"
        className={cn(
          "flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-border bg-muted/20 p-4 sm:flex-row sm:items-center",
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
      <div className="min-w-0 overflow-x-auto rounded-lg border border-border bg-card">
        <Table className="shadow-none">
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className={cn(
                    "text-xs font-medium text-muted-foreground",
                    col.align === "right" && "text-right",
                    col.className,
                  )}
                >
                  {col.header}
                </TableHead>
              ))}
              {onRemoveRow ? (
                <TableHead className="w-10 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, idx) => (
              <TableRow key={getRowKey(row, idx)}>
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn(
                      "align-middle tabular-nums whitespace-normal",
                      col.align === "right" && "text-right",
                      col.className,
                    )}
                  >
                    {col.renderCell(row, idx)}
                  </TableCell>
                ))}
                {onRemoveRow ? (
                  <TableCell className="w-10 text-right align-middle">
                    <Button
                      type="button"
                      variant="tertiary"
                      tone="critical"
                      size="icon"
                      disabled={disabled}
                      aria-label={`${removeRowLabel} ${idx + 1}`}
                      onClick={() => onRemoveRow(idx)}
                    >
                      <TrashIcon className="size-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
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
