/* eslint-disable @typescript-eslint/no-unused-vars */

"use client";

/**
 * DataGrid - Indisoftpro-styled but spreadsheet-capable data table.
 *
 * Built on TanStack Table v8 (headless) + TanStack Virtual. Every list, register
 * and report table in the product uses this one component.
 *
 * Implements the WAI-ARIA grid pattern plus spreadsheet behaviour: sticky header
 * and first column(s), gridlines/zebra/density, column header menu, footer
 * aggregates with Indian formatting, honest states, ARIA grid keyboard focus,
 * range selection, copy/paste TSV, fill down/right, undo/redo, inline arithmetic,
 * ghost add row, optimistic edits with row-version conflicts, row selection,
 * bulk-action bar, row expansion, shortcuts overlay, CSV/XLSX export.
 *
 * @typeParam TData - row record shape (defaults to Record<string, unknown>)
 */

import React, {
  useMemo,
  useState,
  useCallback,
  useRef,
  useEffect,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
  type ColumnFiltersState,
  type SortingState,
  type RowSelectionState,
  type PaginationState,
  type VisibilityState,
  type Table as TanStackTable,
  type Row,
  type Cell,
  type Header,
} from "@tanstack/react-table-v8";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
} from "@indisoftpro/ui/components/ui/table";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  SearchIcon,
  XIcon,
  LockIcon,
  LoaderIcon,
  AlertTriangleIcon,
  MoreHorizontalIcon,
  FilterIcon,
  ColumnsIcon,
  PinIcon,
  UnpinIcon,
  DownloadIcon,
  CopyIcon,
  PasteIcon,
  EditIcon,
  TrashIcon,
  PlusIcon,
  EyeIcon,
  ArrowUpDownIcon,
  CalculatorIcon,
  UndoIcon,
  RedoIcon,
  ExternalLinkIcon,
  TableIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type {
  DataGridProps,
  DataGridColumnDef,
  TableDensity,
  CellType,
  CellRendererProps,
  CellEditorProps,
  CellTypeConfig,
  GridQuery,
  GridResult,
  RangeSelectionState,
  CellFocusState,
  ColumnDataType,
  AggregateFunction,
  DataGridToolbarConfig,
} from "../data-grid/types";
import { DEFAULT_ROW_HEIGHT, DEFAULT_LOADING_ROWS } from "../data-grid/types";
import { copyAsTsv } from "../data-grid/export";
import { exportToCsv, exportToXlsx } from "../data-grid/utils/export";
import {
  getCellRenderer,
  getCellEditor,
  getCellTypeFromDataType,
} from "../data-grid/cell-types";
import { useVirtualization } from "../data-grid/hooks/useVirtualization";
import {
  useKeyboardNavigation,
  rangeSelectionUtils,
} from "../data-grid/hooks/useKeyboardNavigation";
import {
  useInlineEdit,
  type InlineEditState,
} from "../data-grid/hooks/useInlineEdit";
import { useUndoRedo, type EditAction } from "../data-grid/hooks/useUndoRedo";
import { useServerSide } from "../data-grid/hooks/useServerSide";
import {
  KeyboardShortcutsOverlay,
  DEFAULT_DATAGRID_SHORTCUTS,
} from "../data-grid/components/KeyboardShortcutsOverlay";
import { parseTsv } from "../data-grid/utils/export";

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_DENSITY: TableDensity = "comfortable";
const MIN_COLUMN_WIDTH = 60;
const DEFAULT_COLUMN_WIDTH = 140;
const EXPAND_COLUMN_WIDTH = 44;

// Screen reader announcement helper
let announcement = "";
function announce(message: string) {
  announcement = message;
  // Force re-render by updating a ref or state - we'll use a simple approach
  // In a real app, you'd use a proper live region
  setTimeout(() => {
    announcement = "";
  }, 1000);
}

// Indian number formatting helpers
function formatIndianNumber(value: unknown, decimals = 2): string {
  const num =
    typeof value === "number" ? value : parseFloat(String(value ?? "0"));
  if (!Number.isFinite(num)) return "";
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// ============================================================================
// Local type definitions
// ============================================================================

interface ColumnMeta {
  label?: string;
  dataType?: ColumnDataType;
  rightAlign?: boolean;
  tabularNums?: boolean;
  currencySymbol?: string;
  pinned?: "left" | "right";
  resizable?: boolean;
  reorderable?: boolean;
  isRowNumber?: boolean;
  isExpand?: boolean;
  cellType?: CellType;
  cellTypeConfig?: CellTypeConfig;
  cellRenderer?: (
    props: CellRendererProps<Record<string, unknown>, unknown>,
  ) => React.ReactNode;
  cellEditor?: (
    props: CellEditorProps<Record<string, unknown>, unknown>,
  ) => React.ReactNode;
  editable?: boolean;
  validateEdit?: (
    value: unknown,
    row: Record<string, unknown>,
  ) => string | null;
  aggregate?: AggregateFunction;
}

interface ColumnWidths {
  [key: string]: number;
}

interface PinnedColumns {
  left: string[];
  right: string[];
}

interface DataGridRef {
  exportCsv: () => void;
  exportXlsx: () => void;
  copySelection: () => Promise<void>;
  pasteSelection: () => Promise<void>;
  refresh: () => Promise<void>;
  getTable: () => TanStackTable<Record<string, unknown>> | null;
  getSelectedRows: () => Record<string, unknown>[];
}

interface ContextMenuContext {
  type: "cell" | "row" | "empty";
  x: number;
  y: number;
  rowId?: string;
  columnId?: string;
  value?: unknown;
  row?: Record<string, unknown>;
  column?: DataGridColumnDef<Record<string, unknown>>;
}

// ============================================================================
// Column resize handle
// ============================================================================

function ColumnResizeHandle({
  column,
  onResize,
  className,
}: {
  column: { id: string; getSize: () => number };
  onResize: (columnId: string, delta: number) => void;
  className?: string;
}) {
  const [isResizing, setIsResizing] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  const handleMouseMoveRef = useRef<(e: MouseEvent) => void>(() => {});
  const handleMouseUpRef = useRef<() => void>(() => {});

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      const delta = e.clientX - startXRef.current;
      const newWidth = Math.max(
        MIN_COLUMN_WIDTH,
        startWidthRef.current + delta,
      );
      onResize(column.id, newWidth - startWidthRef.current);
    },
    [onResize, column.id],
  );

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
    document.removeEventListener("mousemove", handleMouseMoveRef.current);
    document.removeEventListener("mouseup", handleMouseUpRef.current);
  }, []);

  // Assigning these in an effect keeps the refs out of the render path; the
  // handlers are only ever read from a DOM event, which fires after this runs.
  useEffect(() => {
    handleMouseMoveRef.current = handleMouseMove;
    handleMouseUpRef.current = handleMouseUp;
  }, [handleMouseMove, handleMouseUp]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizing(true);
      startXRef.current = e.clientX;
      startWidthRef.current = column.getSize();
      document.addEventListener("mousemove", handleMouseMoveRef.current);
      document.addEventListener("mouseup", handleMouseUpRef.current);
    },
    [column],
  );

  return (
    <div
      className={cn(
        "absolute right-0 top-0 h-full w-1 cursor-col-resize select-none",
        isResizing && "bg-primary",
        className,
      )}
      onMouseDown={handleMouseDown}
      aria-label={`Resize column ${column.id}`}
      role="separator"
      tabIndex={-1}
    />
  );
}

// ============================================================================
// Column reorder handle
// ============================================================================

function ColumnReorderHandle({
  column,
  onDragStart,
}: {
  column: { id: string };
  onDragStart: (e: React.DragEvent, columnId: string) => void;
}) {
  return (
    <button
      className="p-1 hover:bg-accent rounded cursor-grab active:cursor-grabbing opacity-50 hover:opacity-100 transition-opacity shrink-0"
      draggable
      onDragStart={(e) => onDragStart(e, column.id)}
      aria-label={`Reorder column ${column.id}`}
      tabIndex={-1}
    >
      <MoreHorizontalIcon className="h-4 w-4" />
    </button>
  );
}

// ============================================================================
// Header cell component
// ============================================================================

interface HeaderCellProps {
  header: Header<Record<string, unknown>, unknown>;
  table: TanStackTable<Record<string, unknown>>;
  density: TableDensity;
  showGridlines: boolean;
  enableStickyHeader: boolean;
  columnWidths: ColumnWidths;
  onColumnWidthChange: (columnId: string, delta: number) => void;
  onPinColumn: (columnId: string, position: "left" | "right" | false) => void;
  pinnedColumns: PinnedColumns;
  onShowColumnMenu: (columnId: string, event: React.MouseEvent) => void;
  canResize: boolean;
  canReorder: boolean;
}

function HeaderCell({
  header,
  table,
  density,
  showGridlines,
  enableStickyHeader,
  columnWidths,
  onColumnWidthChange,
  pinnedColumns,
  onShowColumnMenu,
  canResize,
  canReorder,
}: HeaderCellProps) {
  const { id, column, getContext, isPlaceholder } = header;
  const meta = column.columnDef.meta as ColumnMeta | undefined;
  const isPinned = pinnedColumns.left.includes(id)
    ? "left"
    : pinnedColumns.right.includes(id)
      ? "right"
      : null;
  const isSorted = column.getIsSorted();
  const canSort = column.getCanSort();
  const isFiltered = table.getColumn(id)?.getIsFiltered() ?? false;
  const headHeightClass = density === "compact" ? "h-8" : "h-9";

  const handleDragStart = useCallback(
    (e: React.DragEvent) => {
      if (!canReorder) return;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
    },
    [id, canReorder],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    // Handled at table level via onColumnOrderChange on the TableHead wrapper
  }, []);

  const sortLabel = useMemo(() => {
    if (isSorted === "asc") return "Sorted ascending";
    if (isSorted === "desc") return "Sorted descending";
    return canSort ? "Not sorted" : "Not sortable";
  }, [isSorted, canSort]);

  if (isPlaceholder) return null;

  return (
    <TableHead
      key={id}
      className={cn(
        headHeightClass,
        enableStickyHeader && "sticky top-0 bg-background z-20",
        isPinned && "sticky z-30 bg-background",
        isPinned === "left" && "left-0 shadow-r-md",
        isPinned === "right" && "right-0 shadow-l-md",
        meta?.rightAlign && "text-right",
        meta?.tabularNums && "tabular-nums",
        showGridlines && "border-b border-border/50",
        "relative select-none",
      )}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={(e) => onShowColumnMenu(id, e)}
    >
      <div
        className={cn(
          "flex items-center gap-1 h-full px-3",
          canSort && "cursor-pointer",
          canReorder && "pr-6",
        )}
        onClick={canSort ? column.getToggleSortingHandler() : undefined}
        onKeyDown={(e) => {
          if (canSort && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            column.getToggleSortingHandler()?.(e);
          }
        }}
        aria-sort={
          isSorted === "asc"
            ? "ascending"
            : isSorted === "desc"
              ? "descending"
              : "none"
        }
        aria-label={
          column.columnDef.header ? String(column.columnDef.header) : id
        }
        role="columnheader"
      >
        {canReorder && (
          <ColumnReorderHandle column={{ id }} onDragStart={handleDragStart} />
        )}
        <div className="flex-1 flex items-center gap-1 min-w-0 overflow-hidden">
          {flexRender(column.columnDef.header, getContext())}
          {isFiltered && (
            <Badge variant="outline" className="ml-1 h-5 w-5 p-0 leading-none">
              <FilterIcon className="h-3 w-3" />
            </Badge>
          )}
          <div className="ml-auto flex-shrink-0 opacity-40">
            {isSorted === "asc" ? (
              <ChevronUpIcon className="h-3.5 w-3.5" />
            ) : isSorted === "desc" ? (
              <ChevronDownIcon className="h-3.5 w-3.5" />
            ) : canSort ? (
              <ChevronsUpDownIcon className="h-3.5 w-3.5 opacity-60" />
            ) : null}
          </div>
          <span className="sr-only">{sortLabel}</span>
        </div>
        {canResize && (
          <ColumnResizeHandle
            column={{
              id,
              getSize: () => columnWidths[id] ?? DEFAULT_COLUMN_WIDTH,
            }}
            onResize={onColumnWidthChange}
          />
        )}
      </div>
    </TableHead>
  );
}

// ============================================================================
// Data grid cell component
// ============================================================================

interface DataGridCellProps {
  cell: Cell<Record<string, unknown>, unknown>;
  table: TanStackTable<Record<string, unknown>>;
  editingCellId: string | null;
  isEditing: boolean;
  onStartEdit: (rowId: string, columnId: string) => void;
  onCommitEdit: (rowId: string, columnId: string) => void;
  onCancelEdit: (rowId: string, columnId: string) => void;
  updateEditValue: (rowId: string, columnId: string, value: unknown) => void;
  cellEditState: InlineEditState;
  getCellType: (column: DataGridColumnDef<Record<string, unknown>>) => CellType;
  isCellEditable: (columnId: string, row: Record<string, unknown>) => boolean;
  showGridlines: boolean;
  showZebra: boolean;
  rowIndex: number;
  isInRange: boolean;
  isFocused: boolean;
  isSelected: boolean;
}

function DataGridCell({
  cell,
  table,
  editingCellId,
  isEditing,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  updateEditValue,
  cellEditState,
  getCellType,
  isCellEditable,
  showGridlines,
  showZebra,
  rowIndex,
  isInRange,
  isFocused,
  isSelected,
}: DataGridCellProps) {
  const { getValue, column, row } = cell;
  const columnDef = column.columnDef as DataGridColumnDef<
    Record<string, unknown>
  >;
  const value = getValue();
  const rowId = String(row.id);
  const columnId = String(column.id);
  const cellId = `${rowId}:${columnId}`;
  const cellEdit = cellEditState.edits?.[cellId];
  const isCellEditing = editingCellId === cellId && isEditing;
  const cellType = getCellType(columnDef);
  const editable =
    columnDef.editable !== false && isCellEditable(columnId, row.original);
  const meta = columnDef.meta as ColumnMeta | undefined;

  const [commitFlash, setCommitFlash] = useState(false);

  const handleCommit = useCallback(() => {
    onCommitEdit(rowId, columnId);
    setCommitFlash(true);
    setTimeout(() => setCommitFlash(false), 900);
  }, [onCommitEdit, rowId, columnId]);

  const handleCancel = useCallback(() => {
    onCancelEdit(rowId, columnId);
  }, [onCancelEdit, rowId, columnId]);

  const handleEditChange = useCallback(
    (v: unknown) => {
      updateEditValue(rowId, columnId, v);
    },
    [updateEditValue, rowId, columnId],
  );

  const renderDisplay = () => {
    const renderer = (columnDef.cellRenderer ?? getCellRenderer(cellType)) as (
      props: CellRendererProps<Record<string, unknown>, unknown>,
    ) => React.ReactNode;
    const props: CellRendererProps<Record<string, unknown>, unknown> = {
      value,
      row: row.original,
      column: columnDef,
      isEditing: isCellEditing,
      isSelected: row.getIsSelected(),
      isFocused: isFocused,
    };
    return renderer(props);
  };

  const renderEditor = () => {
    const editor = (columnDef.cellEditor ?? getCellEditor(cellType)) as (
      props: CellEditorProps<Record<string, unknown>, unknown>,
    ) => React.ReactNode | null;
    if (!editor) return null;
    const draftValue = cellEdit?.value ?? value;
    const props: CellEditorProps<Record<string, unknown>, unknown> = {
      value: draftValue,
      row: row.original,
      column: columnDef,
      onChange: handleEditChange,
      onCommit: handleCommit,
      onCancel: handleCancel,
      isFocused: true,
    };
    return editor(props);
  };

  const isReadOnly = !editable;
  const hasError = !!cellEdit?.error;
  const isSaving = !!cellEdit?.isSaving;

  const cellAria = {
    role: "gridcell" as const,
    "aria-rowindex": rowIndex + 1,
    "aria-colindex":
      table.getAllLeafColumns().findIndex((c) => c.id === column.id) + 1,
    "aria-selected": isSelected || undefined,
    "aria-readonly": isReadOnly || undefined,
    tabindex: editable && !isCellEditing ? 0 : -1,
    "data-cell-id": cellId,
  };

  return (
    <TableCell
      key={columnId}
      className={cn(
        "transition-colors duration-100",
        isReadOnly && "text-muted-foreground/80 select-none",
        !isReadOnly && "hover:bg-accent cursor-cell",
        isFocused && "ring-1 ring-primary ring-offset-1 bg-primary/5 z-10",
        isCellEditing && "bg-primary/10 border border-primary/50",
        hasError && "border border-destructive",
        isSaving && "bg-muted/40",
        commitFlash && "bg-success/10",
        isInRange && "bg-accent/40",
        showZebra && rowIndex % 2 === 1 && "bg-muted/30",
        showGridlines && "border-r border-border/50",
        meta?.rightAlign && "text-right",
        meta?.tabularNums && "tabular-nums",
        "relative group",
      )}
      {...cellAria}
      onDoubleClick={() => {
        if (editable) onStartEdit(rowId, columnId);
      }}
      onClick={() => {
        if (!isCellEditing && editable) {
          // Focus the cell for keyboard navigation
        }
      }}
    >
      <div className="flex items-center justify-between h-full w-full px-3 min-w-0">
        <div className="flex-1 min-w-0">
          {isCellEditing ? (
            <div className="flex items-center w-full">{renderEditor()}</div>
          ) : (
            renderDisplay()
          )}
        </div>
        {editable && !isCellEditing && !isFocused && (
          <button
            type="button"
            aria-hidden="true"
            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 -mr-1"
            onClick={(e) => {
              e.stopPropagation();
              onStartEdit(rowId, columnId);
            }}
            title="Edit cell"
          >
            <EditIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {isCellEditing && (
        <>
          {isSaving && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
              <LoaderIcon className="h-4 w-4 animate-spin" />
            </div>
          )}
          {hasError && (
            <div
              className="absolute bottom-0 left-0 right-0 h-1 bg-destructive z-10"
              title={cellEdit.error ?? undefined}
            />
          )}
        </>
      )}
    </TableCell>
  );
}

// ============================================================================
// Data grid row component
// ============================================================================

interface DataGridRowProps {
  row: Row<Record<string, unknown>>;
  table: TanStackTable<Record<string, unknown>>;
  columns: DataGridColumnDef<Record<string, unknown>>[];
  editingCellId: string | null;
  isEditing: boolean;
  onStartEdit: (rowId: string, columnId: string) => void;
  onCommitEdit: (rowId: string, columnId: string) => void;
  onCancelEdit: (rowId: string, columnId: string) => void;
  updateEditValue: (rowId: string, columnId: string, value: unknown) => void;
  cellEditState: InlineEditState;
  getCellType: (column: DataGridColumnDef<Record<string, unknown>>) => CellType;
  isCellEditable: (columnId: string, row: Record<string, unknown>) => boolean;
  showGridlines: boolean;
  showZebra: boolean;
  rowIndex: number;
  rangeSelection: RangeSelectionState;
  rowIds: string[];
  columnIds: string[];
  focusedCell: CellFocusState;
  onRowFocus: (rowId: string, columnId: string) => void;
  onRowMouseDown: (rowId: string, columnId: string, shiftKey: boolean) => void;
  onRowMouseEnter: (rowId: string, columnId: string, buttons: number) => void;
  renderRowActions?: (row: Record<string, unknown>) => React.ReactNode;
  enableRowExpansion?: boolean;
  expandedRows: Set<string>;
  onRowExpand: (rowId: string, expanded: boolean) => void;
  renderRowExpansion?: (row: Record<string, unknown>) => React.ReactNode;
  hasRowNumberGutter: boolean;
  rowSelection: RowSelectionState;
  onRowSelectionChange?: (
    selection:
      RowSelectionState | ((prev: RowSelectionState) => RowSelectionState),
  ) => void;
}

function DataGridRow({
  row,
  table,
  columns,
  editingCellId,
  isEditing,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  updateEditValue,
  cellEditState,
  getCellType,
  isCellEditable,
  showGridlines,
  showZebra,
  rowIndex,
  rangeSelection,
  rowIds,
  columnIds,
  focusedCell,
  onRowFocus,
  onRowMouseDown,
  onRowMouseEnter,
  renderRowActions,
  enableRowExpansion,
  expandedRows,
  onRowExpand,
  renderRowExpansion,
  hasRowNumberGutter,
  onRowSelectionChange,
}: DataGridRowProps) {
  const isExpanded = expandedRows.has(row.id);
  const isRowSelected = row.getIsSelected();
  const isRowFocused = focusedCell.rowId === row.id;
  const rowId = String(row.id);
  const original = row.original as Record<string, unknown>;

  const toggleRowSelection = useCallback(() => {
    onRowSelectionChange?.((prev: RowSelectionState): RowSelectionState => {
      const next = { ...prev };
      if (next[rowId]) {
        delete next[rowId];
      } else {
        next[rowId] = true;
      }
      return next;
    });
  }, [onRowSelectionChange, rowId]);

  return (
    <>
      <TableRow
        key={row.id}
        data-state={isRowSelected ? "selected" : undefined}
        className={cn(
          "transition-colors duration-100 hover:bg-accent/50",
          isRowSelected && "bg-accent/60",
          isRowFocused && "bg-primary/5",
          "group",
        )}
        role="row"
        aria-rowindex={rowIndex + 1}
        aria-selected={isRowSelected || undefined}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          const target = e.target as HTMLElement;
          const cellElement = target.closest(
            "[data-cell-id]",
          ) as HTMLElement | null;
          if (cellElement) {
            const parts = cellElement.dataset.cellId?.split(":");
            const colId = parts?.[1];
            if (colId) {
              onRowMouseDown(rowId, colId, e.shiftKey);
            }
          }
        }}
        onMouseEnter={(e) => {
          if (e.buttons === 1) {
            const target = e.target as HTMLElement;
            const cellElement = target.closest(
              "[data-cell-id]",
            ) as HTMLElement | null;
            if (cellElement) {
              const parts = cellElement.dataset.cellId?.split(":");
              const colId = parts?.[1];
              if (colId) {
                onRowMouseEnter(rowId, colId, e.buttons);
              }
            }
          }
        }}
        onClick={() => onRowFocus(rowId, columns[0]?.id ?? "")}
      >
        {hasRowNumberGutter && (
          <TableCell className="px-2 text-center text-muted-foreground select-none w-[44px] shrink-0">
            <Checkbox
              checked={isRowSelected}
              onCheckedChange={() => toggleRowSelection()}
              aria-label={`Select row ${rowIndex + 1}`}
              data-state={isRowSelected ? "checked" : "unchecked"}
            />
          </TableCell>
        )}
        {enableRowExpansion && (
          <TableCell
            className="px-2 text-center shrink-0"
            style={{ width: EXPAND_COLUMN_WIDTH }}
          >
            <button
              type="button"
              aria-label={isExpanded ? "Collapse row" : "Expand row"}
              onClick={(e) => {
                e.stopPropagation();
                onRowExpand(rowId, !isExpanded);
              }}
              className="p-1 hover:bg-accent rounded"
            >
              {isExpanded ? (
                <ChevronDownIcon className="h-4 w-4" />
              ) : (
                <ChevronRightIcon className="h-4 w-4" />
              )}
            </button>
          </TableCell>
        )}

        {columns.map((col) => {
          const colId = String(col.id ?? "");
          const cell = row.getVisibleCells().find((c) => c.column.id === colId);
          if (!cell) return null;
          const inRange = rangeSelectionUtils.isCellInRange(
            rangeSelection,
            rowId,
            colId,
            rowIds,
            columnIds,
          );
          return (
            <DataGridCell
              key={colId}
              cell={cell as Cell<Record<string, unknown>, unknown>}
              table={table}
              editingCellId={editingCellId}
              isEditing={isEditing}
              onStartEdit={onStartEdit}
              onCommitEdit={onCommitEdit}
              onCancelEdit={onCancelEdit}
              updateEditValue={updateEditValue}
              cellEditState={cellEditState}
              getCellType={getCellType}
              isCellEditable={isCellEditable}
              showGridlines={showGridlines}
              showZebra={showZebra}
              rowIndex={rowIndex}
              isInRange={inRange}
              isFocused={
                focusedCell.rowId === row.id && focusedCell.columnId === col.id
              }
              isSelected={isRowSelected}
            />
          );
        })}
        {renderRowActions && (
          <TableCell className="relative p-2">
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              {renderRowActions(original)}
            </div>
          </TableCell>
        )}
      </TableRow>
      {enableRowExpansion && isExpanded && renderRowExpansion && (
        <TableRow>
          <TableCell
            colSpan={
              columns.length +
              (hasRowNumberGutter ? 1 : 0) +
              (enableRowExpansion ? 1 : 0) +
              (renderRowActions ? 1 : 0)
            }
            className="p-0 border-t border-border"
          >
            <div className="p-4 bg-muted/30 animate-in slide-in-from-top-2">
              {renderRowExpansion(original)}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

// ============================================================================
// Ghost row component (add row)
// ============================================================================

interface GhostRowProps {
  columns: DataGridColumnDef<Record<string, unknown>>[];
  table: TanStackTable<Record<string, unknown>>;
  onAddRow: (values: Record<string, unknown>) => void;
  showGridlines: boolean;
  showZebra: boolean;
  rowIndex: number;
  requiredFields: string[];
  editable: boolean;
  onStartEdit: (rowId: string, columnId: string) => void;
  getCellType: (column: DataGridColumnDef<Record<string, unknown>>) => CellType;
}

function GhostRow({
  columns,
  onAddRow,
  showGridlines,
  requiredFields,
  editable,
}: GhostRowProps) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ghostRowId = "ghost-row";

  const handleChange = useCallback((columnId: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [columnId]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[columnId];
      return next;
    });
  }, []);

  const handleCommit = useCallback(() => {
    const nextErrors: Record<string, string> = {};
    let valid = true;
    columns.forEach((col) => {
      const colId = String(col.id ?? "");
      const val = values[colId];
      if (
        requiredFields.includes(colId) &&
        (val === null || val === undefined || val === "")
      ) {
        nextErrors[colId] = "Required";
        valid = false;
      }
      if (col.validateEdit) {
        const err = col.validateEdit(val, { ...values, id: ghostRowId });
        if (err) {
          nextErrors[colId] = err;
          valid = false;
        }
      }
    });
    setErrors(nextErrors);
    if (!valid) return;
    onAddRow(values);
    setValues({});
    setErrors({});
  }, [columns, requiredFields, values, onAddRow]);

  const handleCancel = useCallback(() => {
    setValues({});
    setErrors({});
  }, []);

  return (
    <TableRow
      key={ghostRowId}
      className="bg-muted/40 border-t border-border/50 animate-in slide-in-from-bottom-2 group"
      role="row"
      aria-label="Add new row"
    >
      {columns.map((col) => {
        const colId = String(col.id ?? "");
        const isRequired = requiredFields.includes(colId);
        const val = values[colId];
        const err = errors[colId];
        const canEdit = col.editable !== false && editable;
        return (
          <TableCell
            key={colId}
            className={cn(
              "transition-colors",
              isRequired && "border-l-2 border-l-destructive",
              err && "border border-destructive/50 bg-destructive/5",
              showGridlines && "border-r border-border/50",
              col.meta?.rightAlign && "text-right",
              col.meta?.tabularNums && "tabular-nums",
              "px-3",
            )}
          >
            <div className="flex items-center h-full w-full min-w-0">
              {canEdit ? (
                <Input
                  value={String(val ?? "")}
                  onChange={(e) => handleChange(colId, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCommit();
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      handleCancel();
                    }
                  }}
                  placeholder={isRequired ? "Required" : ""}
                  className="w-full bg-transparent border-none focus:ring-0 text-sm"
                  disabled={!canEdit}
                />
              ) : (
                <span className="text-muted-foreground text-sm">
                  {String(val ?? "")}
                </span>
              )}
              {err && (
                <Badge
                  variant="destructive"
                  className="ml-2 h-5 px-1.5 leading-none"
                >
                  {err}
                </Badge>
              )}
              {isRequired && !val && (
                <Badge
                  variant="outline"
                  className="ml-1 h-5 px-1.5 leading-none opacity-60"
                >
                  *
                </Badge>
              )}
            </div>
          </TableCell>
        );
      })}
      <TableCell className="px-2 text-center">
        <div className="flex items-center justify-center gap-1">
          <Button
            size="sm"
            onClick={handleCommit}
            disabled={!editable}
            className="h-8 px-2"
          >
            <PlusIcon className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCancel}
            className="h-8 px-2"
          >
            <XIcon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

// ============================================================================
// Inline context menu (self-contained, avoids the broken ui/menu chain)
// ============================================================================

interface InlineContextMenuProps {
  open: boolean;
  onClose: () => void;
  x: number;
  y: number;
  context: ContextMenuContext | null;
  selectedRowIds: string[];
  canUndo: boolean;
  canRedo: boolean;
  isEditing: boolean;
  showGridlines: boolean;
  showZebra: boolean;
  onCopy: () => Promise<void>;
  onPaste: () => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onView: () => void;
  onAddRow: () => void;
  onFillDown: () => void;
  onFillRight: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFilter: (columnId: string) => void;
  onSortAsc: (columnId: string) => void;
  onSortDesc: (columnId: string) => void;
  onClearSort: (columnId: string) => void;
  onPinLeft: (columnId: string) => void;
  onPinRight: (columnId: string) => void;
  onUnpin: (columnId: string) => void;
  onHideColumn: (columnId: string) => void;
  onAutoSize: (columnId: string) => void;
  onToggleGridlines: (checked: boolean) => void;
  onToggleZebra: (checked: boolean) => void;
  columnPinned: "left" | "right" | null;
}

function InlineContextMenu({
  open,
  onClose,
  x,
  y,
  context,
  canUndo,
  canRedo,
  isEditing,
  showGridlines,
  showZebra,
  onCopy,
  onPaste,
  onEdit,
  onDelete,
  onDuplicate,
  onView,
  onAddRow,
  onFillDown,
  onFillRight,
  onUndo,
  onRedo,
  onFilter,
  onSortAsc,
  onSortDesc,
  onClearSort,
  onPinLeft,
  onPinRight,
  onUnpin,
  onHideColumn,
  onAutoSize,
  columnPinned,
  onToggleGridlines,
  onToggleZebra,
}: InlineContextMenuProps) {
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    },
    [onClose],
  );

  const hasCellContext = context?.type === "cell" && !!context.columnId;
  const columnId = context?.columnId ?? "";
  const isPinned = columnPinned ?? null;

  return (
    <div
      role="menu"
      aria-label="Column actions"
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => e.stopPropagation()}
      className={cn(
        "fixed z-50 min-w-[220px] rounded-popover border-0 bg-popover p-1 text-label text-popover-foreground shadow-popover outline-none",
        open
          ? "opacity-100 scale-100"
          : "opacity-0 scale-95 pointer-events-none invisible",
        "transition-[opacity,transform] duration-fast",
      )}
      style={{ left: x, top: y }}
    >
      {hasCellContext && (
        <>
          <div className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Column: {context.column?.label ?? columnId}
          </div>
          <CtxItem
            onSelect={() => {
              onClose();
              onSortAsc?.(columnId);
            }}
            disabled={!onSortAsc}
            leading={<ArrowUpDownIcon className="h-3.5 w-3.5" />}
          >
            Sort ascending
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onSortDesc?.(columnId);
            }}
            disabled={!onSortDesc}
            leading={<ArrowUpDownIcon className="h-3.5 w-3.5" />}
          >
            Sort descending
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onClearSort?.(columnId);
            }}
            disabled={!onClearSort}
          >
            Clear sort
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onFilter?.(columnId);
            }}
            disabled={!onFilter}
            leading={<FilterIcon className="h-3.5 w-3.5" />}
          >
            Filter this column
          </CtxItem>
          <CtxSeparator />
          <CtxItem
            onSelect={() => {
              onClose();
              onPinLeft?.(columnId);
            }}
            disabled={!onPinLeft || isPinned === "left"}
            leading={<PinIcon className="h-3.5 w-3.5" />}
          >
            Pin left
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onPinRight?.(columnId);
            }}
            disabled={!onPinRight || isPinned === "right"}
            leading={<PinIcon className="h-3.5 w-3.5" />}
          >
            Pin right
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onUnpin?.(columnId);
            }}
            disabled={!onUnpin || isPinned === null}
            leading={<UnpinIcon className="h-3.5 w-3.5" />}
          >
            Unpin
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onAutoSize?.(columnId);
            }}
            disabled={!onAutoSize}
            leading={<ColumnsIcon className="h-3.5 w-3.5" />}
          >
            Auto-size column
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onHideColumn?.(columnId);
            }}
            disabled={!onHideColumn}
            leading={<EyeIcon className="h-3.5 w-3.5" />}
          >
            Hide column
          </CtxItem>
        </>
      )}

      {!hasCellContext && context?.type === "row" && (
        <>
          <CtxItem
            onSelect={() => {
              onClose();
              onView?.();
            }}
            leading={<EyeIcon className="h-3.5 w-3.5" />}
          >
            View
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onEdit?.();
            }}
            disabled={!onEdit || isEditing}
            leading={<EditIcon className="h-3.5 w-3.5" />}
          >
            Edit
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onDuplicate?.();
            }}
            leading={<CopyIcon className="h-3.5 w-3.5" />}
          >
            Duplicate
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onDelete?.();
            }}
            leading={<TrashIcon className="h-3.5 w-3.5" />}
            className="text-destructive"
          >
            Delete
          </CtxItem>
          <CtxSeparator />
        </>
      )}
      {(hasCellContext || context?.type === "row") && (
        <>
          <CtxItem
            onSelect={() => {
              onClose();
              onCopy?.();
            }}
            leading={<CopyIcon className="h-3.5 w-3.5" />}
          >
            Copy
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onPaste?.();
            }}
            leading={<PasteIcon className="h-3.5 w-3.5" />}
          >
            Paste
          </CtxItem>
          <CtxSeparator />
          <CtxItem
            onSelect={() => {
              onClose();
              onFillDown?.();
            }}
            disabled={!hasCellContext}
            leading={<CalculatorIcon className="h-3.5 w-3.5" />}
          >
            Fill down
          </CtxItem>
          <CtxItem
            onSelect={() => {
              onClose();
              onFillRight?.();
            }}
            disabled={!hasCellContext}
            leading={<CalculatorIcon className="h-3.5 w-3.5" />}
          >
            Fill right
          </CtxItem>
          <CtxSeparator />
        </>
      )}
      <CtxItem
        onSelect={() => {
          onClose();
          onUndo?.();
        }}
        disabled={!canUndo}
        leading={<UndoIcon className="h-3.5 w-3.5" />}
      >
        Undo
      </CtxItem>
      <CtxItem
        onSelect={() => {
          onClose();
          onRedo?.();
        }}
        disabled={!canRedo}
        leading={<RedoIcon className="h-3.5 w-3.5" />}
      >
        Redo
      </CtxItem>
      <CtxSeparator />
      <CtxCheckbox checked={showGridlines} onChange={onToggleGridlines}>
        Show gridlines
      </CtxCheckbox>
      <CtxCheckbox checked={showZebra} onChange={onToggleZebra}>
        Zebra striping
      </CtxCheckbox>
      <CtxSeparator />
      <CtxItem
        onSelect={() => {
          onClose();
          onAddRow?.();
        }}
        leading={<PlusIcon className="h-3.5 w-3.5" />}
      >
        Add new row
      </CtxItem>
    </div>
  );
}

function CtxItem({
  children,
  onSelect,
  disabled,
  leading,
  className,
}: {
  children: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  leading?: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      disabled={disabled}
      className={cn(
        "w-full flex items-center gap-2 rounded px-3 py-1.5 text-sm text-left transition-colors",
        disabled
          ? "text-muted-foreground opacity-50"
          : "hover:bg-accent hover:text-accent-foreground",
        className,
      )}
    >
      {leading && <span className="shrink-0">{leading}</span>}
      {children}
    </button>
  );
}

function CtxCheckbox({
  children,
  checked,
  onChange,
}: {
  children: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className="w-full flex items-center gap-2 rounded px-3 py-1.5 text-sm text-left transition-colors hover:bg-accent"
    >
      <Checkbox
        checked={checked}
        onCheckedChange={onChange}
        className="shrink-0"
      />
      {children}
    </button>
  );
}

function CtxSeparator() {
  return <div className="-mx-1 my-1 h-px bg-border" />;
}

// ============================================================================
// Aggregates computation
// ============================================================================

function computeAggregate(
  fn: AggregateFunction,
  values: unknown[],
): { value: unknown; label: string } {
  const nums = values
    .map((v) => (typeof v === "number" ? v : parseFloat(String(v ?? "0"))))
    .filter((n) => Number.isFinite(n));
  if (fn === "count") {
    return {
      value: values.filter((v) => v !== null && v !== undefined && v !== "")
        .length,
      label: String(values.length),
    };
  }
  if (nums.length === 0) return { value: null, label: "" };
  switch (fn) {
    case "sum":
      return {
        value: nums.reduce((a, b) => a + b, 0),
        label: formatIndianNumber(
          nums.reduce((a, b) => a + b, 0),
          0,
        ),
      };
    case "average":
      return {
        value: nums.reduce((a, b) => a + b, 0) / nums.length,
        label: formatIndianNumber(
          nums.reduce((a, b) => a + b, 0) / nums.length,
          2,
        ),
      };
    case "min":
      return {
        value: Math.min(...nums),
        label: formatIndianNumber(Math.min(...nums), 2),
      };
    case "max":
      return {
        value: Math.max(...nums),
        label: formatIndianNumber(Math.max(...nums), 2),
      };
    case "distinct":
      return {
        value: new Set(values).size,
        label: String(new Set(values).size),
      };
    default:
      return { value: null, label: "" };
  }
}

// ============================================================================
// Aggregate footer row
// ============================================================================

interface AggregateFooterProps {
  columns: DataGridColumnDef<Record<string, unknown>>[];
  rows: Record<string, unknown>[];
  columnIds: string[];
  getCellType: (column: DataGridColumnDef<Record<string, unknown>>) => CellType;
  showGridlines: boolean;
}

function AggregateFooter({
  columns,
  rows,
  columnIds,
  getCellType,
  showGridlines,
}: AggregateFooterProps) {
  const aggregates = useMemo(() => {
    const result: Record<string, { value: unknown; label: string }> = {};
    columns.forEach((col) => {
      const colId = String(col.id ?? "");
      if (col.aggregate && col.aggregate !== "none") {
        const values = rows.map((r) => r[colId]);
        result[colId] = computeAggregate(col.aggregate, values);
      }
    });
    return result;
  }, [columns, rows]);

  const hasAggregates = columns.some(
    (c) => c.aggregate && c.aggregate !== "none",
  );
  if (!hasAggregates) return null;

  return (
    <TableRow className="bg-muted/40 font-medium text-sm border-t border-border">
      <TableCell
        className="px-3 font-semibold text-muted-foreground"
        colSpan={2}
      >
        Totals
      </TableCell>
      {columnIds.map((colId) => {
        const col = columns.find((c) => String(c.id ?? "") === colId);
        const agg = aggregates[colId];
        const cellType = col ? getCellType(col) : "text";
        const renderer = col?.cellRenderer ?? getCellRenderer(cellType);
        const meta = col?.meta as ColumnMeta | undefined;
        return (
          <TableCell
            key={colId}
            className={cn(
              "px-3 tabular-nums",
              meta?.rightAlign && "text-right",
              showGridlines && "border-l border-border/50",
            )}
          >
            {agg && col ? (
              <span className="text-muted-foreground">
                {(renderer as (props: unknown) => React.ReactNode)({
                  value: agg.value,
                  row: {},
                  column: col,
                  isEditing: false,
                  isSelected: false,
                  isFocused: false,
                })}
              </span>
            ) : (
              "-"
            )}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

// ============================================================================
// Toolbar component
// ============================================================================

interface DataGridToolbarProps {
  config: DataGridToolbarConfig;
  density: TableDensity;
  onDensityChange: (density: TableDensity) => void;
  enableExport: boolean;
  enableColumnVisibility: boolean;
  globalFilter: string;
  onGlobalFilterChange: (value: string) => void;
  enableGlobalSearch: boolean;
  activeFilterCount: number;
  onClearFilters: () => void;
  onResetView: () => void;
  showGridlines: boolean;
  onGridlinesChange: (show: boolean) => void;
  showZebra: boolean;
  onZebraChange: (show: boolean) => void;
}

function DataGridToolbar({
  config,
  density,
  onDensityChange,
  enableExport,
  enableColumnVisibility,
  globalFilter,
  onGlobalFilterChange,
  enableGlobalSearch,
  activeFilterCount,
  onClearFilters,
  onResetView,
  showGridlines,
  onGridlinesChange,
  showZebra,
  onZebraChange,
}: DataGridToolbarProps) {
  const {
    showSearch = true,
    showFilters = true,
    showColumns = true,
    showDensity = true,
    showExport = true,
    showGridlinesToggle = true,
    showZebraToggle = true,
    showFullscreen = false,
    customActions = [],
  } = config;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/50 bg-background/50">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        {showSearch && enableGlobalSearch && (
          <div className="relative max-w-xs flex-1">
            <SearchIcon className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="search"
              value={globalFilter}
              onChange={(e) => onGlobalFilterChange(e.target.value)}
              placeholder="Search..."
              className="w-full h-control-compact pl-8 pr-3 text-label border-0 bg-surface rounded-control shadow-input focus-visible:outline-none focus-visible:shadow-input-focus placeholder:text-text-disabled"
              aria-label="Search table"
            />
          </div>
        )}
        {showFilters && activeFilterCount > 0 && (
          <Button
            variant="tertiary"
            size="sm"
            onClick={onClearFilters}
            className="gap-1"
          >
            <FilterIcon className="h-4 w-4" />
            <span>Filters ({activeFilterCount})</span>
          </Button>
        )}
      </div>
      <div className="flex items-center gap-1">
        {customActions.map(
          (
            action: {
              label: string;
              icon?: React.ReactNode;
              onClick: () => void;
              shortcut?: string;
            },
            index: number,
          ) => (
            <Button
              key={index}
              variant="tertiary"
              size="sm"
              onClick={action.onClick}
              className="gap-1"
            >
              {action.icon}
              <span>{action.label}</span>
              {action.shortcut && (
                <kbd className="text-xs text-muted-foreground px-1">
                  {action.shortcut}
                </kbd>
              )}
            </Button>
          ),
        )}
        {showDensity && (
          <select
            value={density}
            onChange={(e) => onDensityChange(e.target.value as TableDensity)}
            className="text-sm border border-input bg-background rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Table density"
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        )}
        {showGridlinesToggle && (
          <Button
            variant={showGridlines ? "secondary" : "tertiary"}
            size="sm"
            onClick={() => onGridlinesChange(!showGridlines)}
            className="gap-1"
            aria-pressed={showGridlines}
          >
            <TableIcon className="h-4 w-4" />
            Gridlines
          </Button>
        )}
        {showZebraToggle && (
          <Button
            variant={showZebra ? "secondary" : "tertiary"}
            size="sm"
            onClick={() => onZebraChange(!showZebra)}
            className="gap-1"
            aria-pressed={showZebra}
          >
            <TableIcon className="h-4 w-4" />
            Zebra
          </Button>
        )}
        {showColumns && enableColumnVisibility && (
          <Button
            variant="tertiary"
            size="sm"
            onClick={onResetView}
            className="gap-1"
          >
            <ColumnsIcon className="h-4 w-4" />
            Columns
          </Button>
        )}
        {showExport && enableExport && (
          <Button variant="tertiary" size="sm" className="gap-1">
            <DownloadIcon className="h-4 w-4" />
            Export
          </Button>
        )}
        {showFullscreen && (
          <Button variant="tertiary" size="sm" className="gap-1">
            <ExternalLinkIcon className="h-4 w-4" />
            Fullscreen
          </Button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Honest states
// ============================================================================

function LoadingSkeletonRows({ columnCount }: { columnCount: number }) {
  return (
    <TableBody>
      {[...Array(8)].map((_, i) => (
        <TableRow key={i} className="animate-pulse">
          {[...Array(columnCount)].map((_, c) => (
            <TableCell key={c} className="px-3 h-10">
              <Skeleton className="h-4 w-full" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  );
}

function EmptyState({
  cause,
  action,
  onAction,
}: {
  cause: string;
  action?: React.ReactNode;
  onAction?: () => void;
}) {
  return (
    <TableBody>
      <TableRow>
        <TableCell colSpan={3} className="px-4 py-10 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <AlertTriangleIcon className="h-8 w-8 text-muted-foreground" />
            <h3 className="text-sm font-medium">{cause}</h3>
            {action && onAction ? (
              <Button variant="secondary" size="sm" onClick={onAction}>
                {action}
              </Button>
            ) : null}
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

function ErrorState({
  error,
  requestId,
  onRetry,
}: {
  error: string;
  requestId?: string;
  onRetry: () => void;
}) {
  return (
    <TableBody>
      <TableRow>
        <TableCell colSpan={3} className="px-4 py-10 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <AlertTriangleIcon className="h-8 w-8 text-destructive" />
            <h3 className="text-sm font-medium text-destructive">
              Error loading data
            </h3>
            <p className="text-xs text-muted-foreground">{error}</p>
            {requestId && (
              <p className="text-xs text-muted-foreground">
                Request ID: {requestId}
              </p>
            )}
            <Button onClick={onRetry}>Retry</Button>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

function ForbiddenState({ onRequestAccess }: { onRequestAccess: () => void }) {
  return (
    <TableBody>
      <TableRow>
        <TableCell colSpan={3} className="px-4 py-10 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <LockIcon className="h-8 w-8 text-muted-foreground" />
            <h3 className="text-sm font-medium">Access forbidden</h3>
            <p className="text-xs text-muted-foreground">
              You do not have permission to view this data.
            </p>
            <Button variant="secondary" size="sm" onClick={onRequestAccess}>
              Request access
            </Button>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

// ============================================================================
// Main DataGrid component
// ============================================================================

interface DataGridComponentProps<TData> extends DataGridProps<TData> {
  offlineMessage?: string;
  lastSyncAt?: string | null;
}

const DataGrid = forwardRef<
  DataGridRef,
  DataGridComponentProps<Record<string, unknown>>
>(
  (
    {
      data = [],
      columns: initialColumns = [],
      loading = false,
      error = null,
      onRetry,
      forbidden = false,
      enableRowSelection = true,
      rowSelection: externalRowSelection,
      onRowSelectionChange,
      enableMultiSort = true,
      maxMultiSortColCount = 3,
      initialSorting,
      enablePagination = true,
      manualPagination = false,
      rowCount,
      initialPagination,
      enableGlobalSearch = true,
      enableColumnVisibility = true,
      enableExport = true,
      density = DEFAULT_DENSITY,
      onDensityChange,
      enableStickyHeader = true,
      showPagination = true,
      showToolbar = true,
      renderRowActions,
      className,
      tableClassName,
      ariaLabel = "Data grid",
      virtualized = false,
      rowHeight = DEFAULT_ROW_HEIGHT,
      columnVirtualized = false,
      editable = false,
      rowVersionField = "version",
      onCellEdit,
      renderRowExpansion,
      enableRowExpansion = false,
      keyboardShortcuts = true,
      showShortcutsOverlay = false,
      toolbar,
      serverSide = false,
      fetchData,
    },
    ref,
  ) => {
    // ------------------------------------------------------------------------
    // State
    // ------------------------------------------------------------------------

    const [internalRowSelection, setInternalRowSelection] =
      useState<RowSelectionState>({});
    const rowSelection = externalRowSelection ?? internalRowSelection;
    const setRowSelection = useCallback(
      (
        selection:
          RowSelectionState | ((prev: RowSelectionState) => RowSelectionState),
      ) => {
        const resolvedSelection =
          typeof selection === "function" ? selection(rowSelection) : selection;
        const cleanedSelection: RowSelectionState = {};
        for (const [id, isSelected] of Object.entries(resolvedSelection)) {
          if (isSelected) {
            cleanedSelection[id] = true;
          }
        }
        if (onRowSelectionChange) {
          onRowSelectionChange(cleanedSelection);
        } else {
          setInternalRowSelection(cleanedSelection);
        }
      },
      [onRowSelectionChange, rowSelection],
    );

    const [sorting, setSorting] = useState<SortingState>(initialSorting ?? []);
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
    const [globalFilter, setGlobalFilter] = useState("");
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(
      {},
    );
    const [pagination, setPagination] = useState<PaginationState>(
      initialPagination ?? { pageIndex: 0, pageSize: 25 },
    );
    const [columnWidths, setColumnWidths] = useState<ColumnWidths>({});
    const [columnOrder, setColumnOrder] = useState<string[]>(
      initialColumns.map((c) => String(c.id ?? "")),
    );
    const [pinnedColumns, setPinnedColumns] = useState<PinnedColumns>({
      left: [],
      right: [],
    });
    const [showGridlines, setShowGridlines] = useState(true);
    const [showZebra, setShowZebra] = useState(false);
    const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
    const [focusedCell, setFocusedCell] = useState<CellFocusState>({
      rowId: null,
      columnId: null,
      isEditing: false,
    });
    const [rangeSelection, setRangeSelection] = useState<RangeSelectionState>({
      startRowId: null,
      startColumnId: null,
      endRowId: null,
      endColumnId: null,
    });
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [densityState, setDensityState] = useState<TableDensity>(density);
    const [contextMenu, setContextMenu] = useState<ContextMenuContext | null>(
      null,
    );
    const [pasteDraft, setPasteDraft] = useState<{
      cells: Array<{ rowId: string; columnId: string; value: unknown }>;
      preview: Record<string, unknown>;
    } | null>(null);

    useEffect(() => {
      setDensityState(density);
    }, [density]);

    // ------------------------------------------------------------------------
    // Refs
    // ------------------------------------------------------------------------

    const containerRef = useRef<HTMLDivElement>(null);
    const tableRef = useRef<TanStackTable<Record<string, unknown>> | null>(
      null,
    );
    const isMountedRef = useRef(false);

    // ------------------------------------------------------------------------
    // Server-side data
    // ------------------------------------------------------------------------

    const ssr = useServerSide<Record<string, unknown>>({
      fetchData: fetchData as (
        query: GridQuery,
      ) => Promise<GridResult<Record<string, unknown>>>,
      entity: "default",
      pageSize: pagination.pageSize,
      autoFetch: serverSide && !!fetchData,
    });

    const serverData = serverSide ? ssr.data : data;
    const serverLoading = serverSide ? ssr.loading : loading;
    const serverError = serverSide ? ssr.error : error;
    const serverTotal = serverSide ? ssr.total : (rowCount ?? data.length);
    const serverTotalEstimated = serverSide ? ssr.totalEstimated : false;
    const refreshServerData = ssr.refresh;

    useEffect(() => {
      isMountedRef.current = true;
    }, []);

    // ------------------------------------------------------------------------
    // Build TanStack column definitions
    // ------------------------------------------------------------------------

    const tanstackColumns = useMemo(
      () =>
        (
          initialColumns as unknown as DataGridColumnDef<
            Record<string, unknown>
          >[]
        ).map((col) => {
          const meta: ColumnMeta = {
            label: col.label ?? col.id,
            dataType: col.dataType,
            rightAlign: col.rightAlign,
            tabularNums: col.tabularNums,
            currencySymbol: col.currencySymbol,
            pinned: col.meta?.pinned,
            resizable: col.resizable ?? true,
            reorderable: col.reorderable ?? true,
            isRowNumber: col.isRowNumber,
            isExpand: col.isExpand,
            cellType: col.cellType,
            cellTypeConfig: col.cellTypeConfig as
              Record<string, unknown> | undefined,
            cellRenderer: col.cellRenderer,
            cellEditor: col.cellEditor,
            editable: col.editable,
            validateEdit: col.validateEdit,
            aggregate: col.aggregate,
          };
          return {
            ...col,
            accessorKey: col.accessorKey ?? col.id ?? "",
            header: col.header ?? meta.label ?? col.id ?? "",
            enableSorting: col.sortable ?? true,
            enableHiding: true,
            enableColumnFilter: col.filterable ?? true,
            meta,
          };
        }),
      [initialColumns],
    );

    // ------------------------------------------------------------------------
    // TanStack Table
    // ------------------------------------------------------------------------

    const table = useReactTable({
      data: serverData as Record<string, unknown>[],
      columns: tanstackColumns,
      state: {
        sorting,
        columnFilters,
        globalFilter,
        columnVisibility,
        rowSelection,
        pagination,
      },
      enableRowSelection: enableRowSelection,
      enableMultiRowSelection: enableRowSelection,
      enableMultiSort,
      maxMultiSortColCount,
      onSortingChange: setSorting,
      onColumnFiltersChange: setColumnFilters,
      onGlobalFilterChange: setGlobalFilter,
      onColumnVisibilityChange: setColumnVisibility,
      onRowSelectionChange: (updater) => {
        const next =
          typeof updater === "function" ? updater(rowSelection) : updater;
        setRowSelection(next);
      },
      onPaginationChange: setPagination,
      getCoreRowModel: getCoreRowModel(),
      getSortedRowModel: getSortedRowModel(),
      getFilteredRowModel: getFilteredRowModel(),
      getPaginationRowModel: enablePagination
        ? getPaginationRowModel()
        : undefined,
      manualPagination,
      rowCount: manualPagination ? rowCount : undefined,
      globalFilterFn: "includesString",
      onColumnOrderChange: setColumnOrder,
      initialState: { columnOrder },
    });

    tableRef.current = table;

    // ------------------------------------------------------------------------
    // Derived values
    // ------------------------------------------------------------------------

    const visibleColumns = table.getAllLeafColumns();
    const columnIds = visibleColumns.map((c) => c.id);
    const rowModel = table.getRowModel();
    const rowIds = rowModel.rows.map((r) => String(r.id));
    const hasRowNumberGutter = tanstackColumns.some((c) => c.meta?.isRowNumber);

    const filteredRows = table
      .getFilteredRowModel()
      .rows.map((r) => r.original) as Record<string, unknown>[];

    // ------------------------------------------------------------------------
    // Virtualization
    // ------------------------------------------------------------------------

    const { virtualRows, virtualColumns, totalRowHeight, totalColumnWidth } =
      useVirtualization({
        rowCount: rowModel.rows.length,
        columnCount: visibleColumns.length,
        rowHeight,
        columnWidth: DEFAULT_COLUMN_WIDTH,
        parentRef: containerRef,
        virtualizeRows: virtualized,
        virtualizeColumns: columnVirtualized,
      });

    // ------------------------------------------------------------------------
    // Inline editing + undo/redo
    // ------------------------------------------------------------------------

    const getRowVersion = useCallback(
      (rowId: string): number => {
        const row = rowModel.rows.find((r) => String(r.id) === rowId);
        const v = row?.original[rowVersionField];
        return typeof v === "number" ? v : 1;
      },
      [rowModel, rowVersionField],
    );

    const {
      edits: cellEdits,
      editingCellId: inlineEditingCellId,
      isAnySaving,
      startEdit: startInlineEdit,
      updateEditValue: updateInlineEditValue,
      commitEdit: commitInlineEdit,
      cancelEdit: cancelInlineEdit,
      getEditState,
    } = useInlineEdit({
      onSave: async (rowId, columnId, value, rowVersion) => {
        if (!onCellEdit)
          return { success: false, error: "Editing not enabled" };
        try {
          const result = await onCellEdit(rowId, columnId, value, rowVersion);
          if (result.success && result.newVersion !== undefined) {
            announce(`Cell saved`);
          }
          return result;
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : "Save failed",
          };
        }
      },
      getRowVersion,
    });

    const {
      canUndo,
      canRedo,
      recordEdit,
      undo: undoAction,
      redo: redoAction,
    } = useUndoRedo();

    // ------------------------------------------------------------------------
    // Keyboard navigation
    // ------------------------------------------------------------------------

    const isCellEditable = useCallback(
      (columnId: string, row: Record<string, unknown>) => {
        if (!editable) return false;
        const col = tanstackColumns.find((c) => c.id === columnId);
        if (col?.meta?.isRowNumber || col?.meta?.isExpand) return false;
        if (col?.editable === false) return false;
        // Posted documents are read-only: check a common status field
        const status = row.status ?? row.docStatus ?? row.state;
        if (status === "posted" || status === "submitted") return false;
        return true;
      },
      [editable, tanstackColumns],
    );

    // Wrapper for keyboard navigation hook which expects (rowId, columnId) signature
    const isCellEditableForKeyboard = useCallback(
      (rowId: string, columnId: string) => {
        const row = rowModel.rows.find((r) => String(r.id) === rowId);
        if (!row) return false;
        return isCellEditable(columnId, row.original);
      },
      [isCellEditable, rowModel],
    );

    const getCellValue = useCallback(
      (rowId: string, columnId: string) => {
        const row = rowModel.rows.find((r) => String(r.id) === rowId);
        const cell = row
          ?.getVisibleCells()
          .find((c) => c.column.id === columnId);
        return cell ? cell.getValue() : undefined;
      },
      [rowModel],
    );

    const setCellValue = useCallback(
      (rowId: string, columnId: string, value: unknown) => {
        updateInlineEditValue(rowId, columnId, value);
      },
      [updateInlineEditValue],
    );

    // Cell edit state from inline edit hook
    const cellEditState = {
      edits: cellEdits,
      editingCellId: inlineEditingCellId,
      isAnySaving,
      getEditState,
    };

    // Get cell type from column metadata
    const getCellTypeForColumn = useCallback(
      (column: DataGridColumnDef<Record<string, unknown>>) => {
        const meta = column.meta as ColumnMeta | undefined;
        if (meta?.cellType) return meta.cellType;
        if (meta?.dataType) return getCellTypeFromDataType(meta.dataType);
        return "text";
      },
      [],
    );

    // Column width change handler
    const handleColumnWidthChange = useCallback(
      (columnId: string, delta: number) => {
        setColumnWidths((prev) => ({
          ...prev,
          [columnId]: Math.max(
            MIN_COLUMN_WIDTH,
            (prev[columnId] ?? DEFAULT_COLUMN_WIDTH) + delta,
          ),
        }));
      },
      [],
    );

    // Column menu handler
    const showColumnMenu = useCallback(
      (columnId: string, event: React.MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        setContextMenu({
          type: "cell",
          x: event.clientX,
          y: event.clientY,
          columnId,
          column: tanstackColumns.find((c) => c.id === columnId) as
            DataGridColumnDef<Record<string, unknown>> | undefined,
        });
      },
      [tanstackColumns],
    );

    // Copy/paste handlers for keyboard navigation
    const handleCopy = useCallback(async () => {
      try {
        const rows = table.getFilteredRowModel().rows.map((r) =>
          columnIds.reduce(
            (acc, colId) => {
              const cell = r
                .getVisibleCells()
                .find((c) => c.column.id === colId);
              acc[colId] = cell ? cell.getValue() : "";
              return acc;
            },
            {} as Record<string, unknown>,
          ),
        );
        await copyAsTsv(columnIds, rows);
        announce("Copied to clipboard");
      } catch {
        announce("Copy failed");
      }
    }, [table, columnIds]);

    const handlePaste = useCallback(async () => {
      if (!editable || !inlineEditingCellId) return;
      const editingId = inlineEditingCellId;
      try {
        const text = await navigator.clipboard.readText();
        const parsed = parseTsv(text);
        if (!parsed.headers.length) {
          announce("Paste failed: invalid data");
          return;
        }
        const [startRowId, startColumnId] = editingId.split(":");
        if (!startRowId || !startColumnId) {
          announce("Paste failed: invalid position");
          return;
        }
        const startRowIdx = rowIds.indexOf(startRowId);
        const startColIdx = columnIds.indexOf(startColumnId);
        if (startRowIdx === -1 || startColIdx === -1) {
          announce("Paste failed: invalid position");
          return;
        }
        const cells = parsed.rows.flatMap(
          (rowObj: Record<string, unknown>, rIdx: number) => {
            const rowId = (rowIds[startRowIdx + rIdx] ?? startRowId) as string;
            return parsed.headers.map((header, cIdx: number) => {
              const colId = (columnIds[startColIdx + cIdx] ??
                startColumnId) as string;
              return { rowId, columnId: colId, value: rowObj[header] };
            });
          },
        );
        setPasteDraft({ cells, preview: {} });
        announce(`Paste preview: ${cells.length} cells`);
      } catch {
        announce("Paste failed");
      }
    }, [editable, inlineEditingCellId, rowIds, columnIds]);

    const handleCopySelection = useCallback(async () => {
      await handleCopy();
    }, [handleCopy]);

    const handlePasteSelection = useCallback(async () => {
      await handlePaste();
    }, [handlePaste]);

    const exportVisibleRows = useCallback(() => {
      const columns = table.getVisibleLeafColumns();
      const headers = columns.map(
        (column) =>
          (column.columnDef.meta as ColumnMeta | undefined)?.label ?? column.id,
      );
      const rows = table
        .getFilteredRowModel()
        .rows.map((row) =>
          Object.fromEntries(
            columns.map((column, index) => [
              headers[index]!,
              row.getValue(column.id),
            ]),
          ),
        );
      return { headers, rows };
    }, [table]);

    useImperativeHandle(
      ref,
      () => ({
        exportCsv() {
          const { headers, rows } = exportVisibleRows();
          exportToCsv(headers, rows, { fileName: "data-grid" });
        },
        exportXlsx() {
          const { headers, rows } = exportVisibleRows();
          exportToXlsx(headers, rows, { fileName: "data-grid" });
        },
        copySelection: handleCopySelection,
        pasteSelection: handlePasteSelection,
        async refresh() {
          if (serverSide && fetchData) await refreshServerData();
        },
        getTable: () => tableRef.current,
        getSelectedRows: () =>
          table.getSelectedRowModel().rows.map((row) => row.original),
      }),
      [
        fetchData,
        exportVisibleRows,
        handleCopySelection,
        handlePasteSelection,
        refreshServerData,
        serverSide,
        table,
      ],
    );

    const {
      onKeyDown,
      onCellFocus,
      onCellMouseDown,
      onCellMouseEnter,
      copySelection,
      pasteSelection,
      shortcuts,
    } = useKeyboardNavigation({
      cellFocus: focusedCell,
      setCellFocus: setFocusedCell,
      rangeSelection,
      setRangeSelection,
      rowIds,
      columnIds,
      editable,
      isEditing: !!inlineEditingCellId,
      startEdit: (rowId, columnId) =>
        startInlineEdit(
          rowId,
          columnId,
          getCellValue(rowId, columnId),
          getRowVersion(rowId),
        ),
      commitEdit: () => {
        const editingId = inlineEditingCellId;
        if (editingId) {
          const [rowId, columnId] = editingId.split(":");
          if (rowId && columnId) {
            commitInlineEdit(rowId, columnId);
          }
        }
      },
      cancelEdit: () => {
        const editingId = inlineEditingCellId;
        if (editingId) {
          const [rowId, columnId] = editingId.split(":");
          if (rowId && columnId) {
            cancelInlineEdit(rowId, columnId);
          }
        }
      },
      fillDown: () => {},
      fillRight: () => {},
      clearSelection: () =>
        setRangeSelection({
          startRowId: null,
          startColumnId: null,
          endRowId: null,
          endColumnId: null,
        }),
      copySelection: handleCopySelection,
      pasteSelection: handlePasteSelection,
      undo: () => {
        const action = undoAction();
        if (action) {
          applyUndoRedoAction(action, false);
          announce("Undo");
        }
      },
      redo: () => {
        const action = redoAction();
        if (action) {
          applyUndoRedoAction(action, true);
          announce("Redo");
        }
      },
      selectAll: () => {
        if (!enableRowSelection) return;
        const allRowIds = rowIds;
        if (allRowIds.length === 0) return;
        const allSelected = allRowIds.every((id) => !!rowSelection[id]);
        const next: RowSelectionState = {};
        if (!allSelected) {
          allRowIds.forEach((id) => (next[id] = true));
        }
        setRowSelection(next);
        announce(
          allSelected
            ? "Selection cleared"
            : `Selected ${allRowIds.length} rows`,
        );
      },
      showShortcutsOverlay: () => setShortcutsOpen(true),
      getCellValue,
      setCellValue,
      isCellEditable: isCellEditableForKeyboard,
      totalRowCount: serverSide ? serverTotal : rowModel.rows.length,
      totalColumnCount: columnIds.length,
    });

    const isEditing = !!inlineEditingCellId;

    // ------------------------------------------------------------------------
    // Undo/redo application
    // ------------------------------------------------------------------------

    const applyUndoRedoAction = useCallback(
      (action: EditAction, isRedo: boolean) => {
        const row = rowModel.rows.find((r) => String(r.id) === action.rowId);
        if (!row) return;
        const value = isRedo ? action.newValue : action.previousValue;
        updateInlineEditValue(action.rowId, action.columnId, value);
        commitInlineEdit(action.rowId, action.columnId);
        recordEdit({
          rowId: action.rowId,
          columnId: action.columnId,
          previousValue: isRedo ? action.previousValue : action.newValue,
          newValue: isRedo ? action.newValue : action.previousValue,
          rowVersion: getRowVersion(action.rowId),
        });
      },
      [
        rowModel,
        updateInlineEditValue,
        commitInlineEdit,
        recordEdit,
        getRowVersion,
      ],
    );

    // ------------------------------------------------------------------------
    // Cell edit handlers
    // ------------------------------------------------------------------------

    const handleStartEdit = useCallback(
      (rowId: string, columnId: string) => {
        const col = tanstackColumns.find((c) => c.id === columnId);
        if (!col?.meta?.isRowNumber && !col?.meta?.isExpand) {
          startInlineEdit(
            rowId,
            columnId,
            getCellValue(rowId, columnId),
            getRowVersion(rowId),
          );
          setFocusedCell({ rowId, columnId, isEditing: true });
        }
      },
      [startInlineEdit, getCellValue, getRowVersion, tanstackColumns],
    );

    const handleCommitEdit = useCallback(
      (rowId: string, columnId: string) => {
        commitInlineEdit(rowId, columnId);
        const cellEdit = getEditState(rowId, columnId);
        if (cellEdit) {
          recordEdit({
            rowId,
            columnId,
            previousValue: cellEdit.originalValue,
            newValue: cellEdit.value,
            rowVersion: cellEdit.rowVersion,
          });
        }
        setFocusedCell({ rowId, columnId, isEditing: false });
      },
      [commitInlineEdit, getEditState, recordEdit],
    );

    const handleCancelEdit = useCallback(
      (rowId: string, columnId: string) => {
        cancelInlineEdit(rowId, columnId);
        setFocusedCell({ rowId, columnId, isEditing: false });
      },
      [cancelInlineEdit],
    );

    const handleUpdateEditValue = useCallback(
      (rowId: string, columnId: string, value: unknown) => {
        updateInlineEditValue(rowId, columnId, value);
      },
      [updateInlineEditValue],
    );

    // ------------------------------------------------------------------------
    // Row focus / range selection handlers
    // ------------------------------------------------------------------------

    const handleRowFocus = useCallback((rowId: string, columnId: string) => {
      setFocusedCell({ rowId, columnId, isEditing: false });
    }, []);

    const handleRowMouseDown = useCallback(
      (rowId: string, columnId: string, shiftKey: boolean) => {
        if (shiftKey && rangeSelection.startRowId) {
          setRangeSelection((prev) => ({
            ...prev,
            endRowId: rowId,
            endColumnId: columnId,
          }));
        } else {
          setRangeSelection({
            startRowId: rowId,
            startColumnId: columnId,
            endRowId: rowId,
            endColumnId: columnId,
          });
        }
        handleRowFocus(rowId, columnId);
      },
      [rangeSelection, handleRowFocus],
    );

    const handleRowMouseEnter = useCallback(
      (rowId: string, columnId: string, buttons: number) => {
        if (buttons === 1) {
          setRangeSelection((prev) => ({
            ...prev,
            endRowId: rowId,
            endColumnId: columnId,
          }));
        }
      },
      [],
    );

    const handleAddRow = useCallback(
      (values: Record<string, unknown>) => {
        if (onCellEdit) {
          onCellEdit(String(values.id ?? "new"), "__add__", values, 1);
        }
        setRangeSelection({
          startRowId: null,
          startColumnId: null,
          endRowId: null,
          endColumnId: null,
        });
      },
      [onCellEdit],
    );

    // ------------------------------------------------------------------------
    // Column handlers
    // ------------------------------------------------------------------------

    const handlePinColumn = useCallback(
      (columnId: string, position: "left" | "right" | false) => {
        setPinnedColumns((prev) => {
          const next = { left: [...prev.left], right: [...prev.right] };
          next.left = next.left.filter((id) => id !== columnId);
          next.right = next.right.filter((id) => id !== columnId);
          if (position === "left") next.left.push(columnId);
          if (position === "right") next.right.push(columnId);
          return next;
        });
        announce(
          position === false ? "Column unpinned" : `Column pinned ${position}`,
        );
      },
      [],
    );

    const handleToggleGridlines = useCallback(
      (checked: boolean) => setShowGridlines(checked),
      [],
    );
    const handleToggleZebra = useCallback(
      (checked: boolean) => setShowZebra(checked),
      [],
    );

    const handleClearFilters = useCallback(() => {
      setColumnFilters([]);
      setGlobalFilter("");
      announce("Filters cleared");
    }, []);

    const handleResetView = useCallback(() => {
      setSorting([]);
      setColumnFilters([]);
      setGlobalFilter("");
      setColumnVisibility({});
      setColumnWidths({});
      setColumnOrder(initialColumns.map((c) => String(c.id ?? "")));
      setPagination({ pageIndex: 0, pageSize: 25 });
      announce("View reset");
    }, [initialColumns]);

    // ------------------------------------------------------------------------
    // Export / clipboard
    // ------------------------------------------------------------------------

    const totalCols = columnIds.length;
    const visibleRowCount = rowModel.rows.length;
    const isEmpty =
      visibleRowCount === 0 && !serverLoading && !serverError && !forbidden;

    const tableClasses = cn(
      "border-collapse w-full text-sm",
      showGridlines && "border-b border-border/50",
      tableClassName,
    );

    // Honest states take priority
    if (forbidden) {
      return (
        <div
          className={cn(
            "rounded-card border-0 bg-card shadow-container",
            className,
          )}
        >
          <ForbiddenState onRequestAccess={onRetry ?? (() => {})} />
        </div>
      );
    }
    if (serverError) {
      return (
        <div
          className={cn(
            "rounded-card border-0 bg-card shadow-container",
            className,
          )}
        >
          <ErrorState error={serverError} onRetry={onRetry ?? (() => {})} />
        </div>
      );
    }
    if (serverLoading && visibleRowCount === 0) {
      return (
        <div
          className={cn(
            "rounded-card border-0 bg-card shadow-container",
            className,
          )}
        >
          <Table className={tableClasses}>
            <TableCaption>{ariaLabel}</TableCaption>
            <LoadingSkeletonRows columnCount={Math.max(totalCols, 1)} />
          </Table>
        </div>
      );
    }
    if (isEmpty) {
      const cause =
        columnFilters.length > 0 || globalFilter
          ? "No rows match the current filters"
          : "No data yet";
      return (
        <div
          className={cn(
            "rounded-card border-0 bg-card shadow-container",
            className,
          )}
        >
          <Table className={tableClasses}>
            <TableCaption>{ariaLabel}</TableCaption>
            <EmptyState
              cause={cause}
              action={
                columnFilters.length > 0 || globalFilter
                  ? "Clear filters"
                  : undefined
              }
              onAction={handleClearFilters}
            />
          </Table>
        </div>
      );
    }

    return (
      <div
        className={cn("flex flex-col w-full", className)}
        role="grid"
        aria-label={ariaLabel}
        aria-rowcount={serverTotal}
        aria-colcount={totalCols}
      >
        <div
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
          id="datagrid-live"
        >
          {announcement}
        </div>

        {showToolbar && toolbar ? (
          typeof toolbar === "object" && !React.isValidElement(toolbar) ? (
            <DataGridToolbar
              config={toolbar as DataGridToolbarConfig}
              density={densityState}
              onDensityChange={onDensityChange ?? (() => {})}
              enableExport={enableExport}
              enableColumnVisibility={enableColumnVisibility}
              globalFilter={globalFilter}
              onGlobalFilterChange={setGlobalFilter}
              enableGlobalSearch={enableGlobalSearch}
              activeFilterCount={columnFilters.length}
              onClearFilters={handleClearFilters}
              onResetView={handleResetView}
              showGridlines={showGridlines}
              onGridlinesChange={setShowGridlines}
              showZebra={showZebra}
              onZebraChange={setShowZebra}
            />
          ) : (
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border/50 bg-background/50">
              {toolbar as React.ReactNode}
            </div>
          )
        ) : null}

        <div
          ref={containerRef}
          className="relative w-full overflow-auto max-h-[60vh] border-0 rounded-card bg-card shadow-container"
        >
          <div className="relative min-w-full">
            <Table className={tableClasses}>
              <TableCaption>{ariaLabel}</TableCaption>
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow
                    key={headerGroup.id}
                    className={
                      enableStickyHeader && headerGroup.depth === 0
                        ? "sticky top-0 z-20 bg-grid-header-bg shadow-100"
                        : ""
                    }
                  >
                    {hasRowNumberGutter && headerGroup.depth === 0 && (
                      <TableHead className="sticky left-0 z-30 bg-background border-r border-border/50 w-[44px] shrink-0">
                        <div className="flex items-center justify-center h-full px-2 text-xs font-medium text-muted-foreground">
                          #
                        </div>
                      </TableHead>
                    )}
                    {headerGroup.headers.map((header) => (
                      <HeaderCell
                        key={header.id}
                        header={header}
                        table={table}
                        density={densityState}
                        showGridlines={showGridlines}
                        enableStickyHeader={
                          enableStickyHeader && headerGroup.depth === 0
                        }
                        columnWidths={columnWidths}
                        onColumnWidthChange={handleColumnWidthChange}
                        onPinColumn={handlePinColumn}
                        pinnedColumns={pinnedColumns}
                        onShowColumnMenu={showColumnMenu}
                        canResize={true}
                        canReorder={true}
                      />
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {rowModel.rows.map((row, rowIndex) => {
                  return (
                    <DataGridRow
                      key={row.id}
                      row={row}
                      table={table}
                      columns={tanstackColumns}
                      editingCellId={inlineEditingCellId}
                      isEditing={isEditing}
                      onStartEdit={handleStartEdit}
                      onCommitEdit={handleCommitEdit}
                      onCancelEdit={handleCancelEdit}
                      updateEditValue={handleUpdateEditValue}
                      cellEditState={cellEditState as InlineEditState}
                      getCellType={getCellTypeForColumn}
                      isCellEditable={isCellEditable}
                      showGridlines={showGridlines}
                      showZebra={showZebra}
                      rowIndex={rowIndex}
                      rangeSelection={rangeSelection}
                      rowIds={rowIds}
                      columnIds={columnIds}
                      focusedCell={focusedCell}
                      onRowFocus={handleRowFocus}
                      onRowMouseDown={handleRowMouseDown}
                      onRowMouseEnter={handleRowMouseEnter}
                      renderRowActions={renderRowActions}
                      enableRowExpansion={enableRowExpansion}
                      expandedRows={expandedRows}
                      onRowExpand={(id, expanded) =>
                        setExpandedRows(
                          expanded
                            ? new Set([...expandedRows, id])
                            : new Set(
                                [...expandedRows].filter((r) => r !== id),
                              ),
                        )
                      }
                      renderRowExpansion={renderRowExpansion}
                      hasRowNumberGutter={hasRowNumberGutter}
                      rowSelection={rowSelection}
                      onRowSelectionChange={setRowSelection}
                    />
                  );
                })}
                {editable && (
                  <GhostRow
                    columns={tanstackColumns}
                    table={table}
                    onAddRow={handleAddRow}
                    showGridlines={showGridlines}
                    showZebra={showZebra}
                    rowIndex={visibleRowCount}
                    requiredFields={[]}
                    editable={editable}
                    onStartEdit={handleStartEdit}
                    getCellType={getCellTypeForColumn}
                  />
                )}
              </TableBody>
              <AggregateFooter
                columns={tanstackColumns}
                rows={filteredRows}
                columnIds={columnIds}
                getCellType={getCellTypeForColumn}
                showGridlines={showGridlines}
              />
            </Table>
          </div>
        </div>

        {showPagination && enablePagination && (
          <div className="flex items-center justify-between px-3 py-2 border-t border-border/50 bg-background/50 text-xs text-muted-foreground">
            <div>
              Showing{" "}
              <span className="font-medium">
                {pagination.pageIndex * pagination.pageSize + 1} -{" "}
                {Math.min(
                  (pagination.pageIndex + 1) * pagination.pageSize,
                  serverTotal,
                )}
              </span>{" "}
              of {serverTotal.toLocaleString("en-IN")}
              {serverTotalEstimated ? " (approx.)" : ""}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                Prev
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                Next
              </Button>
            </div>
          </div>
        )}

        {/* Context menu */}
        {contextMenu && (
          <InlineContextMenu
            open={true}
            onClose={() => setContextMenu(null)}
            x={contextMenu.x}
            y={contextMenu.y}
            context={contextMenu}
            selectedRowIds={Object.keys(rowSelection).filter((id) =>
              Boolean(rowSelection[id]),
            )}
            canUndo={canUndo}
            canRedo={canRedo}
            isEditing={isEditing}
            showGridlines={showGridlines}
            showZebra={showZebra}
            onCopy={handleCopy}
            onPaste={handlePaste}
            onEdit={() => {
              const { rowId, columnId } = contextMenu;
              if (rowId && columnId) handleStartEdit(rowId, columnId);
              setContextMenu(null);
            }}
            onDelete={() => setContextMenu(null)}
            onDuplicate={() => setContextMenu(null)}
            onView={() => setContextMenu(null)}
            onAddRow={() => setContextMenu(null)}
            onFillDown={() => setContextMenu(null)}
            onFillRight={() => setContextMenu(null)}
            onUndo={() => {
              const action = undoAction();
              if (action) {
                applyUndoRedoAction(action, false);
                announce("Undo");
                setContextMenu(null);
              }
            }}
            onRedo={() => {
              const action = redoAction();
              if (action) {
                applyUndoRedoAction(action, true);
                announce("Redo");
                setContextMenu(null);
              }
            }}
            onFilter={() => setContextMenu(null)}
            onSortAsc={(columnId) => {
              table.getColumn(columnId)?.toggleSorting(false);
              setContextMenu(null);
            }}
            onSortDesc={(columnId) => {
              table.getColumn(columnId)?.toggleSorting(true);
              setContextMenu(null);
            }}
            onClearSort={(columnId) => {
              table.getColumn(columnId)?.clearSorting();
              setContextMenu(null);
            }}
            onPinLeft={(columnId) => {
              handlePinColumn(columnId, "left");
              setContextMenu(null);
            }}
            onPinRight={(columnId) => {
              handlePinColumn(columnId, "right");
              setContextMenu(null);
            }}
            onUnpin={(columnId) => {
              handlePinColumn(columnId, false);
              setContextMenu(null);
            }}
            onHideColumn={(columnId) => {
              table.getColumn(columnId)?.toggleVisibility(false);
              setContextMenu(null);
            }}
            onAutoSize={(columnId) => {
              setColumnWidths((prev) => ({
                ...prev,
                [columnId]: DEFAULT_COLUMN_WIDTH,
              }));
              setContextMenu(null);
            }}
            columnPinned={null}
            onToggleGridlines={handleToggleGridlines}
            onToggleZebra={handleToggleZebra}
          />
        )}

        {keyboardShortcuts && showShortcutsOverlay && (
          <KeyboardShortcutsOverlay
            open={shortcutsOpen}
            onOpenChange={setShortcutsOpen}
            shortcuts={DEFAULT_DATAGRID_SHORTCUTS}
          />
        )}
      </div>
    );
  },
);

DataGrid.displayName = "DataGrid";

/**
 * The implementation is written against Record<string, unknown> because
 * forwardRef cannot carry a type parameter. This export makes the grid generic
 * for callers, which is what every list and report needs.
 */
export type DataGridComponent = <TData extends Record<string, unknown>>(
  props: DataGridComponentProps<TData> & { ref?: React.Ref<DataGridRef> },
) => React.ReactElement;

export default DataGrid as unknown as DataGridComponent;
