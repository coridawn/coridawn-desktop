"use client";

/**
 * Virtualization hook for DataGrid using TanStack Virtual.
 * Supports both row and column virtualization.
 */

import { useVirtualizer, type ReactVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useCallback } from "react";

export interface VirtualizationOptions {
  /** Total number of rows */
  rowCount: number;
  /** Total number of columns */
  columnCount: number;
  /** Estimated row height */
  rowHeight: number;
  /** Estimated column width */
  columnWidth: number;
  /** Container element ref */
  parentRef: React.RefObject<HTMLElement | null>;
  /** Whether to enable row virtualization */
  virtualizeRows: boolean;
  /** Whether to enable column virtualization */
  virtualizeColumns: boolean;
  /** Overscan count for rows */
  rowOverscan?: number;
  /** Overscan count for columns */
  columnOverscan?: number;
  /** Horizontal scroll container ref (for column virtualization) */
  horizontalParentRef?: React.RefObject<HTMLElement | null>;
}

export interface VirtualizationResult {
  /** Row virtualizer instance */
  rowVirtualizer: ReactVirtualizer<HTMLElement, Element> | null;
  /** Column virtualizer instance */
  columnVirtualizer: ReactVirtualizer<HTMLElement, Element> | null;
  /** Virtual row items */
  virtualRows: ReturnType<
    ReactVirtualizer<HTMLElement, Element>["getVirtualItems"]
  >;
  /** Virtual column items */
  virtualColumns: ReturnType<
    ReactVirtualizer<HTMLElement, Element>["getVirtualItems"]
  >;
  /** Total height of all rows */
  totalRowHeight: number;
  /** Total width of all columns */
  totalColumnWidth: number;
  /** Scroll to row index */
  scrollToRow: (
    index: number,
    align?: "start" | "center" | "end" | "auto",
  ) => void;
  /** Scroll to column index */
  scrollToColumn: (
    index: number,
    align?: "start" | "center" | "end" | "auto",
  ) => void;
  /** Measure row height */
  measureRow: (index: number) => void;
  /** Measure column width */
  measureColumn: (index: number) => void;
}

export function useVirtualization({
  rowCount,
  columnCount,
  rowHeight,
  columnWidth,
  parentRef,
  virtualizeRows,
  virtualizeColumns,
  rowOverscan = 5,
  columnOverscan = 3,
  horizontalParentRef,
}: VirtualizationOptions): VirtualizationResult {
  // Row virtualizer
  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: rowOverscan,
    enabled: virtualizeRows && rowCount > 50, // Only virtualize for larger datasets
    measureElement: (element: Element | null) =>
      (element as HTMLElement)?.offsetHeight ?? rowHeight,
  });

  // Column virtualizer
  const columnVirtualizer = useVirtualizer({
    count: columnCount,
    getScrollElement: () => horizontalParentRef?.current ?? parentRef.current,
    estimateSize: () => columnWidth,
    overscan: columnOverscan,
    horizontal: true,
    enabled: virtualizeColumns && columnCount > 20,
    measureElement: (element: Element | null) =>
      (element as HTMLElement)?.offsetWidth ?? columnWidth,
  });

  // Get virtual items
  const virtualRows = rowVirtualizer.getVirtualItems();
  const virtualColumns = columnVirtualizer.getVirtualItems();

  // Total dimensions
  const totalRowHeight = rowVirtualizer.getTotalSize();
  const totalColumnWidth = columnVirtualizer.getTotalSize();

  // Scroll to row
  const scrollToRow = useCallback(
    (index: number, align: "start" | "center" | "end" | "auto" = "auto") => {
      rowVirtualizer.scrollToIndex(index, { align });
    },
    [rowVirtualizer],
  );

  // Scroll to column
  const scrollToColumn = useCallback(
    (index: number, align: "start" | "center" | "end" | "auto" = "auto") => {
      columnVirtualizer.scrollToIndex(index, { align });
    },
    [columnVirtualizer],
  );

  // Measure functions
  const measureRow = useCallback(
    (index: number) => {
      const virtualItems = rowVirtualizer.getVirtualItems();
      const virtualItem = virtualItems.find((item) => item.index === index);
      if (virtualItem) {
        const element = rowVirtualizer.elementsCache.get(virtualItem.key);
        if (element) {
          rowVirtualizer.measureElement(element);
        }
      }
    },
    [rowVirtualizer],
  );

  const measureColumn = useCallback(
    (index: number) => {
      const virtualItems = columnVirtualizer.getVirtualItems();
      const virtualItem = virtualItems.find((item) => item.index === index);
      if (virtualItem) {
        const element = columnVirtualizer.elementsCache.get(virtualItem.key);
        if (element) {
          columnVirtualizer.measureElement(element);
        }
      }
    },
    [columnVirtualizer],
  );

  return {
    rowVirtualizer: virtualizeRows ? rowVirtualizer : null,
    columnVirtualizer: virtualizeColumns ? columnVirtualizer : null,
    virtualRows,
    virtualColumns,
    totalRowHeight,
    totalColumnWidth,
    scrollToRow,
    scrollToColumn,
    measureRow,
    measureColumn,
  };
}

// ============================================================================
// Fixed column virtualization for sticky columns
// ============================================================================

export interface FixedColumnVirtualizationOptions {
  /** Left pinned column count */
  leftPinnedCount: number;
  /** Right pinned column count */
  rightPinnedCount: number;
  /** Total column count */
  totalColumnCount: number;
  /** Column widths map */
  columnWidths: Record<string, number>;
  /** Column order */
  columnOrder: string[];
  /** Container width */
  containerWidth: number;
  /** Scroll left position */
  scrollLeft: number;
}

export interface FixedColumnVirtualizationResult {
  /** Left pinned columns */
  leftPinnedColumns: string[];
  /** Right pinned columns */
  rightPinnedColumns: string[];
  /** Center (scrollable) columns */
  centerColumns: string[];
  /** Center columns start offset */
  centerStartOffset: number;
  /** Left pinned width */
  leftPinnedWidth: number;
  /** Right pinned width */
  rightPinnedWidth: number;
}

/**
 * Calculate which columns are pinned and which are in the scrollable center area
 */
export function useFixedColumnVirtualization({
  leftPinnedCount,
  rightPinnedCount,
  columnWidths,
  columnOrder,
  scrollLeft,
}: FixedColumnVirtualizationOptions): FixedColumnVirtualizationResult {
  const leftPinnedColumns = useMemo(
    () => columnOrder.slice(0, leftPinnedCount),
    [columnOrder, leftPinnedCount],
  );

  const rightPinnedColumns = useMemo(
    () => columnOrder.slice(-rightPinnedCount),
    [columnOrder, rightPinnedCount],
  );

  const centerColumns = useMemo(
    () =>
      columnOrder.slice(leftPinnedCount, columnOrder.length - rightPinnedCount),
    [columnOrder, leftPinnedCount, rightPinnedCount],
  );

  const leftPinnedWidth = useMemo(
    () =>
      leftPinnedColumns.reduce((sum, id) => sum + (columnWidths[id] ?? 120), 0),
    [leftPinnedColumns, columnWidths],
  );

  const rightPinnedWidth = useMemo(
    () =>
      rightPinnedColumns.reduce(
        (sum, id) => sum + (columnWidths[id] ?? 120),
        0,
      ),
    [rightPinnedColumns, columnWidths],
  );

  // Calculate which center columns are visible based on scroll position
  const centerStartOffset = useMemo(() => {
    let offset = 0;
    for (const id of centerColumns) {
      const width = columnWidths[id] ?? 120;
      if (offset + width > scrollLeft) break;
      offset += width;
    }
    return offset;
  }, [centerColumns, columnWidths, scrollLeft]);

  return {
    leftPinnedColumns,
    rightPinnedColumns,
    centerColumns,
    centerStartOffset,
    leftPinnedWidth,
    rightPinnedWidth,
  };
}
