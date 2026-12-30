"use client";
"use no memo";

/**
 * Unified Coridawn DataGrid Engine
 *
 * Single canonical, prop-driven DataGrid built on TanStack Table v9 + TanStack Virtual.
 * Supports 60fps CSS-variable column resizing, multi-column sticky pinning, drag-and-drop
 * column reordering, structured filter builder, saved views, collapsible row grouping,
 * interactive Indian-formatted footer aggregates, SWR query caching with BroadcastChannel
 * invalidation, entity reference jump links, row virtualization, and opt-in spreadsheet
 * keyboard navigation + inline editing.
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  flexRender,
  useTable,
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnPinningState,
  type ColumnSizingState,
  type ColumnVisibilityState,
  type ExpandedState,
  type GroupingState,
  type PaginationState,
  type Row,
  type RowData,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";

interface ColumnResizingSlice {
  startOffset: number | null;
  startSize: number | null;
  deltaOffset: number | null;
  deltaPercentage: number | null;
  isResizingColumn: false | string;
  columnSizingStart: Array<[string, number]>;
}
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { ColumnTypeIcon } from "@coridawn/ui/components/ui/column-type-icon";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  EditIcon,
  ExpandCellIcon,
  FilterIcon,
  LoaderIcon,
  LockIcon,
  PlusIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  unifiedDataGridFeatures,
  type UnifiedTableFeatures,
  type UnifiedTableInstance,
} from "../data-grid/features";
import {
  DEFAULT_DATAGRID_SHORTCUTS,
  KeyboardShortcutsOverlay,
} from "../data-grid/components/KeyboardShortcutsOverlay";
import { EntityReferenceCell } from "../data-grid/components/EntityReferenceCell";
import { useEntityRouteResolver } from "../data-grid/components/EntityRouteContext";
import {
  UnifiedDataGridToolbar,
  buildManagedColumnItems,
} from "../data-grid/components/DataGridToolbar";
import {
  AggregateFooter,
  formatIndianDecimal,
} from "../data-grid/components/AggregateFooter";
import {
  DEFAULT_LOADING_ROWS,
  DEFAULT_PAGE_SIZE,
  DEFAULT_PAGE_SIZE_OPTIONS,
  DEFAULT_ROW_HEIGHT,
  type AggregateFunction,
  type CellEditorProps,
  type CellFocusState,
  type CellRendererProps,
  type CellType,
  type DataGridColumnDef,
  type DataGridFeatures,
  type DataGridProps,
  type DataGridRef,
  type DataGridToolbarConfig,
  type FilterClause,
  type GridQuery,
  type GridResult,
  type RangeSelectionState,
  type SavedGridView,
  type TableDensity,
} from "../data-grid/types";
import { applyFilters } from "../data-grid/filter-utils";
import { copyAsTsv } from "../data-grid/export";
import { exportToCsv, exportToXlsx } from "../data-grid/utils/export";
import {
  getCellEditor,
  getCellRenderer,
  getCellTypeFromDataType,
} from "../data-grid/cell-types";
import { useVirtualization } from "../data-grid/hooks/useVirtualization";
import {
  rangeSelectionUtils,
  useKeyboardNavigation,
} from "../data-grid/hooks/useKeyboardNavigation";
import { useInlineEdit } from "../data-grid/hooks/useInlineEdit";
import { useUndoRedo, type EditAction } from "../data-grid/hooks/useUndoRedo";
import { useServerSide } from "../data-grid/hooks/useServerSide";
import { useGridQueryCache } from "../data-grid/hooks/useGridQueryCache";

const DEFAULT_COLUMN_WIDTH = 176;
const MIN_COLUMN_WIDTH = 72;
const MAX_COLUMN_WIDTH = 520;
const VIRTUALIZE_AUTO_THRESHOLD = 80;

const DEFAULT_FEATURES: Required<DataGridFeatures> = {
  sorting: true,
  multiSort: true,
  columnResizing: true,
  columnPinning: true,
  columnReordering: true,
  columnVisibility: true,
  stickyHeader: true,
  densityControl: true,
  gridlinesToggle: false,
  zebraToggle: false,
  fullscreen: false,
  globalSearch: true,
  columnFilters: true,
  filterBuilder: true,
  savedViews: false,
  grouping: false,
  rowSelection: false,
  rowNumbers: true,
  rowExpansion: false,
  bulkActions: false,
  inlineEdit: false,
  spreadsheetNav: false,
  undoRedo: false,
  ghostAddRow: false,
  footerAggregates: false,
  pagination: true,
  virtualize: "auto",
  export: false,
  contextMenu: true,
  shortcutsOverlay: false,
  mobileCardView: true,
};

export function getPinnedColumnStyles<TData extends object>(
  column: Column<UnifiedTableFeatures, TData, unknown>,
  isScrolledLeft: boolean,
  isScrolledRight: boolean,
  isHeader = false,
): {
  style: React.CSSProperties;
  edgeClass?: string;
  pinnedSide?: "left" | "right";
} {
  const pinned = column.getIsPinned();
  const widthVar = `calc(var(--col-${column.id}-size) * 1px)`;
  if (!pinned) {
    return {
      style: { width: widthVar },
    };
  }

  const isStart = pinned === "start";
  const isLastLeftPinned = isStart && column.getIsLastColumn("start");
  const isFirstRightPinned = !isStart && column.getIsFirstColumn("end");

  return {
    pinnedSide: isStart ? "left" : "right",
    style: {
      width: widthVar,
      position: "sticky",
      left: isStart ? `${column.getStart("start")}px` : undefined,
      right: !isStart ? `${column.getAfter("end")}px` : undefined,
      zIndex: isHeader ? 30 : 15,
    },
    edgeClass:
      isLastLeftPinned && isScrolledLeft
        ? "cd-grid-pinned-left-edge"
        : isFirstRightPinned && isScrolledRight
          ? "cd-grid-pinned-right-edge"
          : undefined,
  };
}

interface PersistedViewState {
  columnSizing?: ColumnSizingState;
  columnPinning?: ColumnPinningState;
  columnOrder?: string[];
  columnVisibility?: ColumnVisibilityState;
  density?: TableDensity;
}

const VIEW_STORAGE_PREFIX = "cd-grid-view-v2:";

function readPersistedView(key?: string): PersistedViewState | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${VIEW_STORAGE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as PersistedViewState) : null;
  } catch {
    return null;
  }
}

function resolveColId<TData extends RowData>(
  col: DataGridColumnDef<TData>,
  index: number,
): string {
  return String(col.id ?? col.accessorKey ?? `col-${index}`);
}

function getRowFieldValue(
  row: Record<string, unknown>,
  colId: string,
): unknown {
  if (colId in row) return row[colId];
  return undefined;
}

function getDefaultColumnSizing<TData extends RowData>(
  col: DataGridColumnDef<TData>,
): { size: number; minSize: number } {
  const dataType = col.dataType ?? col.meta?.dataType;
  switch (dataType) {
    case "status":
    case "boolean":
    case "enum":
      return { size: 110, minSize: 80 };
    case "currency":
    case "number":
    case "quantity":
    case "percent":
    case "gstRate":
      return { size: 136, minSize: 112 };
    case "date":
    case "dateTime":
      return { size: 120, minSize: 96 };
    case "text":
    case "party":
      return { size: 240, minSize: 160 };
    default:
      return { size: DEFAULT_COLUMN_WIDTH, minSize: MIN_COLUMN_WIDTH };
  }
}

function normalizeColumnPinning(
  pinning: ColumnPinningState,
  leadingUtilityIds: string[],
  hasActions: boolean,
): ColumnPinningState {
  const rawStart = pinning.start ?? [];
  const rawEnd = pinning.end ?? [];
  const utilitySet = new Set(leadingUtilityIds);
  const userStart = rawStart.filter(
    (id) => !utilitySet.has(id) && id !== "actions",
  );
  const start =
    userStart.length > 0
      ? [...leadingUtilityIds, ...userStart]
      : rawStart.filter((id) => utilitySet.has(id));
  const end = rawEnd.filter((id) => !utilitySet.has(id));
  if (hasActions && !end.includes("actions")) {
    // Keep right-pinned actions only if user/default pinned it or other end pins exist
    if (rawEnd.length > 0) end.push("actions");
  }
  return { start, end };
}

function normalizeColumnOrder(
  persistedOrder: string[] | undefined,
  defaultOrder: string[],
  leadingUtilityIds: string[],
): string[] {
  if (!persistedOrder || persistedOrder.length === 0) return defaultOrder;
  const validSet = new Set(defaultOrder);
  const leadingSet = new Set(leadingUtilityIds);
  const middle = persistedOrder.filter(
    (id) => validSet.has(id) && !leadingSet.has(id) && id !== "actions",
  );
  for (const id of defaultOrder) {
    if (!leadingSet.has(id) && id !== "actions" && !middle.includes(id)) {
      middle.push(id);
    }
  }
  const hasActions = defaultOrder.includes("actions");
  return [...leadingUtilityIds, ...middle, ...(hasActions ? ["actions"] : [])];
}

// ============================================================================
// Context Menu (positioned popover anchored to pointer)
// ============================================================================

interface ContextMenuState {
  x: number;
  y: number;
  columnId?: string;
  columnLabel?: string;
  rowId?: string;
}

function GridContextMenu({
  menu,
  onClose,
  features,
  canUndo,
  canRedo,
  columnPinned,
  showGridlines,
  showZebra,
  onSortAsc,
  onSortDesc,
  onClearSort,
  onFilterColumn,
  onPinLeft,
  onPinRight,
  onUnpin,
  onAutoSize,
  onHideColumn,
  onCopy,
  onPaste,
  onFillDown,
  onFillRight,
  onUndo,
  onRedo,
  onToggleGridlines,
  onToggleZebra,
}: {
  menu: ContextMenuState;
  onClose: () => void;
  features: Required<DataGridFeatures>;
  canUndo: boolean;
  canRedo: boolean;
  columnPinned: "start" | "end" | false;
  showGridlines: boolean;
  showZebra: boolean;
  onSortAsc: (colId: string) => void;
  onSortDesc: (colId: string) => void;
  onClearSort: (colId: string) => void;
  onFilterColumn: (colId: string) => void;
  onPinLeft: (colId: string) => void;
  onPinRight: (colId: string) => void;
  onUnpin: (colId: string) => void;
  onAutoSize: (colId: string) => void;
  onHideColumn: (colId: string) => void;
  onCopy: () => void;
  onPaste: () => void;
  onFillDown: () => void;
  onFillRight: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleGridlines: (next: boolean) => void;
  onToggleZebra: (next: boolean) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: menu.x,
    top: menu.y,
  });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const margin = 8;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    const left = Math.min(Math.max(margin, menu.x), maxLeft);
    const top = Math.min(Math.max(margin, menu.y), maxTop);
    setCoords((prev) =>
      prev.left === left && prev.top === top ? prev : { left, top },
    );
  }, [menu.x, menu.y]);

  useEffect(() => {
    const closeOnOutside = () => onClose();
    const closeOnEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", closeOnOutside);
    window.addEventListener("keydown", closeOnEsc);
    window.addEventListener("scroll", closeOnOutside, true);
    window.addEventListener("resize", closeOnOutside);
    return () => {
      window.removeEventListener("mousedown", closeOnOutside);
      window.removeEventListener("keydown", closeOnEsc);
      window.removeEventListener("scroll", closeOnOutside, true);
      window.removeEventListener("resize", closeOnOutside);
    };
  }, [onClose]);

  const colId = menu.columnId;

  const content = (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Grid actions"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ left: coords.left, top: coords.top }}
      className="fixed z-50 flex min-w-52 flex-col gap-0.5 rounded-popover bg-popover p-1.5 text-sm text-popover-foreground shadow-popover outline-none"
    >
      {colId && (
        <>
          <div
            role="presentation"
            className="px-2 py-1 text-xs font-medium text-muted-foreground"
          >
            {menu.columnLabel ?? colId}
          </div>
          {features.sorting && (
            <>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onSortAsc(colId);
                  onClose();
                }}
              >
                Sort ascending
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onSortDesc(colId);
                  onClose();
                }}
              >
                Sort descending
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onClearSort(colId);
                  onClose();
                }}
              >
                Clear sort
              </Button>
            </>
          )}
          {features.filterBuilder && (
            <Button
              type="button"
              role="menuitem"
              size="sm"
              variant="tertiary"
              className="w-full justify-start"
              onClick={() => {
                onFilterColumn(colId);
                onClose();
              }}
            >
              Filter this column
            </Button>
          )}
          {features.columnPinning && (
            <>
              <div role="separator" className="my-0.5 h-px bg-grid-border" />
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                disabled={columnPinned === "start"}
                className="w-full justify-start"
                onClick={() => {
                  onPinLeft(colId);
                  onClose();
                }}
              >
                Pin left
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                disabled={columnPinned === "end"}
                className="w-full justify-start"
                onClick={() => {
                  onPinRight(colId);
                  onClose();
                }}
              >
                Pin right
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                disabled={!columnPinned}
                className="w-full justify-start"
                onClick={() => {
                  onUnpin(colId);
                  onClose();
                }}
              >
                Unpin column
              </Button>
            </>
          )}
          <div role="separator" className="my-0.5 h-px bg-grid-border" />
          <Button
            type="button"
            role="menuitem"
            size="sm"
            variant="tertiary"
            className="w-full justify-start"
            onClick={() => {
              onAutoSize(colId);
              onClose();
            }}
          >
            Auto-size column
          </Button>
          {features.columnVisibility && (
            <Button
              type="button"
              role="menuitem"
              size="sm"
              variant="tertiary"
              className="w-full justify-start"
              onClick={() => {
                onHideColumn(colId);
                onClose();
              }}
            >
              Hide column
            </Button>
          )}
        </>
      )}

      {(features.spreadsheetNav || features.inlineEdit) && (
        <>
          <div role="separator" className="my-0.5 h-px bg-grid-border" />
          <Button
            type="button"
            role="menuitem"
            size="sm"
            variant="tertiary"
            className="w-full justify-start"
            onClick={() => {
              onCopy();
              onClose();
            }}
          >
            Copy TSV
          </Button>
          {features.inlineEdit && (
            <>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onPaste();
                  onClose();
                }}
              >
                Paste
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onFillDown();
                  onClose();
                }}
              >
                Fill down (Ctrl+D)
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                className="w-full justify-start"
                onClick={() => {
                  onFillRight();
                  onClose();
                }}
              >
                Fill right (Ctrl+R)
              </Button>
            </>
          )}
          {features.undoRedo && (
            <>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                disabled={!canUndo}
                className="w-full justify-start"
                onClick={() => {
                  onUndo();
                  onClose();
                }}
              >
                Undo
              </Button>
              <Button
                type="button"
                role="menuitem"
                size="sm"
                variant="tertiary"
                disabled={!canRedo}
                className="w-full justify-start"
                onClick={() => {
                  onRedo();
                  onClose();
                }}
              >
                Redo
              </Button>
            </>
          )}
        </>
      )}

      {(features.gridlinesToggle || features.zebraToggle) && (
        <>
          <div role="separator" className="my-0.5 h-px bg-grid-border" />
          {features.gridlinesToggle && (
            <Button
              type="button"
              role="menuitem"
              size="sm"
              variant="tertiary"
              className="w-full justify-start"
              onClick={() => {
                onToggleGridlines(!showGridlines);
                onClose();
              }}
            >
              {showGridlines ? "Hide gridlines" : "Show gridlines"}
            </Button>
          )}
          {features.zebraToggle && (
            <Button
              type="button"
              role="menuitem"
              size="sm"
              variant="tertiary"
              className="w-full justify-start"
              onClick={() => {
                onToggleZebra(!showZebra);
                onClose();
              }}
            >
              {showZebra ? "Disable zebra striping" : "Enable zebra striping"}
            </Button>
          )}
        </>
      )}
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(content, document.body)
    : content;
}

// ============================================================================
// Ghost Add Row (pinned-safe)
// ============================================================================

function GhostAddRow({
  table,
  requiredFields,
  editable,
  showGridlines,
  isScrolledLeft,
  isScrolledRight,
  onAddRow,
}: {
  table: UnifiedTableInstance<Record<string, unknown>>;
  requiredFields: string[];
  editable: boolean;
  showGridlines: boolean;
  isScrolledLeft: boolean;
  isScrolledRight: boolean;
  onAddRow: (values: Record<string, unknown>) => void | Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const rawVisibleLeaves = table.getVisibleLeafColumns();
  const visibleLeaves = [
    ...rawVisibleLeaves.filter((c) => c.getIsPinned() === "start"),
    ...rawVisibleLeaves.filter((c) => !c.getIsPinned()),
    ...rawVisibleLeaves.filter((c) => c.getIsPinned() === "end"),
  ];
  const hasExplicitEditable = visibleLeaves.some((col) => {
    const def = col.columnDef as unknown as DataGridColumnDef<
      Record<string, unknown>
    >;
    return def.editable === true || def.meta?.editable === true;
  });

  const handleCommit = async () => {
    const nextErrors: Record<string, string> = {};
    let valid = true;
    for (const col of visibleLeaves) {
      const def = col.columnDef as unknown as DataGridColumnDef<
        Record<string, unknown>
      >;
      if (
        col.id === "__select" ||
        col.id === "__row_number" ||
        col.id === "__expand" ||
        col.id === "actions" ||
        col.id === "__actions"
      ) {
        continue;
      }
      const isColEditable = hasExplicitEditable
        ? def.editable === true || def.meta?.editable === true
        : def.editable !== false && def.meta?.editable !== false;
      if (!isColEditable) continue;
      const val = values[col.id];
      if (
        requiredFields.includes(col.id) &&
        (val === null || val === undefined || String(val).trim() === "")
      ) {
        nextErrors[col.id] = "Required";
        valid = false;
      }
      const validateFn = def.meta?.validateEdit ?? def.validateEdit;
      if (validateFn) {
        const err = validateFn(val, values);
        if (err) {
          nextErrors[col.id] = err;
          valid = false;
        }
      }
    }
    setErrors(nextErrors);
    if (!valid) return;
    await onAddRow(values);
    setValues({});
    setErrors({});
  };

  return (
    <tr
      aria-label="Add new row"
      className="border-t border-grid-border bg-surface-secondary/50"
    >
      {visibleLeaves.map((col, idx) => {
        const def = col.columnDef as unknown as DataGridColumnDef<
          Record<string, unknown>
        >;
        const pinned = getPinnedColumnStyles(
          col,
          isScrolledLeft,
          isScrolledRight,
        );
        const isActionCol = col.id === "actions" || col.id === "__actions";
        const isUtility =
          col.id === "__select" ||
          col.id === "__row_number" ||
          col.id === "__expand";
        const canEdit =
          editable &&
          !isUtility &&
          !isActionCol &&
          (hasExplicitEditable
            ? def.editable === true || def.meta?.editable === true
            : def.editable !== false && def.meta?.editable !== false);
        const err = errors[col.id];
        const isRequired = requiredFields.includes(col.id);

        return (
          <td
            key={col.id}
            data-pinned={pinned.pinnedSide || undefined}
            style={pinned.style}
            className={cn(
              "px-3 py-1.5 text-sm align-middle",
              pinned.pinnedSide && "bg-card",
              showGridlines && "border-e border-grid-border last:border-e-0",
              pinned.edgeClass,
            )}
          >
            {isActionCol ? (
              <div className="flex items-center justify-end gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="primary"
                  aria-label="Add row"
                  disabled={!editable}
                  onClick={() => void handleCommit()}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label="Clear draft row"
                  onClick={() => {
                    setValues({});
                    setErrors({});
                  }}
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ) : isUtility ? (
              idx === 0 ? (
                <PlusIcon
                  className="mx-auto size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : null
            ) : canEdit ? (
              <div className="flex min-w-0 w-full flex-col gap-0.5">
                <Input
                  size="sm"
                  className="w-full min-w-0"
                  value={String(values[col.id] ?? "")}
                  aria-invalid={Boolean(err) || undefined}
                  placeholder={
                    isRequired
                      ? `${def.label ?? col.id} *`
                      : `Add ${def.label ?? col.id}...`
                  }
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setValues((prev) => ({ ...prev, [col.id]: nextVal }));
                    setErrors((prev) => {
                      if (!prev[col.id]) return prev;
                      const copy = { ...prev };
                      delete copy[col.id];
                      return copy;
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCommit();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setValues({});
                      setErrors({});
                    }
                  }}
                />
                {err && <span className="text-xs text-destructive">{err}</span>}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

// ============================================================================
// Main Unified DataGrid Component
// ============================================================================

const DataGridImpl = forwardRef<
  DataGridRef<Record<string, unknown>>,
  DataGridProps<Record<string, unknown>>
>(function DataGrid(
  {
    data: propData = [],
    columns: initialColumns = [],
    features: featuresProp,
    cache,
    embedded: embeddedProp,
    viewStorageKey,
    getRowId: getRowIdProp,
    onRowClick,
    savedViews: savedViewsProp,
    headerTabs,
    activeViewId: controlledActiveViewId,
    onActiveViewChange,
    onSaveView,
    groupBy: controlledGroupBy,
    onGroupByChange,
    bulkActions,
    onAddRow,
    requiredFields = [],
    rowFilter,
    filterClauses: controlledFilterClauses,
    onFilterClausesChange,
    loading = false,
    loadingRows = DEFAULT_LOADING_ROWS,
    error = null,
    onRetry,
    forbidden = false,
    offline = false,
    enableRowSelection,
    rowSelection: externalRowSelection,
    onRowSelectionChange,
    enableMultiSort,
    maxMultiSortColCount = 3,
    initialSorting,
    enablePagination,
    manualPagination = false,
    rowCount,
    initialPagination,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    enableGlobalSearch,
    enableColumnFilters,
    enableColumnVisibility,
    enableExport,
    exportFileName = "data-grid",
    density: densityProp,
    onDensityChange,
    emptyContent,
    emptyTitle = "No records found",
    emptyDescription = "Records will appear here once added.",
    emptyActionLabel,
    onEmptyAction,
    enableStickyHeader,
    showPagination = true,
    showToolbar = true,
    renderRowActions,
    renderBulkActions,
    className,
    tableClassName,
    ariaLabel = "Data grid",
    virtualized,
    rowHeight = DEFAULT_ROW_HEIGHT,
    columnVirtualized = false,
    editable,
    rowVersionField = "version",
    onCellEdit,
    renderRowExpansion,
    enableRowExpansion,
    keyboardShortcuts = true,
    showShortcutsOverlay,
    toolbar,
    toolbarExtra,
    serverSide = false,
    fetchData,
  },
  ref,
) {
  const isEmbedded = Boolean(embeddedProp);
  const entityRoutes = useEntityRouteResolver();

  const features = useMemo<Required<DataGridFeatures>>(
    () => ({
      ...DEFAULT_FEATURES,
      ...featuresProp,
      ...(enableRowSelection !== undefined &&
      featuresProp?.rowSelection === undefined
        ? { rowSelection: enableRowSelection }
        : {}),
      ...(enableMultiSort !== undefined && featuresProp?.multiSort === undefined
        ? { multiSort: enableMultiSort }
        : {}),
      ...(enablePagination !== undefined &&
      featuresProp?.pagination === undefined
        ? { pagination: enablePagination }
        : {}),
      ...(enableGlobalSearch !== undefined &&
      featuresProp?.globalSearch === undefined
        ? { globalSearch: enableGlobalSearch }
        : {}),
      ...(enableColumnFilters !== undefined &&
      featuresProp?.columnFilters === undefined
        ? { columnFilters: enableColumnFilters }
        : {}),
      ...(enableColumnVisibility !== undefined &&
      featuresProp?.columnVisibility === undefined
        ? { columnVisibility: enableColumnVisibility }
        : {}),
      ...(enableExport !== undefined && featuresProp?.export === undefined
        ? { export: enableExport }
        : {}),
      ...(enableStickyHeader !== undefined &&
      featuresProp?.stickyHeader === undefined
        ? { stickyHeader: enableStickyHeader }
        : {}),
      ...(virtualized !== undefined && featuresProp?.virtualize === undefined
        ? { virtualize: virtualized }
        : {}),
      ...(editable !== undefined && featuresProp?.inlineEdit === undefined
        ? { inlineEdit: editable }
        : {}),
      ...(enableRowExpansion !== undefined &&
      featuresProp?.rowExpansion === undefined
        ? { rowExpansion: enableRowExpansion }
        : {}),
      ...(showShortcutsOverlay !== undefined &&
      featuresProp?.shortcutsOverlay === undefined
        ? { shortcutsOverlay: showShortcutsOverlay }
        : {}),
    }),
    [
      featuresProp,
      enableRowSelection,
      enableMultiSort,
      enablePagination,
      enableGlobalSearch,
      enableColumnFilters,
      enableColumnVisibility,
      enableExport,
      enableStickyHeader,
      virtualized,
      editable,
      enableRowExpansion,
      showShortcutsOverlay,
    ],
  );

  // --------------------------------------------------------------------------
  // Persisted view hydration (post-mount to keep SSR and initial CSR identical)
  // --------------------------------------------------------------------------
  const hydratedViewKeyRef = useRef<string | null>(null);

  const leadingUtilityIds = useMemo<string[]>(() => {
    const ids: string[] = [];
    if (features.rowNumbers || features.rowSelection) ids.push("__row_number");
    if (features.rowExpansion && renderRowExpansion) ids.push("__expand");
    return ids;
  }, [
    features.rowNumbers,
    features.rowSelection,
    features.rowExpansion,
    renderRowExpansion,
  ]);

  const hasActionsColumn = useMemo(
    () =>
      Boolean(renderRowActions) ||
      initialColumns.some((c, i) => resolveColId(c, i) === "actions"),
    [renderRowActions, initialColumns],
  );

  const defaultPinning = useMemo<ColumnPinningState>(() => {
    const start: string[] = [];
    const end: string[] = [];
    initialColumns.forEach((col, i) => {
      const id = resolveColId(col, i);
      const pin = col.pin ?? col.meta?.pinned;
      if (pin === "left" || pin === "start") start.push(id);
      if (pin === "right" || pin === "end") end.push(id);
    });
    if (renderRowActions && !end.includes("actions")) {
      end.push("actions");
    }
    return normalizeColumnPinning(
      { start, end },
      leadingUtilityIds,
      hasActionsColumn,
    );
  }, [initialColumns, leadingUtilityIds, renderRowActions, hasActionsColumn]);

  const defaultVisibility = useMemo<ColumnVisibilityState>(() => {
    const vis: ColumnVisibilityState = {};
    initialColumns.forEach((col, i) => {
      if (col.hiddenByDefault) {
        vis[resolveColId(col, i)] = false;
      }
    });
    return vis;
  }, [initialColumns]);

  const defaultOrder = useMemo<string[]>(() => {
    const ids = initialColumns.map((c, i) => resolveColId(c, i));
    if (features.rowNumbers || features.rowSelection)
      ids.unshift("__row_number");
    if (features.rowExpansion && renderRowExpansion) ids.unshift("__expand");
    if (renderRowActions) ids.push("actions");
    return ids;
  }, [
    initialColumns,
    features.rowSelection,
    features.rowNumbers,
    features.rowExpansion,
    renderRowExpansion,
    renderRowActions,
  ]);

  const [sorting, setSorting] = useState<SortingState>(initialSorting ?? []);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [internalFilterClauses, setInternalFilterClauses] = useState<
    FilterClause[]
  >([]);
  const filterClauses = controlledFilterClauses ?? internalFilterClauses;
  const setFilterClauses = useCallback(
    (next: FilterClause[]) => {
      if (onFilterClausesChange) onFilterClausesChange(next);
      else setInternalFilterClauses(next);
    },
    [onFilterClausesChange],
  );

  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>(() => defaultVisibility);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const [columnResizing, setColumnResizing] = useState<ColumnResizingSlice>({
    startOffset: null,
    startSize: null,
    deltaOffset: null,
    deltaPercentage: null,
    isResizingColumn: false,
    columnSizingStart: [],
  });
  const [columnOrder, setColumnOrder] = useState<string[]>(() =>
    normalizeColumnOrder(undefined, defaultOrder, leadingUtilityIds),
  );
  const [columnPinning, setColumnPinning] = useState<ColumnPinningState>(
    () => defaultPinning,
  );
  const [internalRowSelection, setInternalRowSelection] =
    useState<RowSelectionState>({});
  const rowSelection = externalRowSelection ?? internalRowSelection;
  const setRowSelection = useCallback(
    (
      updater:
        RowSelectionState | ((prev: RowSelectionState) => RowSelectionState),
    ) => {
      const next =
        typeof updater === "function" ? updater(rowSelection) : updater;
      const cleaned: RowSelectionState = {};
      for (const [k, v] of Object.entries(next)) {
        if (v) cleaned[k] = true;
      }
      if (onRowSelectionChange) onRowSelectionChange(cleaned);
      else setInternalRowSelection(cleaned);
    },
    [onRowSelectionChange, rowSelection],
  );

  const [pagination, setPagination] = useState<PaginationState>(
    initialPagination ?? { pageIndex: 0, pageSize: DEFAULT_PAGE_SIZE },
  );
  const [internalGroupBy, setInternalGroupBy] = useState<GroupingState>(
    controlledGroupBy ?? [],
  );
  const groupBy = controlledGroupBy ?? internalGroupBy;
  const setGroupBy = useCallback(
    (next: GroupingState) => {
      if (onGroupByChange) onGroupByChange(next);
      else setInternalGroupBy(next);
    },
    [onGroupByChange],
  );
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [densityState, setDensityState] = useState<TableDensity>(
    densityProp ?? "comfortable",
  );
  useEffect(() => {
    if (densityProp) setDensityState(densityProp);
  }, [densityProp]);

  useEffect(() => {
    if (!viewStorageKey) {
      hydratedViewKeyRef.current = null;
      return;
    }
    const persisted = readPersistedView(viewStorageKey);
    if (persisted) {
      if (persisted.columnVisibility) {
        setColumnVisibility(persisted.columnVisibility);
      }
      if (persisted.columnSizing) {
        setColumnSizing(persisted.columnSizing);
      }
      if (persisted.columnOrder) {
        setColumnOrder(
          normalizeColumnOrder(
            persisted.columnOrder,
            defaultOrder,
            leadingUtilityIds,
          ),
        );
      }
      if (persisted.columnPinning) {
        setColumnPinning(
          normalizeColumnPinning(
            persisted.columnPinning,
            leadingUtilityIds,
            hasActionsColumn,
          ),
        );
      }
      if (!densityProp && persisted.density) {
        setDensityState(persisted.density);
      }
    }
    hydratedViewKeyRef.current = viewStorageKey;
  }, [
    viewStorageKey,
    defaultOrder,
    leadingUtilityIds,
    hasActionsColumn,
    densityProp,
  ]);

  const handleDensityChange = useCallback(
    (next: TableDensity) => {
      setDensityState(next);
      onDensityChange?.(next);
    },
    [onDensityChange],
  );

  const [showGridlines, setShowGridlines] = useState(true);
  const [showZebra, setShowZebra] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [aggregateOverrides, setAggregateOverrides] = useState<
    Record<string, AggregateFunction>
  >({});
  const [localSavedViews, setLocalSavedViews] = useState<SavedGridView[]>(
    () => savedViewsProp ?? [],
  );
  useEffect(() => {
    if (savedViewsProp) setLocalSavedViews(savedViewsProp);
  }, [savedViewsProp]);
  const [internalActiveViewId, setInternalActiveViewId] = useState<string>(
    () => controlledActiveViewId ?? savedViewsProp?.[0]?.id ?? "all",
  );
  const activeViewId = controlledActiveViewId ?? internalActiveViewId;

  const [focusedCell, setFocusedCell] = useState<CellFocusState>({
    rowId: null,
    columnId: null,
    isEditing: false,
  });
  const [expandedCell, setExpandedCell] = useState<{
    rowId: string;
    columnId: string;
    label: string;
    value: string;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const toolbarSearchRef = useRef<HTMLInputElement | null>(null);
  const [rangeSelection, setRangeSelection] = useState<RangeSelectionState>({
    startRowId: null,
    startColumnId: null,
    endRowId: null,
    endColumnId: null,
  });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    colId: string;
    edge: "before" | "after";
  } | null>(null);

  const announce = useCallback((msg: string) => {
    setAnnouncement(msg);
  }, []);

  useEffect(() => {
    if (!announcement) return;
    const t = window.setTimeout(() => setAnnouncement(""), 1500);
    return () => window.clearTimeout(t);
  }, [announcement]);

  // Persist view preferences debounced 250ms
  useEffect(() => {
    if (!viewStorageKey || typeof window === "undefined") return;
    if (hydratedViewKeyRef.current !== viewStorageKey) return;
    const timer = window.setTimeout(() => {
      try {
        const payload: PersistedViewState = {
          columnSizing,
          columnPinning,
          columnOrder,
          columnVisibility,
          density: densityState,
        };
        window.localStorage.setItem(
          `${VIEW_STORAGE_PREFIX}${viewStorageKey}`,
          JSON.stringify(payload),
        );
      } catch {
        // ignore storage quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    viewStorageKey,
    columnSizing,
    columnPinning,
    columnOrder,
    columnVisibility,
    densityState,
  ]);

  // Exit fullscreen on Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen]);

  // --------------------------------------------------------------------------
  // Data fetching: SWR cache or legacy serverSide or direct propData
  // --------------------------------------------------------------------------
  const cacheQuery = useMemo<GridQuery>(
    () => ({
      entity: cache?.resourceKey ?? "default",
      view: activeViewId,
      filters: filterClauses,
      sort: sorting.map((s) => ({ id: s.id, desc: s.desc })),
      group: groupBy,
      search: globalFilter,
      columns: columnOrder,
      cursor: String(pagination.pageIndex),
      limit: pagination.pageSize,
    }),
    [
      cache?.resourceKey,
      activeViewId,
      filterClauses,
      sorting,
      groupBy,
      globalFilter,
      columnOrder,
      pagination.pageIndex,
      pagination.pageSize,
    ],
  );

  const swr = useGridQueryCache<Record<string, unknown>>(cache, cacheQuery);

  const ssr = useServerSide<Record<string, unknown>>({
    fetchData: fetchData as (
      query: GridQuery,
    ) => Promise<GridResult<Record<string, unknown>>>,
    entity: "default",
    pageSize: pagination.pageSize,
    autoFetch: !cache && serverSide && !!fetchData,
  });

  const activeSavedView = useMemo(
    () => localSavedViews.find((v) => v.id === activeViewId),
    [localSavedViews, activeViewId],
  );

  const rawRows = cache ? swr.data : serverSide ? ssr.data : propData;
  const effectiveLoading = cache
    ? swr.isInitialLoading
    : serverSide
      ? ssr.loading
      : loading;
  const effectiveError = cache ? swr.error : serverSide ? ssr.error : error;
  const effectiveTotal = cache
    ? swr.total
    : serverSide
      ? ssr.total
      : (rowCount ?? rawRows.length);
  const isRevalidating = cache ? swr.isRevalidating : false;

  // Apply external rowFilter, saved-view predicate & structured filter clauses
  const filteredInputRows = useMemo(() => {
    let rows = rawRows;
    if (rowFilter) {
      rows = rows.filter((r) => rowFilter(r));
    }
    if (activeSavedView?.predicate) {
      rows = rows.filter((r) => activeSavedView.predicate!(r));
    }
    if (filterClauses.length > 0 && !serverSide && !manualPagination) {
      rows = rows.filter((row) => applyFilters(row, filterClauses));
    }
    return rows;
  }, [
    rawRows,
    rowFilter,
    activeSavedView,
    filterClauses,
    serverSide,
    manualPagination,
  ]);

  // --------------------------------------------------------------------------
  // Build TanStack v9 Columns (with utility columns & reference jump)
  // --------------------------------------------------------------------------
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<UnifiedTableInstance<Record<string, unknown>> | null>(
    null,
  );
  const [isScrolledLeft, setIsScrolledLeft] = useState(false);
  const [isScrolledRight, setIsScrolledRight] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setIsScrolledLeft(el.scrollLeft > 1);
    setIsScrolledRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollIndicators();
    const onScroll = () => updateScrollIndicators();
    el.addEventListener("scroll", onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateScrollIndicators);
      ro.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro?.disconnect();
    };
  }, [updateScrollIndicators, filteredInputRows.length, columnSizing]);

  const tanstackColumns = useMemo(() => {
    const built: DataGridColumnDef<Record<string, unknown>>[] = [];

    if (features.rowNumbers || features.rowSelection) {
      built.push({
        id: "__row_number",
        header: ({ table: tbl }) =>
          features.rowSelection ? (
            <div className="flex items-center justify-center">
              <Checkbox
                checked={tbl.getIsAllPageRowsSelected()}
                indeterminate={
                  tbl.getIsSomePageRowsSelected() &&
                  !tbl.getIsAllPageRowsSelected()
                }
                aria-label="Select all rows"
                className={cn(
                  "transition-opacity",
                  tbl.getIsSomePageRowsSelected() ||
                    tbl.getIsAllPageRowsSelected()
                    ? "opacity-100"
                    : "opacity-50 hover:opacity-100",
                )}
                onCheckedChange={(checked) =>
                  tbl.toggleAllPageRowsSelected(Boolean(checked))
                }
              />
            </div>
          ) : (
            <span className="block w-full text-center text-xs text-muted-foreground/70">
              #
            </span>
          ),
        cell: ({ row }) => {
          const rowNum =
            pagination.pageIndex * pagination.pageSize + row.index + 1;
          if (!features.rowSelection) {
            return (
              <span className="block w-full text-center text-xs text-muted-foreground/80 tabular-nums">
                {rowNum}
              </span>
            );
          }
          const isSelected = row.getIsSelected();
          return (
            <div
              className="relative flex h-full w-full items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <span
                className={cn(
                  "text-xs text-muted-foreground/80 tabular-nums transition-opacity",
                  isSelected ? "opacity-0" : "group-hover/row:opacity-0",
                )}
              >
                {rowNum}
              </span>
              <div
                className={cn(
                  "absolute inset-0 flex items-center justify-center transition-opacity",
                  isSelected
                    ? "opacity-100"
                    : "opacity-0 group-hover/row:opacity-100 focus-within:opacity-100",
                )}
              >
                <Checkbox
                  checked={isSelected}
                  disabled={!row.getCanSelect()}
                  aria-label={`Select row ${rowNum}`}
                  onCheckedChange={(checked) =>
                    row.toggleSelected(Boolean(checked))
                  }
                />
              </div>
            </div>
          );
        },
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        enableColumnFilter: false,
        enablePinning: features.columnPinning,
        size: 44,
        minSize: 44,
        maxSize: 44,
        meta: { isRowNumber: true, tabularNums: true },
      });
    }

    if (features.rowExpansion && renderRowExpansion) {
      built.push({
        id: "__expand",
        header: () => <span className="sr-only">Expand</span>,
        cell: ({ row }) => (
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label={row.getIsExpanded() ? "Collapse row" : "Expand row"}
            onClick={(e) => {
              e.stopPropagation();
              row.toggleExpanded();
            }}
          >
            {row.getIsExpanded() ? (
              <ChevronDownIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        enablePinning: features.columnPinning,
        size: 40,
        minSize: 40,
        maxSize: 40,
        meta: { isExpand: true },
      });
    }

    initialColumns.forEach((col, index) => {
      const id = resolveColId(col, index);
      const label =
        col.label ??
        col.meta?.headerTitle ??
        (typeof col.header === "string" ? col.header : id);
      const defaults = getDefaultColumnSizing(col);
      const size = col.defaultSize ?? col.size ?? defaults.size;
      const minSize = col.minSize ?? defaults.minSize;
      const maxSize = col.maxSize ?? MAX_COLUMN_WIDTH;
      const reference = col.reference ?? col.meta?.reference;

      built.push({
        ...col,
        id,
        accessorKey: col.accessorKey ?? (col.accessorFn ? undefined : id),
        header: col.header ?? label,
        size,
        minSize,
        maxSize,
        enableSorting:
          features.sorting && (col.sortable ?? col.enableSorting ?? true),
        enableHiding: col.enableHiding ?? true,
        enableColumnFilter:
          features.columnFilters &&
          (col.filterable ?? col.enableColumnFilter ?? true),
        enableResizing:
          features.columnResizing &&
          (col.resizable ?? col.enableResizing ?? true),
        enablePinning:
          features.columnPinning && (col.pinnable ?? col.enablePinning ?? true),
        enableGrouping:
          features.grouping && (col.groupable ?? col.enableGrouping ?? true),
        meta: {
          ...col.meta,
          label,
          headerTitle: col.meta?.headerTitle ?? label,
          dataType: col.dataType ?? col.meta?.dataType,
          rightAlign: col.rightAlign ?? col.meta?.rightAlign,
          tabularNums: col.tabularNums ?? col.meta?.tabularNums,
          currencySymbol: col.currencySymbol ?? col.meta?.currencySymbol,
          statusVariants: col.statusVariants ?? col.meta?.statusVariants,
          cellType: col.cellType ?? col.meta?.cellType,
          cellTypeConfig: col.cellTypeConfig ?? col.meta?.cellTypeConfig,
          cellRenderer: col.cellRenderer ?? col.meta?.cellRenderer,
          cellEditor: col.cellEditor ?? col.meta?.cellEditor,
          editable: col.editable ?? col.meta?.editable,
          validateEdit: col.validateEdit ?? col.meta?.validateEdit,
          aggregate: col.aggregate ?? col.meta?.aggregate,
          reference,
        },
      });
    });

    if (renderRowActions) {
      built.push({
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {renderRowActions(row.original)}
          </div>
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        enablePinning: features.columnPinning,
        size: 48,
        minSize: 48,
        maxSize: 48,
        meta: { rightAlign: true },
      });
    }

    return built;
  }, [
    initialColumns,
    features.rowNumbers,
    features.rowSelection,
    features.rowExpansion,
    features.sorting,
    features.columnFilters,
    features.columnResizing,
    features.columnPinning,
    features.grouping,
    pagination.pageIndex,
    pagination.pageSize,
    renderRowExpansion,
    renderRowActions,
  ]);

  // --------------------------------------------------------------------------
  // TanStack Table v9 Instance
  // --------------------------------------------------------------------------
  const table = useTable({
    features: unifiedDataGridFeatures,
    data: filteredInputRows,
    columns: tanstackColumns as unknown as ColumnDef<
      UnifiedTableFeatures,
      Record<string, unknown>,
      unknown
    >[],
    getRowId: getRowIdProp
      ? (row, idx) => getRowIdProp(row, idx)
      : (row, idx) => String(row.id ?? idx),
    columnResizeMode: "onChange",
    enableRowSelection: features.rowSelection,
    enableMultiRowSelection: features.rowSelection,
    enableMultiSort: features.multiSort,
    maxMultiSortColCount,
    enableGrouping: features.grouping,
    manualPagination,
    rowCount: manualPagination ? rowCount : undefined,
    state: {
      sorting,
      columnFilters,
      globalFilter,
      columnVisibility,
      columnSizing,
      columnResizing,
      columnOrder,
      columnPinning,
      rowSelection,
      pagination,
      grouping: groupBy,
      expanded,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnSizingChange: setColumnSizing,
    onColumnResizingChange: setColumnResizing,
    onColumnOrderChange: setColumnOrder,
    onColumnPinningChange: setColumnPinning,
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(rowSelection) : updater;
      setRowSelection(next);
    },
    onPaginationChange: setPagination,
    onGroupingChange: (updater) => {
      const next = typeof updater === "function" ? updater(groupBy) : updater;
      setGroupBy(next);
    },
    onExpandedChange: setExpanded,
  });

  tableRef.current = table as unknown as UnifiedTableInstance<
    Record<string, unknown>
  >;

  // Compute CSS custom properties once for 60fps resizing across th & td
  const columnSizeVars = useMemo(() => {
    const headers = table.getFlatHeaders();
    const vars: Record<string, string | number> = {};
    for (const header of headers) {
      vars[`--header-${header.id}-size`] = header.getSize();
      vars[`--col-${header.column.id}-size`] = header.column.getSize();
    }
    return vars as React.CSSProperties;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, columnSizing, columnResizing, columnOrder, columnVisibility]);

  const visibleColumns = useMemo(() => {
    const leafHeaders = table.getHeaderGroups().at(-1)?.headers;
    if (leafHeaders && leafHeaders.length > 0) {
      return leafHeaders.map((h) => h.column);
    }
    const raw = table.getVisibleLeafColumns();
    return [
      ...raw.filter((c) => c.getIsPinned() === "start"),
      ...raw.filter((c) => !c.getIsPinned()),
      ...raw.filter((c) => c.getIsPinned() === "end"),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, columnPinning, columnOrder, columnVisibility, initialColumns]);
  const visibleColumnIds = useMemo(
    () => visibleColumns.map((c) => c.id),
    [visibleColumns],
  );
  const rowModel = features.pagination
    ? table.getPaginatedRowModel()
    : table.getRowModel();
  const rows = useMemo(
    () =>
      showSelectedOnly
        ? rowModel.rows.filter((r) => r.getIsSelected())
        : rowModel.rows,
    [rowModel.rows, showSelectedOnly],
  );
  const leafRows = useMemo(() => rows.filter((r) => !r.getIsGrouped()), [rows]);
  const rowIds = useMemo(() => leafRows.map((r) => String(r.id)), [leafRows]);

  // --------------------------------------------------------------------------
  // Virtualization (wired to actual rendered rows!)
  // --------------------------------------------------------------------------
  const shouldVirtualize =
    features.virtualize === true ||
    (features.virtualize === "auto" && rows.length > VIRTUALIZE_AUTO_THRESHOLD);

  const { virtualRows, totalRowHeight } = useVirtualization({
    rowCount: rows.length,
    columnCount: visibleColumns.length,
    rowHeight,
    columnWidth: DEFAULT_COLUMN_WIDTH,
    parentRef: scrollRef,
    virtualizeRows: shouldVirtualize,
    virtualizeColumns: columnVirtualized,
  });

  const useVirtualWindow = shouldVirtualize && virtualRows.length > 0;
  const paddingTop = useVirtualWindow ? (virtualRows[0]?.start ?? 0) : 0;
  const paddingBottom = useVirtualWindow
    ? Math.max(
        0,
        totalRowHeight -
          (virtualRows[virtualRows.length - 1]?.end ?? totalRowHeight),
      )
    : 0;

  // --------------------------------------------------------------------------
  // Auto-fit column width on resize handle double-click
  // --------------------------------------------------------------------------
  const autoFitColumn = useCallback(
    (colId: string, minW = MIN_COLUMN_WIDTH, maxW = MAX_COLUMN_WIDTH) => {
      const container = scrollRef.current;
      if (!container) return;
      const nodes = container.querySelectorAll<HTMLElement>(
        `[data-col-id="${colId.replace(/"/g, '\\"')}"]`,
      );
      let maxMeasured = minW;
      nodes.forEach((node) => {
        const measured = node.scrollWidth + 28;
        if (measured > maxMeasured) maxMeasured = measured;
      });
      const clamped = Math.max(minW, Math.min(maxW, maxMeasured));
      setColumnSizing((prev) => ({ ...prev, [colId]: clamped }));
      announce(`Auto-sized column ${colId}`);
    },
    [announce],
  );

  // --------------------------------------------------------------------------
  // Inline editing + Undo/Redo + Spreadsheet Nav
  // --------------------------------------------------------------------------
  const getRowVersion = useCallback(
    (rowId: string): number => {
      const row = leafRows.find((r) => String(r.id) === rowId);
      const v = row?.original[rowVersionField];
      return typeof v === "number" ? v : 1;
    },
    [leafRows, rowVersionField],
  );

  const {
    edits: cellEdits,
    editingCellId: inlineEditingCellId,
    startEdit: startInlineEdit,
    updateEditValue: updateInlineEditValue,
    commitEdit: commitInlineEdit,
    cancelEdit: cancelInlineEdit,
    getEditState,
  } = useInlineEdit({
    onSave: async (rowId, columnId, value, rowVersion) => {
      if (!onCellEdit) {
        return { success: false, error: "Editing handler not configured" };
      }
      try {
        const res = await onCellEdit(rowId, columnId, value, rowVersion);
        if (res.success) announce("Cell saved");
        return res;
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

  const isCellEditable = useCallback(
    (columnId: string, row: Record<string, unknown>) => {
      if (!features.inlineEdit) return false;
      const col = tanstackColumns.find((c) => c.id === columnId);
      if (
        !col ||
        col.meta?.isRowNumber ||
        col.meta?.isExpand ||
        col.id === "__select" ||
        col.id === "actions"
      ) {
        return false;
      }
      const editableSpec = col.meta?.editable ?? col.editable;
      if (typeof editableSpec === "function") return editableSpec(row);
      if (editableSpec === false) return false;
      const status = row.status ?? row.docStatus ?? row.state;
      if (status === "posted" || status === "submitted") return false;
      return true;
    },
    [features.inlineEdit, tanstackColumns],
  );

  const isCellEditableByIds = useCallback(
    (rowId: string, columnId: string) => {
      const row = leafRows.find((r) => String(r.id) === rowId);
      if (!row) return false;
      return isCellEditable(columnId, row.original);
    },
    [isCellEditable, leafRows],
  );

  const getCellValue = useCallback(
    (rowId: string, columnId: string) => {
      const row = leafRows.find((r) => String(r.id) === rowId);
      const cell = row?.getVisibleCells().find((c) => c.column.id === columnId);
      return cell ? cell.getValue() : row?.original[columnId];
    },
    [leafRows],
  );

  const applyUndoRedoAction = useCallback(
    (action: EditAction, isRedo: boolean) => {
      const value = isRedo ? action.newValue : action.previousValue;
      startInlineEdit(
        action.rowId,
        action.columnId,
        value,
        getRowVersion(action.rowId),
      );
      void commitInlineEdit(action.rowId, action.columnId);
    },
    [startInlineEdit, commitInlineEdit, getRowVersion],
  );

  const exportVisibleRows = useCallback(
    (selectedOnly = false) => {
      const cols = table
        .getVisibleLeafColumns()
        .filter(
          (c) =>
            c.id !== "__select" &&
            c.id !== "__row_number" &&
            c.id !== "__expand" &&
            c.id !== "actions",
        );
      const headers = cols.map(
        (c) =>
          (c.columnDef.meta as { label?: string } | undefined)?.label ?? c.id,
      );
      const sourceRows = selectedOnly
        ? table.getSelectedRowModel().rows
        : table.getFilteredRowModel().rows.filter((r) => !r.getIsGrouped());
      const outRows = sourceRows.map((row) =>
        Object.fromEntries(
          cols.map((col, idx) => [headers[idx]!, row.getValue(col.id)]),
        ),
      );
      return { headers, rows: outRows };
    },
    [table],
  );

  const handleCopyTsv = useCallback(async () => {
    try {
      const bounds = rangeSelectionUtils.getRangeBounds(
        rangeSelection,
        rowIds,
        visibleColumnIds,
      );
      if (bounds) {
        const cols = visibleColumnIds.slice(bounds.startCol, bounds.endCol + 1);
        const targetRowIds = rowIds.slice(bounds.startRow, bounds.endRow + 1);
        const dataRows = targetRowIds.map((rId) =>
          Object.fromEntries(cols.map((cId) => [cId, getCellValue(rId, cId)])),
        );
        await copyAsTsv(cols, dataRows);
        announce(`Copied ${targetRowIds.length * cols.length} cells`);
        return;
      }
      const { headers, rows: outRows } = exportVisibleRows();
      await copyAsTsv(headers, outRows);
      announce("Copied table as TSV");
    } catch {
      announce("Copy failed");
    }
  }, [
    rangeSelection,
    rowIds,
    visibleColumnIds,
    getCellValue,
    exportVisibleRows,
    announce,
  ]);

  const handlePasteTsv = useCallback(async () => {
    if (!features.inlineEdit || !onCellEdit) return;
    const anchorRowId = focusedCell.rowId ?? rowIds[0];
    const anchorColId = focusedCell.columnId ?? visibleColumnIds[0];
    if (!anchorRowId || !anchorColId) return;

    try {
      const text = await navigator.clipboard.readText();
      const lines = text
        .replace(/\r/g, "")
        .split("\n")
        .filter((l) => l.length > 0);
      if (lines.length === 0) return;

      const startRowIdx = rowIds.indexOf(anchorRowId);
      const startColIdx = visibleColumnIds.indexOf(anchorColId);
      if (startRowIdx === -1 || startColIdx === -1) return;

      let applied = 0;
      for (let r = 0; r < lines.length; r++) {
        const targetRowId = rowIds[startRowIdx + r];
        if (!targetRowId) break;
        const cells = lines[r]!.split("\t");
        for (let c = 0; c < cells.length; c++) {
          const targetColId = visibleColumnIds[startColIdx + c];
          if (!targetColId) break;
          if (!isCellEditableByIds(targetRowId, targetColId)) continue;
          const prevVal = getCellValue(targetRowId, targetColId);
          const nextVal = cells[c]!;
          const res = await onCellEdit(
            targetRowId,
            targetColId,
            nextVal,
            getRowVersion(targetRowId),
          );
          if (res.success) {
            applied += 1;
            recordEdit({
              rowId: targetRowId,
              columnId: targetColId,
              previousValue: prevVal,
              newValue: nextVal,
              rowVersion: getRowVersion(targetRowId),
            });
          }
        }
      }
      announce(`Pasted ${applied} ${applied === 1 ? "cell" : "cells"}`);
    } catch {
      announce("Paste failed");
    }
  }, [
    features.inlineEdit,
    onCellEdit,
    focusedCell,
    rowIds,
    visibleColumnIds,
    isCellEditableByIds,
    getCellValue,
    getRowVersion,
    recordEdit,
    announce,
  ]);

  const handleFillDown = useCallback(() => {
    if (!features.inlineEdit || !onCellEdit) return;
    const bounds = rangeSelectionUtils.getRangeBounds(
      rangeSelection,
      rowIds,
      visibleColumnIds,
    );
    if (!bounds || bounds.endRow <= bounds.startRow) return;
    const sourceRowId = rowIds[bounds.startRow];
    if (!sourceRowId) return;

    void (async () => {
      let count = 0;
      for (let c = bounds.startCol; c <= bounds.endCol; c++) {
        const colId = visibleColumnIds[c];
        if (!colId) continue;
        const sourceVal = getCellValue(sourceRowId, colId);
        for (let r = bounds.startRow + 1; r <= bounds.endRow; r++) {
          const targetRowId = rowIds[r];
          if (!targetRowId || !isCellEditableByIds(targetRowId, colId))
            continue;
          const prevVal = getCellValue(targetRowId, colId);
          const res = await onCellEdit(
            targetRowId,
            colId,
            sourceVal,
            getRowVersion(targetRowId),
          );
          if (res.success) {
            count += 1;
            recordEdit({
              rowId: targetRowId,
              columnId: colId,
              previousValue: prevVal,
              newValue: sourceVal,
              rowVersion: getRowVersion(targetRowId),
            });
          }
        }
      }
      announce(`Filled down ${count} cells`);
    })();
  }, [
    features.inlineEdit,
    onCellEdit,
    rangeSelection,
    rowIds,
    visibleColumnIds,
    getCellValue,
    isCellEditableByIds,
    getRowVersion,
    recordEdit,
    announce,
  ]);

  const handleFillRight = useCallback(() => {
    if (!features.inlineEdit || !onCellEdit) return;
    const bounds = rangeSelectionUtils.getRangeBounds(
      rangeSelection,
      rowIds,
      visibleColumnIds,
    );
    if (!bounds || bounds.endCol <= bounds.startCol) return;
    const sourceColId = visibleColumnIds[bounds.startCol];
    if (!sourceColId) return;

    void (async () => {
      let count = 0;
      for (let r = bounds.startRow; r <= bounds.endRow; r++) {
        const rowId = rowIds[r];
        if (!rowId) continue;
        const sourceVal = getCellValue(rowId, sourceColId);
        for (let c = bounds.startCol + 1; c <= bounds.endCol; c++) {
          const targetColId = visibleColumnIds[c];
          if (!targetColId || !isCellEditableByIds(rowId, targetColId))
            continue;
          const prevVal = getCellValue(rowId, targetColId);
          const res = await onCellEdit(
            rowId,
            targetColId,
            sourceVal,
            getRowVersion(rowId),
          );
          if (res.success) {
            count += 1;
            recordEdit({
              rowId,
              columnId: targetColId,
              previousValue: prevVal,
              newValue: sourceVal,
              rowVersion: getRowVersion(rowId),
            });
          }
        }
      }
      announce(`Filled right ${count} cells`);
    })();
  }, [
    features.inlineEdit,
    onCellEdit,
    rangeSelection,
    rowIds,
    visibleColumnIds,
    getCellValue,
    isCellEditableByIds,
    getRowVersion,
    recordEdit,
    announce,
  ]);

  const handleStartEdit = useCallback(
    (rowId: string, columnId: string) => {
      if (!isCellEditableByIds(rowId, columnId)) return;
      startInlineEdit(
        rowId,
        columnId,
        getCellValue(rowId, columnId),
        getRowVersion(rowId),
      );
      setFocusedCell({ rowId, columnId, isEditing: true });
    },
    [isCellEditableByIds, startInlineEdit, getCellValue, getRowVersion],
  );

  const handleCommitEdit = useCallback(
    (rowId: string, columnId: string) => {
      const editState = getEditState(rowId, columnId);
      void commitInlineEdit(rowId, columnId);
      if (editState) {
        recordEdit({
          rowId,
          columnId,
          previousValue: editState.originalValue,
          newValue: editState.value,
          rowVersion: editState.rowVersion,
        });
      }
      setFocusedCell({ rowId, columnId, isEditing: false });
    },
    [getEditState, commitInlineEdit, recordEdit],
  );

  const handleCancelEdit = useCallback(
    (rowId: string, columnId: string) => {
      cancelInlineEdit(rowId, columnId);
      setFocusedCell({ rowId, columnId, isEditing: false });
    },
    [cancelInlineEdit],
  );

  const { onKeyDown, onCellMouseDown, onCellMouseEnter } =
    useKeyboardNavigation({
      cellFocus: focusedCell,
      setCellFocus: setFocusedCell,
      rangeSelection,
      setRangeSelection,
      rowIds,
      columnIds: visibleColumnIds,
      editable: features.inlineEdit,
      isEditing: Boolean(inlineEditingCellId),
      startEdit: handleStartEdit,
      commitEdit: () => {
        if (!inlineEditingCellId) return;
        const [rId, cId] = inlineEditingCellId.split(":");
        if (rId && cId) handleCommitEdit(rId, cId);
      },
      cancelEdit: () => {
        if (!inlineEditingCellId) return;
        const [rId, cId] = inlineEditingCellId.split(":");
        if (rId && cId) handleCancelEdit(rId, cId);
      },
      fillDown: handleFillDown,
      fillRight: handleFillRight,
      clearSelection: () =>
        setRangeSelection({
          startRowId: null,
          startColumnId: null,
          endRowId: null,
          endColumnId: null,
        }),
      copySelection: handleCopyTsv,
      pasteSelection: handlePasteTsv,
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
        if (features.rowSelection) {
          table.toggleAllPageRowsSelected();
        }
      },
      showShortcutsOverlay: () => setShortcutsOpen(true),
      getCellValue,
      setCellValue: updateInlineEditValue,
      isCellEditable: isCellEditableByIds,
      totalRowCount: effectiveTotal,
      totalColumnCount: visibleColumnIds.length,
    });

  useImperativeHandle(
    ref,
    () => ({
      exportCsv() {
        const { headers, rows: outRows } = exportVisibleRows();
        exportToCsv(headers, outRows, { fileName: exportFileName });
      },
      exportXlsx() {
        const { headers, rows: outRows } = exportVisibleRows();
        exportToXlsx(headers, outRows, { fileName: exportFileName });
      },
      copySelection: handleCopyTsv,
      pasteSelection: handlePasteTsv,
      async refresh() {
        if (cache) await swr.refresh();
        else if (serverSide && fetchData) await ssr.refresh();
      },
      getTable: () =>
        tableRef.current as unknown as UnifiedTableInstance<
          Record<string, unknown>
        >,
      getSelectedRows: () =>
        table.getSelectedRowModel().rows.map((r) => r.original),
    }),
    [
      exportVisibleRows,
      exportFileName,
      handleCopyTsv,
      handlePasteTsv,
      cache,
      swr,
      serverSide,
      fetchData,
      ssr,
      table,
    ],
  );

  // --------------------------------------------------------------------------
  // Column Reordering & Pinning Helpers
  // --------------------------------------------------------------------------
  const handlePinColumn = useCallback(
    (colId: string, pin: "left" | "right" | false) => {
      setColumnPinning((prev) => {
        const start = (prev.start ?? []).filter((id) => id !== colId);
        const end = (prev.end ?? []).filter((id) => id !== colId);
        if (pin === "left") start.push(colId);
        if (pin === "right") end.push(colId);
        return normalizeColumnPinning(
          { start, end },
          leadingUtilityIds,
          hasActionsColumn,
        );
      });
      announce(pin === false ? `Unpinned ${colId}` : `Pinned ${colId} ${pin}`);
    },
    [announce, leadingUtilityIds, hasActionsColumn],
  );

  const handleMoveColumn = useCallback(
    (colId: string, direction: -1 | 1) => {
      setColumnOrder((prev) => {
        const base =
          prev.length > 0
            ? [...prev]
            : table.getAllLeafColumns().map((c) => c.id);
        const idx = base.indexOf(colId);
        const target = idx + direction;
        if (idx === -1 || target < 0 || target >= base.length) return base;
        const [item] = base.splice(idx, 1);
        if (item) base.splice(target, 0, item);
        return base;
      });
    },
    [table],
  );

  const handleColumnDrop = useCallback(
    (sourceId: string, targetId: string, edge: "before" | "after") => {
      if (sourceId === targetId) return;
      setColumnOrder((prev) => {
        const base =
          prev.length > 0
            ? [...prev]
            : table.getAllLeafColumns().map((c) => c.id);
        const withoutSource = base.filter((id) => id !== sourceId);
        const targetIdx = withoutSource.indexOf(targetId);
        if (targetIdx === -1) return base;
        const insertAt = edge === "before" ? targetIdx : targetIdx + 1;
        withoutSource.splice(insertAt, 0, sourceId);
        return withoutSource;
      });
      // Keep pin group consistent with drop target
      const targetStart = (columnPinning.start ?? []).includes(targetId);
      const targetEnd = (columnPinning.end ?? []).includes(targetId);
      setColumnPinning((prev) => {
        const start = (prev.start ?? []).filter((id) => id !== sourceId);
        const end = (prev.end ?? []).filter((id) => id !== sourceId);
        if (targetStart) start.push(sourceId);
        else if (targetEnd) end.push(sourceId);
        return { start, end };
      });
    },
    [table, columnPinning],
  );

  const handleResetView = useCallback(() => {
    setSorting(initialSorting ?? []);
    setColumnFilters([]);
    setFilterClauses([]);
    setGlobalFilter("");
    setColumnVisibility(defaultVisibility);
    setColumnSizing({});
    setColumnOrder(defaultOrder);
    setColumnPinning(defaultPinning);
    setGroupBy([]);
    setAggregateOverrides({});
    setDensityState(densityProp ?? "comfortable");
    if (viewStorageKey && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(
          `${VIEW_STORAGE_PREFIX}${viewStorageKey}`,
        );
      } catch {
        // ignore
      }
    }
    announce("View reset to default");
  }, [
    initialSorting,
    setFilterClauses,
    defaultVisibility,
    defaultOrder,
    defaultPinning,
    setGroupBy,
    densityProp,
    viewStorageKey,
    announce,
  ]);

  const handleSelectSavedView = useCallback(
    (viewId: string) => {
      if (onActiveViewChange) onActiveViewChange(viewId);
      else setInternalActiveViewId(viewId);

      const view = localSavedViews.find((v) => v.id === viewId);
      if (!view) return;
      if (view.filters !== undefined) setFilterClauses(view.filters);
      if (view.sorting !== undefined) setSorting(view.sorting);
      if (view.grouping !== undefined) setGroupBy(view.grouping);
      if (view.columnVisibility !== undefined) {
        setColumnVisibility(view.columnVisibility);
      }
      if (view.columnPinning !== undefined) {
        setColumnPinning({
          start: view.columnPinning.left,
          end: view.columnPinning.right,
        });
      }
      if (view.columnSizing !== undefined) setColumnSizing(view.columnSizing);
      if (view.columnOrder !== undefined) setColumnOrder(view.columnOrder);
      if (view.globalFilter !== undefined) setGlobalFilter(view.globalFilter);
    },
    [onActiveViewChange, localSavedViews, setFilterClauses, setGroupBy],
  );

  const handleSaveView = useCallback(
    (name: string) => {
      const created: SavedGridView = {
        id: `view-${Date.now()}`,
        name,
        filters: filterClauses,
        sorting: sorting.map((s) => ({ id: s.id, desc: s.desc })),
        grouping: groupBy,
        columnVisibility,
        columnPinning: {
          left: columnPinning.start ?? [],
          right: columnPinning.end ?? [],
        },
        columnSizing,
        columnOrder,
        globalFilter,
      };
      setLocalSavedViews((prev) => [...prev, created]);
      setInternalActiveViewId(created.id);
      onActiveViewChange?.(created.id);
      onSaveView?.(created);
    },
    [
      filterClauses,
      sorting,
      groupBy,
      columnVisibility,
      columnPinning,
      columnSizing,
      columnOrder,
      globalFilter,
      onActiveViewChange,
      onSaveView,
    ],
  );

  const orderedUserColumns = useMemo(() => {
    const byId = new Map<string, DataGridColumnDef<Record<string, unknown>>>();
    initialColumns.forEach((col, i) => {
      byId.set(resolveColId(col, i), col);
    });
    const ordered: DataGridColumnDef<Record<string, unknown>>[] = [];
    for (const id of columnOrder) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    for (const remaining of byId.values()) ordered.push(remaining);
    return ordered;
  }, [initialColumns, columnOrder]);

  const managedColumnItems = useMemo(
    () =>
      buildManagedColumnItems(
        orderedUserColumns,
        columnVisibility,
        columnPinning,
      ),
    [orderedUserColumns, columnVisibility, columnPinning],
  );

  const groupableColumns = useMemo(
    () =>
      orderedUserColumns
        .filter((c) => c.groupable !== false && !c.isRowNumber && !c.isExpand)
        .map((c, i) => ({
          id: resolveColId(c, i),
          label:
            c.label ??
            c.meta?.headerTitle ??
            (typeof c.header === "string" ? c.header : resolveColId(c, i)),
        })),
    [orderedUserColumns],
  );

  const selectedRowsData = useMemo(
    () => table.getSelectedRowModel().rows.map((r) => r.original),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [table, rowSelection, filteredInputRows],
  );
  const selectedCount = selectedRowsData.length;

  useEffect(() => {
    if (selectedCount === 0 && showSelectedOnly) {
      setShowSelectedOnly(false);
    }
  }, [selectedCount, showSelectedOnly]);

  const isEmpty =
    rows.length === 0 && !effectiveLoading && !effectiveError && !forbidden;
  const hasActiveGridFilter =
    filterClauses.length > 0 ||
    globalFilter.trim().length > 0 ||
    columnFilters.length > 0;

  // Render helper for cell display + reference jump arrow
  const renderCellContent = (
    row: Row<UnifiedTableFeatures, Record<string, unknown>>,
    col: Column<UnifiedTableFeatures, Record<string, unknown>, unknown>,
  ) => {
    const def = col.columnDef as unknown as DataGridColumnDef<
      Record<string, unknown>
    >;
    const cell = row.getVisibleCells().find((c) => c.column.id === col.id);
    const value = cell ? cell.getValue() : row.original[col.id];
    const rowId = String(row.id);
    const cellId = `${rowId}:${col.id}`;
    const isCellEditing = inlineEditingCellId === cellId;
    const editState = cellEdits[cellId];
    const cellType: CellType =
      def.meta?.cellType ??
      def.cellType ??
      (def.meta?.dataType
        ? getCellTypeFromDataType(def.meta.dataType)
        : "text");

    if (isCellEditing) {
      const EditorComponent = (def.meta?.cellEditor ??
        def.cellEditor ??
        getCellEditor(cellType)) as
        | React.ComponentType<CellEditorProps<Record<string, unknown>, unknown>>
        | undefined;
      if (EditorComponent) {
        return (
          <div
            className="flex w-full min-w-0 items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <EditorComponent
              value={editState?.value ?? value}
              row={row.original}
              column={def}
              onChange={(nextVal) =>
                updateInlineEditValue(rowId, col.id, nextVal)
              }
              onCommit={() => handleCommitEdit(rowId, col.id)}
              onCancel={() => handleCancelEdit(rowId, col.id)}
              isFocused
            />
          </div>
        );
      }
    }

    let rendered: React.ReactNode;
    if (typeof def.cell === "function" && cell) {
      rendered = flexRender(def.cell, cell.getContext());
    } else if (def.meta?.cellRenderer || def.cellRenderer) {
      const CustomRenderer = (def.meta?.cellRenderer ??
        def.cellRenderer!) as React.ComponentType<
        CellRendererProps<Record<string, unknown>, unknown>
      >;
      rendered = (
        <CustomRenderer
          value={value}
          row={row.original}
          column={def}
          isEditing={false}
          isSelected={row.getIsSelected()}
          isFocused={
            focusedCell.rowId === rowId && focusedCell.columnId === col.id
          }
        />
      );
    } else {
      const DefaultRenderer = getCellRenderer(cellType) as React.ComponentType<
        CellRendererProps<Record<string, unknown>, unknown>
      >;
      rendered = (
        <DefaultRenderer
          value={value}
          row={row.original}
          column={def}
          isEditing={false}
          isSelected={row.getIsSelected()}
          isFocused={
            focusedCell.rowId === rowId && focusedCell.columnId === col.id
          }
        />
      );
    }

    const refCfg = def.meta?.reference ?? def.reference;
    if (refCfg && refCfg.redirectEnabled !== false) {
      const refId = refCfg.getId?.(row.original);
      const href =
        refCfg.getHref?.(row.original, value) ??
        (refId ? entityRoutes.resolveRecordHref(refCfg.entity, refId) : null);
      const label = refCfg.cellLabel?.(row.original, value);
      const isPrimaryCol =
        col.id === "name" ||
        col.id === "voucherNumber" ||
        col.id === "number" ||
        col.id === "title";
      const refVariant = refCfg.variant ?? (isPrimaryCol ? "inline" : "chip");
      return (
        <EntityReferenceCell
          href={href}
          label={label}
          variant={refVariant}
          redirectEnabled={refCfg.redirectEnabled}
          isRowClickable={Boolean(onRowClick)}
          alwaysShowArrow={refCfg.alwaysShowArrow}
          onNavigate={entityRoutes.onNavigate}
          onPrefetch={entityRoutes.onPrefetch}
          onPeek={
            refCfg.onPeek && refId
              ? () => refCfg.onPeek!(row.original, refId)
              : undefined
          }
        >
          {rendered}
        </EntityReferenceCell>
      );
    }

    return rendered;
  };

  // Pagination calculation
  const pageCount = Math.max(1, table.getPageCount());
  const displayTotal = manualPagination
    ? effectiveTotal
    : table.getFilteredRowModel().rows.filter((r) => !r.getIsGrouped()).length;
  const pageStart =
    displayTotal === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const pageEnd = Math.min(
    (pagination.pageIndex + 1) * pagination.pageSize,
    displayTotal,
  );

  const visibleColSpan = Math.max(visibleColumns.length, 1);
  const primaryDataColId = useMemo(
    () =>
      visibleColumns.find(
        (c) =>
          c.id !== "__row_number" &&
          c.id !== "__select" &&
          c.id !== "__expand" &&
          c.id !== "actions",
      )?.id ?? null,
    [visibleColumns],
  );

  // Ctrl+F inside the grid expands & focuses the Airtable toolbar search input
  useEffect(() => {
    const handleFindKey = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "f" &&
        features.globalSearch
      ) {
        const container = scrollRef.current?.closest(".cd-grid-shell");
        if (container && container.contains(document.activeElement)) {
          e.preventDefault();
          setSearchOpen(true);
          window.setTimeout(() => toolbarSearchRef.current?.focus(), 0);
        }
      }
    };
    window.addEventListener("keydown", handleFindKey);
    return () => window.removeEventListener("keydown", handleFindKey);
  }, [features.globalSearch]);

  return (
    <div
      className={cn("cd-grid-shell", className)}
      data-embedded={isEmbedded ? "true" : undefined}
      data-fullscreen={isFullscreen ? "true" : undefined}
      role="region"
      aria-label={ariaLabel}
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>

      {/* Non-blocking hairline SWR revalidation indicator */}
      {isRevalidating && (
        <div
          className="cd-grid-revalidate-track"
          role="progressbar"
          aria-label="Refreshing records"
        >
          <div className="cd-grid-revalidate-bar" />
        </div>
      )}

      {offline && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-grid-border bg-surface-secondary px-3 py-1.5 text-xs text-muted-foreground"
        >
          <span>Offline mode — showing cached records</span>
        </div>
      )}

      {/* Unified Saved View Tabs header strip inside `.cd-grid-shell` */}
      {headerTabs ? (
        <div
          data-slot="data-grid-header-tabs"
          className="border-b border-border-subdued bg-surface-secondary/50 px-3 py-2"
        >
          {headerTabs}
        </div>
      ) : null}

      {/* Toolbar */}
      {showToolbar &&
        (React.isValidElement(toolbar) ? (
          <div className="flex items-center justify-between gap-2 border-b border-grid-border px-3 py-2">
            {toolbar}
          </div>
        ) : (
          <UnifiedDataGridToolbar
            features={features}
            toolbarConfig={
              toolbar && typeof toolbar === "object"
                ? (toolbar as DataGridToolbarConfig)
                : undefined
            }
            columns={managedColumnItems}
            density={densityState}
            onDensityChange={handleDensityChange}
            globalFilter={globalFilter}
            onGlobalFilterChange={setGlobalFilter}
            filterClauses={filterClauses}
            onFilterClausesChange={setFilterClauses}
            onClearAllFilters={() => {
              setFilterClauses([]);
              setColumnFilters([]);
              setGlobalFilter("");
            }}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            groupableColumns={groupableColumns}
            onToggleColumnVisibility={(colId, vis) =>
              setColumnVisibility((prev) => ({ ...prev, [colId]: vis }))
            }
            onPinColumn={handlePinColumn}
            onMoveColumn={handleMoveColumn}
            onResetView={handleResetView}
            showGridlines={showGridlines}
            onGridlinesChange={setShowGridlines}
            showZebra={showZebra}
            onZebraChange={setShowZebra}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            onExportCsv={() => {
              const { headers, rows: outRows } = exportVisibleRows();
              exportToCsv(headers, outRows, { fileName: exportFileName });
            }}
            onExportXlsx={() => {
              const { headers, rows: outRows } = exportVisibleRows();
              exportToXlsx(headers, outRows, { fileName: exportFileName });
            }}
            onCopyTsv={() => void handleCopyTsv()}
            canRefresh={Boolean(cache || (serverSide && fetchData))}
            isRevalidating={isRevalidating}
            lastUpdatedAt={cache ? swr.lastUpdatedAt : null}
            onRefresh={() => {
              if (cache) void swr.refresh();
              else if (serverSide && fetchData) void ssr.refresh();
            }}
            savedViews={localSavedViews}
            activeViewId={activeViewId}
            onSelectView={handleSelectSavedView}
            onSaveView={features.savedViews ? handleSaveView : undefined}
            sorting={sorting}
            sortingCount={sorting.length}
            onSetSorting={setSorting}
            onClearSorting={() => setSorting([])}
            searchInputRef={toolbarSearchRef}
            searchOpen={searchOpen}
            onSearchOpenChange={setSearchOpen}
            extra={toolbarExtra}
          />
        ))}

      {/* Shopify-style Inline Record Selection Bar (when rows are selected) */}
      {selectedCount > 0 && (
        <div
          role="region"
          aria-label="Selected rows actions"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-grid-border bg-surface-secondary/70 px-3 py-1.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Checkbox
              checked={table.getIsAllPageRowsSelected()}
              indeterminate={
                table.getIsSomePageRowsSelected() &&
                !table.getIsAllPageRowsSelected()
              }
              aria-label="Toggle select all on page"
              onCheckedChange={(checked) =>
                table.toggleAllPageRowsSelected(Boolean(checked))
              }
            />
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    className="h-7 gap-1 px-1.5 text-xs font-semibold tabular-nums text-foreground"
                  >
                    <span>{selectedCount} selected</span>
                    <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
              <PopoverPopup align="start" sideOffset={4} className="w-44 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  className="w-full justify-start text-xs"
                  onClick={() => table.toggleAllPageRowsSelected(true)}
                >
                  Select all on page
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  className="w-full justify-start text-xs"
                  onClick={() => setRowSelection({})}
                >
                  Deselect all
                </Button>
              </PopoverPopup>
            </Popover>

            {bulkActions?.map((action) => (
              <Button
                key={action.id}
                type="button"
                size="sm"
                variant="secondary"
                tone={action.tone === "critical" ? "critical" : "neutral"}
                onClick={() =>
                  action.onAction(selectedRowsData, () => setRowSelection({}))
                }
                className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              >
                {action.icon}
                <span>{action.label}</span>
              </Button>
            ))}
            {renderBulkActions?.(selectedRowsData, () => setRowSelection({}))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
            <Switch
              checked={showSelectedOnly}
              onCheckedChange={(checked) =>
                setShowSelectedOnly(Boolean(checked))
              }
              aria-label="Show all selected"
            />
            <span>Show all selected</span>
          </label>
        </div>
      )}

      {/* Honest Forbidden / Error States */}
      {forbidden ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <LockIcon
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <h3 className="text-sm font-medium text-foreground">
              Access restricted
            </h3>
            <p className="text-xs text-muted-foreground">
              You do not have permission to view these records.
            </p>
          </div>
          {onRetry && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRetry}
            >
              Request access
            </Button>
          )}
        </div>
      ) : effectiveError ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
        >
          <AlertTriangleIcon
            className="size-8 text-destructive"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <h3 className="text-sm font-medium text-foreground">
              Could not load records
            </h3>
            <p className="text-xs text-muted-foreground">{effectiveError}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              if (cache) void swr.refresh();
              else if (onRetry) onRetry();
            }}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Mobile Card View (< 640px) */}
          {features.mobileCardView && !effectiveLoading && !isEmpty && (
            <div className="flex flex-col divide-y divide-grid-border sm:hidden">
              {leafRows.map((row) => {
                const primaryCols = visibleColumns.filter(
                  (c) =>
                    c.id !== "__select" &&
                    c.id !== "__row_number" &&
                    c.id !== "__expand" &&
                    c.id !== "actions",
                );
                const firstCol = primaryCols[0];
                const restCols = primaryCols.slice(1, 5);
                return (
                  <div
                    key={row.id}
                    className={cn(
                      "flex flex-col gap-2 px-3 py-3",
                      onRowClick && "cursor-pointer hover:bg-surface-hover",
                    )}
                    onClick={() => onRowClick?.(row.original)}
                  >
                    {firstCol && (
                      <div className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
                        <div className="min-w-0 flex-1">
                          {renderCellContent(row, firstCol)}
                        </div>
                        {renderRowActions && (
                          <div onClick={(e) => e.stopPropagation()}>
                            {renderRowActions(row.original)}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                      {restCols.map((col) => {
                        const def =
                          col.columnDef as unknown as DataGridColumnDef<
                            Record<string, unknown>
                          >;
                        return (
                          <div key={col.id} className="flex flex-col gap-0.5">
                            <span className="text-xs text-muted-foreground">
                              {def.meta?.label ?? col.id}
                            </span>
                            <div className="text-xs text-foreground">
                              {renderCellContent(row, col)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Desktop / Tablet DataGrid Table */}
          {isEmpty ? (
            <div
              data-slot="data-grid-empty"
              className="flex w-full min-w-0 flex-col items-center justify-center overflow-hidden px-4 py-12 text-center"
            >
              {hasActiveGridFilter ? (
                <div className="flex w-full min-w-0 max-w-md flex-col items-center justify-center gap-3">
                  <Illustration name="system-search-empty" size="sm" />
                  <div className="flex w-full min-w-0 flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">
                      No matching results
                    </p>
                    <p className="mx-auto w-full min-w-0 max-w-sm break-words text-xs text-muted-foreground">
                      {globalFilter.trim()
                        ? `No records matching "${globalFilter.trim()}"${filterClauses.length > 0 ? ` with ${filterClauses.length} active filter${filterClauses.length === 1 ? "" : "s"}` : ""}.`
                        : `No records match your ${filterClauses.length || columnFilters.length} active filter${(filterClauses.length || columnFilters.length) === 1 ? "" : "s"}.`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setFilterClauses([]);
                      setColumnFilters([]);
                      setGlobalFilter("");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : emptyContent ? (
                <div className="flex w-full min-w-0 max-w-md flex-col items-center justify-center text-center">
                  {emptyContent}
                </div>
              ) : (
                <div className="flex w-full min-w-0 max-w-md flex-col items-center justify-center gap-2.5">
                  <p className="w-full min-w-0 break-words text-sm font-semibold text-foreground">
                    {emptyTitle}
                  </p>
                  {emptyDescription && (
                    <p className="mx-auto w-full min-w-0 max-w-sm break-words text-xs text-muted-foreground">
                      {emptyDescription}
                    </p>
                  )}
                  {emptyActionLabel && onEmptyAction && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={onEmptyAction}
                    >
                      {emptyActionLabel}
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              ref={scrollRef}
              data-slot="data-grid-scroll"
              data-fullscreen={isFullscreen ? "true" : undefined}
              tabIndex={
                features.spreadsheetNav || features.inlineEdit ? 0 : undefined
              }
              onKeyDown={
                features.spreadsheetNav || features.inlineEdit
                  ? onKeyDown
                  : undefined
              }
              className={cn(
                "cd-grid-scroll focus-visible:outline-none",
                features.mobileCardView &&
                  !effectiveLoading &&
                  !isEmpty &&
                  "hidden sm:block",
              )}
            >
              <table
                role="grid"
                aria-label={ariaLabel}
                aria-rowcount={effectiveTotal}
                aria-colcount={visibleColumns.length}
                data-density={densityState}
                style={{
                  ...columnSizeVars,
                  width: table.getTotalSize(),
                  minWidth: "100%",
                }}
                className={cn("cd-grid-table text-table", tableClassName)}
              >
                <colgroup>
                  {visibleColumns.map((col) => (
                    <col
                      key={col.id}
                      style={{
                        width: `calc(var(--col-${col.id}-size) * 1px)`,
                      }}
                    />
                  ))}
                </colgroup>
                <thead
                  className={cn(
                    "bg-grid-header-bg",
                    features.stickyHeader && "sticky top-0 z-20",
                  )}
                >
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr
                      key={headerGroup.id}
                      className="border-b border-grid-border-strong"
                    >
                      {headerGroup.headers.map((header) => {
                        const col = header.column;
                        const def =
                          col.columnDef as unknown as DataGridColumnDef<
                            Record<string, unknown>
                          >;
                        const meta = def.meta;
                        const pinned = getPinnedColumnStyles(
                          col,
                          isScrolledLeft,
                          isScrolledRight,
                          true,
                        );
                        const isSorted = col.getIsSorted();
                        const canSort = col.getCanSort();
                        const canResize = col.getCanResize();
                        const canReorder =
                          features.columnReordering &&
                          def.reorderable !== false &&
                          col.id !== "__select" &&
                          col.id !== "__row_number" &&
                          col.id !== "__expand" &&
                          col.id !== "actions";

                        const refCfg = meta?.reference ?? def.reference;
                        const columnHref =
                          refCfg?.columnHref ??
                          (refCfg
                            ? entityRoutes.resolveRegisterHref(refCfg.entity)
                            : null);

                        const dropClass =
                          dropIndicator?.colId === col.id
                            ? dropIndicator.edge === "before"
                              ? "cd-grid-drop-before"
                              : "cd-grid-drop-after"
                            : undefined;

                        return (
                          <th
                            key={header.id}
                            scope="col"
                            colSpan={header.colSpan}
                            data-col-id={col.id}
                            data-pinned={pinned.pinnedSide || undefined}
                            aria-sort={
                              isSorted === "asc"
                                ? "ascending"
                                : isSorted === "desc"
                                  ? "descending"
                                  : canSort
                                    ? "none"
                                    : undefined
                            }
                            style={{
                              ...pinned.style,
                              ...(features.stickyHeader ? { top: 0 } : {}),
                            }}
                            draggable={
                              canReorder && !columnResizing.isResizingColumn
                            }
                            onDragStart={(e) => {
                              if (!canReorder) return;
                              setDraggedColId(col.id);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", col.id);
                            }}
                            onDragOver={(e) => {
                              if (
                                !canReorder ||
                                !draggedColId ||
                                draggedColId === col.id
                              ) {
                                return;
                              }
                              e.preventDefault();
                              const rect =
                                e.currentTarget.getBoundingClientRect();
                              const edge =
                                e.clientX < rect.left + rect.width / 2
                                  ? "before"
                                  : "after";
                              setDropIndicator({ colId: col.id, edge });
                            }}
                            onDragLeave={() => {
                              setDropIndicator((prev) =>
                                prev?.colId === col.id ? null : prev,
                              );
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const source =
                                draggedColId ||
                                e.dataTransfer.getData("text/plain");
                              const edge = dropIndicator?.edge ?? "before";
                              if (source && canReorder) {
                                handleColumnDrop(source, col.id, edge);
                              }
                              setDraggedColId(null);
                              setDropIndicator(null);
                            }}
                            onDragEnd={() => {
                              setDraggedColId(null);
                              setDropIndicator(null);
                            }}
                            onContextMenu={(e) => {
                              if (!features.contextMenu) return;
                              e.preventDefault();
                              setContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                columnId: col.id,
                                columnLabel: meta?.label ?? col.id,
                              });
                            }}
                            className={cn(
                              "group/th relative select-none whitespace-nowrap border-b border-grid-border-strong bg-grid-header-bg px-3 text-left align-middle font-medium text-xs text-foreground/85",
                              col.id === primaryDataColId
                                ? "border-e border-grid-border-strong"
                                : col.id !== "actions" &&
                                    "border-e border-grid-cell-divider last:border-e-0",
                              showGridlines &&
                                col.id !== primaryDataColId &&
                                "border-e border-grid-border last:border-e-0",
                              meta?.rightAlign && "text-right",
                              meta?.headerClassName,
                              pinned.edgeClass,
                              dropClass,
                            )}
                          >
                            <div
                              className={cn(
                                "flex min-w-0 items-center gap-1",
                                meta?.rightAlign && "justify-end",
                              )}
                            >
                              {canSort ? (
                                <button
                                  type="button"
                                  onClick={col.getToggleSortingHandler()}
                                  className={cn(
                                    "inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left text-xs font-medium text-foreground/85 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    meta?.rightAlign &&
                                      "justify-end text-right",
                                  )}
                                >
                                  <ColumnTypeIcon
                                    dataType={meta?.dataType ?? def.dataType}
                                  />
                                  <span className="truncate">
                                    {header.isPlaceholder
                                      ? null
                                      : flexRender(
                                          col.columnDef.header,
                                          header.getContext(),
                                        )}
                                  </span>
                                  {isSorted === "asc" ? (
                                    <ChevronUpIcon
                                      className="size-3.5 shrink-0 text-primary"
                                      aria-hidden="true"
                                    />
                                  ) : isSorted === "desc" ? (
                                    <ChevronDownIcon
                                      className="size-3.5 shrink-0 text-primary"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                </button>
                              ) : (
                                <div
                                  className={cn(
                                    "inline-flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs font-medium text-foreground/85",
                                    meta?.rightAlign && "justify-end",
                                  )}
                                >
                                  <ColumnTypeIcon
                                    dataType={meta?.dataType ?? def.dataType}
                                  />
                                  <span className="truncate">
                                    {header.isPlaceholder
                                      ? null
                                      : flexRender(
                                          col.columnDef.header,
                                          header.getContext(),
                                        )}
                                  </span>
                                </div>
                              )}

                              {col.getIsFiltered() && (
                                <FilterIcon
                                  className="size-3 shrink-0 text-primary"
                                  aria-label="Filtered column"
                                />
                              )}

                              {features.contextMenu &&
                                col.id !== "__row_number" &&
                                col.id !== "__select" &&
                                col.id !== "__expand" &&
                                col.id !== "actions" && (
                                  <button
                                    type="button"
                                    aria-label={`Column menu for ${meta?.label ?? col.id}`}
                                    aria-haspopup="menu"
                                    aria-expanded={
                                      contextMenu?.columnId === col.id
                                    }
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (contextMenu?.columnId === col.id) {
                                        setContextMenu(null);
                                        return;
                                      }
                                      const rect =
                                        e.currentTarget
                                          .closest("th")
                                          ?.getBoundingClientRect() ??
                                        e.currentTarget.getBoundingClientRect();
                                      setContextMenu({
                                        x: rect.left,
                                        y: rect.bottom + 4,
                                        columnId: col.id,
                                        columnLabel: meta?.label ?? col.id,
                                      });
                                    }}
                                    className={cn(
                                      "inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-opacity hover:bg-surface-hover hover:text-foreground hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      contextMenu?.columnId === col.id
                                        ? "bg-surface-hover text-foreground opacity-100"
                                        : "opacity-0 group-hover/th:opacity-70",
                                    )}
                                  >
                                    <ChevronDownIcon
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}

                              {columnHref && (
                                <a
                                  href={columnHref}
                                  title={
                                    refCfg?.columnLabel ??
                                    "Open master register"
                                  }
                                  aria-label={
                                    refCfg?.columnLabel ??
                                    "Open master register"
                                  }
                                  onMouseEnter={() =>
                                    entityRoutes.onPrefetch?.(columnHref)
                                  }
                                  onFocus={() =>
                                    entityRoutes.onPrefetch?.(columnHref)
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (
                                      e.metaKey ||
                                      e.ctrlKey ||
                                      e.altKey ||
                                      e.button !== 0
                                    ) {
                                      return;
                                    }
                                    if (entityRoutes.onNavigate) {
                                      e.preventDefault();
                                      entityRoutes.onNavigate(columnHref, e);
                                    }
                                  }}
                                  className="cd-ref-jump inline-flex size-6 shrink-0 items-center justify-center rounded-control text-muted-foreground hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <ArrowUpRightIcon
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}
                            </div>

                            {canResize && (
                              <div
                                role="separator"
                                tabIndex={0}
                                aria-orientation="vertical"
                                aria-label={`Resize column ${meta?.label ?? col.id}`}
                                aria-valuemin={def.minSize ?? 60}
                                aria-valuemax={def.maxSize ?? 800}
                                aria-valuenow={Math.round(col.getSize())}
                                data-resizing={
                                  col.getIsResizing() ? "true" : undefined
                                }
                                onMouseDown={header.getResizeHandler()}
                                onTouchStart={header.getResizeHandler()}
                                onKeyDown={(e) => {
                                  if (
                                    e.key !== "ArrowLeft" &&
                                    e.key !== "ArrowRight"
                                  ) {
                                    return;
                                  }
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const step = e.shiftKey ? 32 : 12;
                                  const delta =
                                    e.key === "ArrowRight" ? step : -step;
                                  setColumnSizing((prev) => {
                                    const current =
                                      prev[col.id] ?? col.getSize();
                                    const min = def.minSize ?? 60;
                                    const max = def.maxSize ?? 800;
                                    const next = Math.max(
                                      min,
                                      Math.min(max, current + delta),
                                    );
                                    return { ...prev, [col.id]: next };
                                  });
                                }}
                                onClick={(e) => e.stopPropagation()}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  autoFitColumn(
                                    col.id,
                                    def.minSize,
                                    def.maxSize,
                                  );
                                }}
                                className="cd-grid-resizer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>

                {effectiveLoading && rows.length === 0 ? (
                  <tbody>
                    {Array.from({ length: loadingRows }).map((_, rIdx) => (
                      <tr
                        key={`skeleton-${rIdx}`}
                        className="border-b border-grid-border last:border-b-0"
                      >
                        {visibleColumns.map((col) => {
                          const def =
                            col.columnDef as unknown as DataGridColumnDef<
                              Record<string, unknown>
                            >;
                          return (
                            <td
                              key={col.id}
                              style={{
                                width: `calc(var(--col-${col.id}-size) * 1px)`,
                              }}
                              className="px-3 py-2.5"
                            >
                              {def.meta?.skeleton ?? (
                                <Skeleton className="h-4 w-full" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ) : (
                  <tbody>
                    {useVirtualWindow && paddingTop > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={visibleColSpan}
                          style={{ height: `${paddingTop}px`, padding: 0 }}
                        />
                      </tr>
                    )}

                    {(useVirtualWindow
                      ? virtualRows.map((vRow) => ({
                          row: rows[vRow.index]!,
                          index: vRow.index,
                        }))
                      : rows.map((row, index) => ({ row, index }))
                    ).map(({ row, index }) => {
                      if (!row) return null;

                      // Grouped header row
                      if (row.getIsGrouped()) {
                        const groupCol = visibleColumns.find(
                          (c) => c.id === row.groupingColumnId,
                        );
                        const groupDef = groupCol?.columnDef as unknown as
                          | DataGridColumnDef<Record<string, unknown>>
                          | undefined;
                        const groupLabel =
                          groupDef?.meta?.label ??
                          row.groupingColumnId ??
                          "Group";

                        // Compute Indian-formatted group sums for numeric/currency columns
                        const groupSums = visibleColumns
                          .map((col) => {
                            const cDef =
                              col.columnDef as unknown as DataGridColumnDef<
                                Record<string, unknown>
                              >;
                            const isMoneyOrNum =
                              cDef.meta?.dataType === "currency" ||
                              cDef.meta?.dataType === "number" ||
                              cDef.meta?.aggregate === "sum" ||
                              cDef.aggregate === "sum";
                            if (!isMoneyOrNum) return null;
                            const sum = row.subRows.reduce((acc, sub) => {
                              const raw = sub.original[col.id];
                              if (
                                raw === null ||
                                raw === undefined ||
                                raw === ""
                              ) {
                                return acc;
                              }
                              try {
                                return acc.plus(new Decimal(String(raw)));
                              } catch {
                                return acc;
                              }
                            }, new Decimal(0));
                            const symbol =
                              cDef.meta?.currencySymbol ??
                              cDef.currencySymbol ??
                              (cDef.meta?.dataType === "currency"
                                ? "₹"
                                : undefined);
                            return {
                              label: cDef.meta?.label ?? col.id,
                              value: formatIndianDecimal(sum, 2, symbol),
                            };
                          })
                          .filter(
                            (x): x is { label: string; value: string } =>
                              x !== null,
                          );

                        return (
                          <tr
                            key={row.id}
                            className="border-b border-grid-border bg-surface-secondary/70"
                          >
                            <td
                              colSpan={visibleColSpan}
                              className="px-3 py-2 text-sm font-medium text-foreground"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <button
                                  type="button"
                                  onClick={row.getToggleExpandedHandler()}
                                  className="inline-flex items-center gap-2 rounded-control text-left font-medium hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {row.getIsExpanded() ? (
                                    <ChevronDownIcon
                                      className="size-4 text-muted-foreground"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ChevronRightIcon
                                      className="size-4 text-muted-foreground"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="text-xs text-muted-foreground">
                                    {groupLabel}:
                                  </span>
                                  <span>
                                    {String(row.groupingValue ?? "Unassigned")}
                                  </span>
                                  <Badge variant="secondary">
                                    {row.subRows.length}
                                  </Badge>
                                </button>

                                {groupSums.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-muted-foreground">
                                    {groupSums.map((gs) => (
                                      <span key={gs.label}>
                                        {gs.label}:{" "}
                                        <strong className="font-semibold text-foreground">
                                          {gs.value}
                                        </strong>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const rowId = String(row.id);
                      const isRowSelected = row.getIsSelected();
                      const isRowExpanded =
                        features.rowExpansion && row.getIsExpanded();

                      return (
                        <React.Fragment key={row.id}>
                          <tr
                            role="row"
                            aria-rowindex={index + 1}
                            aria-selected={isRowSelected || undefined}
                            data-state={isRowSelected ? "selected" : undefined}
                            onClick={() => onRowClick?.(row.original)}
                            className={cn(
                              "group group/row border-b border-grid-border last:border-b-0 transition-colors",
                              onRowClick && "cursor-pointer",
                              showZebra && index % 2 === 1
                                ? "bg-surface-secondary/35"
                                : "bg-card",
                              "hover:bg-grid-row-hover",
                              isRowSelected && "bg-grid-row-selected",
                            )}
                          >
                            {row.getVisibleCells().map((cell, colIndex) => {
                              const col = cell.column;
                              const def =
                                col.columnDef as unknown as DataGridColumnDef<
                                  Record<string, unknown>
                                >;
                              const meta = def.meta;
                              const pinned = getPinnedColumnStyles(
                                col,
                                isScrolledLeft,
                                isScrolledRight,
                              );
                              const cellId = `${rowId}:${col.id}`;
                              const editState = cellEdits[cellId];
                              const isCellEditing =
                                inlineEditingCellId === cellId;
                              const isUtilityCell =
                                col.id === "__select" ||
                                col.id === "__row_number" ||
                                col.id === "__expand" ||
                                col.id === "actions";
                              const isCellFocused =
                                !isUtilityCell &&
                                focusedCell.rowId === rowId &&
                                focusedCell.columnId === col.id;
                              const inRange =
                                features.spreadsheetNav &&
                                rangeSelectionUtils.isCellInRange(
                                  rangeSelection,
                                  rowId,
                                  col.id,
                                  rowIds,
                                  visibleColumnIds,
                                );
                              const editableCell = isCellEditable(
                                col.id,
                                row.original,
                              );

                              return (
                                <td
                                  key={col.id}
                                  role="gridcell"
                                  aria-colindex={colIndex + 1}
                                  aria-selected={
                                    isCellFocused || inRange || undefined
                                  }
                                  data-col-id={col.id}
                                  data-cell-id={cellId}
                                  data-pinned={pinned.pinnedSide || undefined}
                                  style={pinned.style}
                                  onMouseDown={(e) => {
                                    if (e.button === 0 && !isUtilityCell) {
                                      if (
                                        features.spreadsheetNav ||
                                        features.inlineEdit
                                      ) {
                                        onCellMouseDown(
                                          rowId,
                                          col.id,
                                          e.shiftKey,
                                        );
                                      } else {
                                        setFocusedCell({
                                          rowId,
                                          columnId: col.id,
                                          isEditing: false,
                                        });
                                      }
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (
                                      e.shiftKey &&
                                      (e.key === " " || e.code === "Space") &&
                                      !isUtilityCell &&
                                      !isCellEditing
                                    ) {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      const rawVal = getCellValue(
                                        rowId,
                                        col.id,
                                      );
                                      setExpandedCell({
                                        rowId,
                                        columnId: col.id,
                                        label:
                                          meta?.label ??
                                          meta?.headerTitle ??
                                          col.id,
                                        value:
                                          rawVal === null ||
                                          rawVal === undefined
                                            ? "—"
                                            : typeof rawVal === "object"
                                              ? JSON.stringify(rawVal, null, 2)
                                              : String(rawVal),
                                      });
                                    }
                                  }}
                                  onMouseEnter={(e) => {
                                    if (
                                      e.buttons === 1 &&
                                      features.spreadsheetNav
                                    ) {
                                      onCellMouseEnter(
                                        rowId,
                                        col.id,
                                        e.buttons,
                                      );
                                    }
                                  }}
                                  onDoubleClick={() => {
                                    if (editableCell) {
                                      handleStartEdit(rowId, col.id);
                                    }
                                  }}
                                  onContextMenu={(e) => {
                                    if (!features.contextMenu) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setContextMenu({
                                      x: e.clientX,
                                      y: e.clientY,
                                      columnId: col.id,
                                      columnLabel: meta?.label ?? col.id,
                                      rowId,
                                    });
                                  }}
                                  className={cn(
                                    "relative min-w-0 overflow-hidden text-ellipsis whitespace-nowrap px-3 align-middle text-label",
                                    pinned.pinnedSide &&
                                      "bg-card group-hover:bg-grid-row-hover group-data-[state=selected]:bg-grid-row-selected",
                                    col.id === primaryDataColId
                                      ? "border-e border-grid-border-strong"
                                      : !isUtilityCell &&
                                          "border-e border-grid-cell-divider last:border-e-0",
                                    showGridlines &&
                                      col.id !== primaryDataColId &&
                                      "border-e border-grid-border last:border-e-0",
                                    (meta?.rightAlign || meta?.tabularNums) &&
                                      "tabular-nums",
                                    meta?.rightAlign && "text-right",
                                    meta?.cellClassName,
                                    inRange && "bg-primary/8",
                                    isCellFocused &&
                                      "ring-2 ring-inset ring-grid-cell-focus",
                                    isCellEditing && "bg-card p-1",
                                    editState?.error &&
                                      "ring-2 ring-inset ring-destructive",
                                    "group/cell",
                                    pinned.edgeClass,
                                  )}
                                >
                                  {renderCellContent(row, col)}
                                  {!isUtilityCell &&
                                    !isCellEditing &&
                                    isCellFocused &&
                                    !meta?.rightAlign &&
                                    (meta?.dataType === "text" ||
                                      meta?.dataType === "title" ||
                                      meta?.dataType === "longText" ||
                                      meta?.dataType === "note" ||
                                      meta?.dataType === "party" ||
                                      meta?.dataType === "reference") && (
                                      <button
                                        type="button"
                                        title="Expand cell · Shift+Space"
                                        aria-label={`Expand ${meta?.label ?? col.id}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const rawVal = getCellValue(
                                            rowId,
                                            col.id,
                                          );
                                          setExpandedCell({
                                            rowId,
                                            columnId: col.id,
                                            label:
                                              meta?.label ??
                                              meta?.headerTitle ??
                                              col.id,
                                            value:
                                              rawVal === null ||
                                              rawVal === undefined
                                                ? "—"
                                                : typeof rawVal === "object"
                                                  ? JSON.stringify(
                                                      rawVal,
                                                      null,
                                                      2,
                                                    )
                                                  : String(rawVal),
                                          });
                                        }}
                                        className="absolute end-1 top-1 z-10 inline-flex size-6 items-center justify-center rounded-sm bg-card/95 text-primary shadow-100 hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        <ExpandCellIcon
                                          className="size-3"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    )}
                                  {editableCell &&
                                    !isCellEditing &&
                                    features.inlineEdit && (
                                      <button
                                        type="button"
                                        aria-label={`Edit ${meta?.label ?? col.id}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleStartEdit(rowId, col.id);
                                        }}
                                        className="absolute end-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center rounded-md bg-linear-to-l from-grid-row-hover via-grid-row-hover to-transparent pl-1 text-muted-foreground opacity-0 pointer-events-none transition-opacity group-hover/cell:opacity-100 group-hover/cell:pointer-events-auto group-focus-within/cell:opacity-100 group-focus-within/cell:pointer-events-auto hover:text-foreground"
                                      >
                                        <EditIcon
                                          className="size-3.5"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    )}
                                  {editState?.isSaving && (
                                    <span className="absolute inset-0 flex items-center justify-center bg-card/80">
                                      <LoaderIcon
                                        className="size-3.5 animate-spin text-primary"
                                        aria-hidden="true"
                                      />
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>

                          {isRowExpanded && renderRowExpansion && (
                            <tr className="border-b border-grid-border bg-surface-secondary/35">
                              <td colSpan={visibleColSpan} className="p-4">
                                {renderRowExpansion(row.original)}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}

                    {features.ghostAddRow && onAddRow && (
                      <GhostAddRow
                        table={
                          table as unknown as UnifiedTableInstance<
                            Record<string, unknown>
                          >
                        }
                        requiredFields={requiredFields}
                        editable={features.inlineEdit}
                        showGridlines={showGridlines}
                        isScrolledLeft={isScrolledLeft}
                        isScrolledRight={isScrolledRight}
                        onAddRow={onAddRow}
                      />
                    )}

                    {useVirtualWindow && paddingBottom > 0 && (
                      <tr aria-hidden="true">
                        <td
                          colSpan={visibleColSpan}
                          style={{ height: `${paddingBottom}px`, padding: 0 }}
                        />
                      </tr>
                    )}
                  </tbody>
                )}

                {features.footerAggregates && !effectiveLoading && !isEmpty && (
                  <AggregateFooter
                    visibleColumns={visibleColumns}
                    rows={leafRows.map((r) => r.original)}
                    totalCount={displayTotal}
                    overrides={aggregateOverrides}
                    onOverrideChange={(colId, fn) =>
                      setAggregateOverrides((prev) => ({
                        ...prev,
                        [colId]: fn,
                      }))
                    }
                    showGridlines={showGridlines}
                    showRowCount={true}
                    getPinnedStyle={(col) =>
                      getPinnedColumnStyles(
                        col,
                        isScrolledLeft,
                        isScrolledRight,
                      )
                    }
                    getRowValue={getRowFieldValue}
                    getRowValueAt={(rowIdx, colId) => {
                      const row = leafRows[rowIdx];
                      if (!row) return undefined;
                      const col = table.getColumn(colId);
                      const def = col?.columnDef as unknown as
                        DataGridColumnDef<Record<string, unknown>> | undefined;
                      const aggExtractor =
                        def?.aggregateValue ?? def?.meta?.aggregateValue;
                      if (aggExtractor) return aggExtractor(row.original);
                      return row.getValue(colId);
                    }}
                  />
                )}
              </table>
            </div>
          )}
        </>
      )}

      {/* Bulk actions are rendered inline above the table when selectedCount > 0 */}

      {/* Airtable signature + Add row button when onAddRow is provided without inline ghostAddRow */}
      {onAddRow && !features.ghostAddRow && !effectiveLoading && (
        <div className="flex items-center border-t border-grid-border bg-card px-2 py-1">
          <Button
            type="button"
            size="sm"
            shape="control"
            variant="tertiary"
            className="h-6 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => void onAddRow({})}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
      )}

      {/* Slim Pagination Strip — hidden completely when all rows fit on 1 page */}
      {showPagination &&
        features.pagination &&
        !effectiveLoading &&
        displayTotal > 0 &&
        (displayTotal > pagination.pageSize || pageCount > 1) && (
          <div
            data-slot="data-grid-footer"
            className="flex h-8 flex-wrap items-center justify-between gap-2 border-t border-grid-border bg-card px-3 text-xs text-muted-foreground"
          >
            <span className="tabular-nums">
              Showing{" "}
              <strong className="font-medium text-foreground">
                {pageStart.toLocaleString("en-IN")}–
                {pageEnd.toLocaleString("en-IN")}
              </strong>{" "}
              of{" "}
              <strong className="font-medium text-foreground">
                {displayTotal.toLocaleString("en-IN")}
              </strong>
              {cache && swr.totalEstimated ? " (approx.)" : ""}
            </span>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span>Rows:</span>
                <Select
                  value={String(pagination.pageSize)}
                  onValueChange={(v) => {
                    const parsed = Number(v);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      table.setPageSize(parsed);
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Rows per page"
                    className="h-6 w-16 px-2 text-xs tabular-nums"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {pageSizeOptions.map((sz) => (
                      <SelectItem key={sz} value={String(sz)}>
                        {sz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {pageCount > 1 && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    shape="control"
                    variant="tertiary"
                    aria-label="Previous page"
                    className="size-6"
                    disabled={!table.getCanPreviousPage()}
                    onClick={() => table.previousPage()}
                  >
                    <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                  <span className="px-1 tabular-nums text-foreground">
                    {pagination.pageIndex + 1} / {pageCount}
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    shape="control"
                    variant="tertiary"
                    aria-label="Next page"
                    className="size-6"
                    disabled={!table.getCanNextPage()}
                    onClick={() => table.nextPage()}
                  >
                    <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

      {/* Context Menu */}
      {features.contextMenu && contextMenu && (
        <GridContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          features={features}
          canUndo={canUndo}
          canRedo={canRedo}
          columnPinned={
            contextMenu.columnId
              ? (table.getColumn(contextMenu.columnId)?.getIsPinned() ?? false)
              : false
          }
          showGridlines={showGridlines}
          showZebra={showZebra}
          onSortAsc={(colId) => table.getColumn(colId)?.toggleSorting(false)}
          onSortDesc={(colId) => table.getColumn(colId)?.toggleSorting(true)}
          onClearSort={(colId) => table.getColumn(colId)?.clearSorting()}
          onFilterColumn={(colId) => {
            setFilterClauses([
              ...filterClauses,
              { id: colId, operator: "isNotEmpty", value: null },
            ]);
          }}
          onPinLeft={(colId) => handlePinColumn(colId, "left")}
          onPinRight={(colId) => handlePinColumn(colId, "right")}
          onUnpin={(colId) => handlePinColumn(colId, false)}
          onAutoSize={(colId) => autoFitColumn(colId)}
          onHideColumn={(colId) =>
            setColumnVisibility((prev) => ({ ...prev, [colId]: false }))
          }
          onCopy={() => void handleCopyTsv()}
          onPaste={() => void handlePasteTsv()}
          onFillDown={handleFillDown}
          onFillRight={handleFillRight}
          onUndo={() => {
            const act = undoAction();
            if (act) applyUndoRedoAction(act, false);
          }}
          onRedo={() => {
            const act = redoAction();
            if (act) applyUndoRedoAction(act, true);
          }}
          onToggleGridlines={setShowGridlines}
          onToggleZebra={setShowZebra}
        />
      )}

      {/* Expand Cell Dialog (Shift+Space) */}
      <Dialog
        open={Boolean(expandedCell)}
        onOpenChange={(open) => {
          if (!open) setExpandedCell(null);
        }}
      >
        <DialogPopup className="max-w-xl p-5 flex flex-col gap-3">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-foreground">
              {expandedCell?.label ?? "Cell details"}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-96 overflow-auto rounded-lg bg-surface-secondary p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
            {expandedCell?.value}
          </div>
        </DialogPopup>
      </Dialog>

      {/* Keyboard Shortcuts Overlay */}
      {keyboardShortcuts && features.shortcutsOverlay && (
        <KeyboardShortcutsOverlay
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          shortcuts={DEFAULT_DATAGRID_SHORTCUTS}
        />
      )}
    </div>
  );
});

DataGridImpl.displayName = "DataGrid";

export type DataGridComponent = <
  TData extends RowData = Record<string, unknown>,
>(
  props: DataGridProps<TData> & { ref?: React.Ref<DataGridRef<TData>> },
) => React.ReactElement;

export const DataGrid = DataGridImpl as unknown as DataGridComponent;

export default DataGrid;
