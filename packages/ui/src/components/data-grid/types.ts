"use client";

import type {
  ColumnDef,
  SortingState,
  RowSelectionState,
} from "@tanstack/react-table-v8";

declare module "@tanstack/react-table-v8" {
  interface ColumnMeta<TData, TValue> {
    label?: string;
    dataType?: ColumnDataType;
    rightAlign?: boolean;
    tabularNums?: boolean;
    statusVariants?: Record<
      string,
      "default" | "success" | "warning" | "destructive" | "secondary"
    >;
    currencySymbol?: string;
    stickyOnMobile?: boolean;
    /** Whether this column is pinned (left/right) */
    pinned?: "left" | "right";
    /** Whether this column can be resized */
    resizable?: boolean;
    /** Whether this column can be reordered */
    reorderable?: boolean;
    /** Whether this column is a row number gutter */
    isRowNumber?: boolean;
    /** Whether this column is an expand column */
    isExpand?: boolean;
    /** Cell type for specialized rendering/editing */
    cellType?: CellType;
    /** Cell type configuration */
    cellTypeConfig?: CellTypeConfig;
    /** Custom cell renderer */
    cellRenderer?: (props: CellRendererProps<TData, TValue>) => React.ReactNode;
    /** Custom cell editor */
    cellEditor?: (props: CellEditorProps<TData, TValue>) => React.ReactNode;
    /** Whether the column is editable */
    editable?: boolean;
    /** Edit validation function */
    validateEdit?: (value: TValue, row: TData) => string | null;
    /** Aggregate function for footer */
    aggregate?: AggregateFunction;
    /** Grouping configuration */
    group?: GroupConfig;
  }
}

/**
 * Column data types that determine filter operators and display format.
 */
export type ColumnDataType =
  | "text"
  | "number"
  | "date"
  | "currency"
  | "status"
  | "enum"
  | "boolean"
  | "documentNumber"
  | "party"
  | "percent"
  | "quantity"
  | "dateTime"
  | "reference"
  | "avatar"
  | "attachment"
  | "progress"
  | "sparkline"
  | "rating"
  | "drCrBalance"
  | "ageingBucket"
  | "stockLevel"
  | "gstRate";

/**
 * Cell types for specialized rendering and editing.
 */
export type CellType =
  | "text"
  | "longText"
  | "number"
  | "money"
  | "quantity"
  | "percent"
  | "date"
  | "dateTime"
  | "boolean"
  | "status"
  | "tags"
  | "reference"
  | "avatar"
  | "attachment"
  | "progress"
  | "sparkline"
  | "rating"
  | "drCrBalance"
  | "ageingBucket"
  | "stockLevel"
  | "gstRate"
  | "custom";

/**
 * Configuration for cell types.
 */
export interface CellTypeConfig {
  /** For quantity: unit of measure */
  unit?: string;
  /** For percent: decimal places */
  decimalPlaces?: number;
  /** For money: currency code (default: INR) */
  currency?: string;
  /** For reference: entity type to reference */
  referenceEntity?: string;
  /** For reference: create new on the go */
  allowCreate?: boolean;
  /** For progress: min/max values */
  min?: number;
  max?: number;
  /** For sparkline: data accessor */
  sparklineData?: string;
  /** For custom cell type: type identifier */
  customType?: string;
}

/**
 * Filter operators available per column data type.
 */
export type FilterOperator =
  | "contains"
  | "notContains"
  | "equals"
  | "notEquals"
  | "startsWith"
  | "endsWith"
  | "isEmpty"
  | "isNotEmpty"
  | "greaterThan"
  | "lessThan"
  | "greaterThanOrEqual"
  | "lessThanOrEqual"
  | "between"
  | "isBefore"
  | "isAfter"
  | "isOn"
  | "isBetween"
  | "isTrue"
  | "isFalse";

/**
 * Aggregate functions for footer/group totals.
 */
export type AggregateFunction =
  "sum" | "average" | "count" | "min" | "max" | "distinct" | "none";

/**
 * Group configuration.
 */
export interface GroupConfig {
  /** Field to group by */
  field: string;
  /** Aggregate functions for this group */
  aggregates?: AggregateFunction[];
  /** Whether group is expanded by default */
  expandedByDefault?: boolean;
}

/**
 * A single filter clause applied to a column.
 */
export interface FilterClause {
  id: string;
  operator: FilterOperator;
  value: string | number | (string | number)[] | null;
}

/**
 * Date range preset for quick date filtering.
 */
export type DatePreset =
  "today" | "thisWeek" | "thisMonth" | "thisFinancialYear" | "custom" | null;

/**
 * Table density presets.
 */
export type TableDensity = "comfortable" | "compact";

/**
 * Column config extends ColumnDef with accounting-specific metadata.
 */
export type DataGridColumnDef<TData> = ColumnDef<TData> & {
  label?: string;
  dataType?: ColumnDataType;
  rightAlign?: boolean;
  tabularNums?: boolean;
  hiddenByDefault?: boolean;
  filterable?: boolean;
  sortable?: boolean;
  pinnable?: boolean;
  resizable?: boolean;
  reorderable?: boolean;
  accessorKey?: string;
  enumValues?: Array<{ value: string; label: string }>;
  statusVariants?: Record<
    string,
    "default" | "success" | "warning" | "destructive" | "secondary"
  >;
  currencySymbol?: string;
  stickyOnMobile?: boolean;
  isRowNumber?: boolean;
  isExpand?: boolean;
  cellType?: CellType;
  cellTypeConfig?: CellTypeConfig;
  cellRenderer?: (props: CellRendererProps<TData>) => React.ReactNode;
  cellEditor?: (props: CellEditorProps<TData>) => React.ReactNode;
  editable?: boolean;
  validateEdit?: (value: unknown, row: TData) => string | null;
  aggregate?: AggregateFunction;
  group?: GroupConfig;
};

/**
 * Props passed to cell renderer.
 */
export interface CellRendererProps<TData = unknown, TValue = unknown> {
  value: TValue;
  row: TData;
  column: DataGridColumnDef<TData>;
  isEditing: boolean;
  isSelected: boolean;
  isFocused: boolean;
}

/**
 * Props passed to cell editor.
 */
export interface CellEditorProps<TData = unknown, TValue = unknown> {
  value: TValue;
  row: TData;
  column: DataGridColumnDef<TData>;
  onChange: (value: TValue) => void;
  onCommit: () => void;
  onCancel: () => void;
  isFocused: boolean;
}

/**
 * Sort direction alias.
 */
export type SortDirection = "asc" | "desc";

/**
 * A sort item with column ID and direction.
 */
export interface SortItem {
  id: string;
  desc: boolean;
}

/**
 * Pagination state for the table.
 */
export interface PaginationState {
  pageIndex: number;
  pageSize: number;
}

/**
 * Column visibility preset — named set of visible columns.
 */
export interface ColumnVisibilityPreset {
  name: string;
  columns: string[];
}

/**
 * Row expansion state.
 */
export interface RowExpansionState {
  expandedRows: Set<string>;
}

/**
 * Cell focus state for keyboard navigation.
 */
export interface CellFocusState {
  rowId: string | null;
  columnId: string | null;
  isEditing: boolean;
}

/**
 * Range selection state.
 */
export interface RangeSelectionState {
  startRowId: string | null;
  startColumnId: string | null;
  endRowId: string | null;
  endColumnId: string | null;
}

/**
 * State managed by useDataGridState hook.
 */
export interface DataGridState {
  sorting: SortingState;
  columnVisibility: Record<string, boolean>;
  rowSelection: RowSelectionState;
  columnFilters: Array<{ id: string; value: string | number }>;
  globalFilter: string;
  pagination: PaginationState;
  density: TableDensity;
  datePreset: DatePreset;
  rowExpansion: RowExpansionState;
  cellFocus: CellFocusState;
  rangeSelection: RangeSelectionState;
  showGridlines: boolean;
  showZebra: boolean;
  pinnedColumns: { left: string[]; right: string[] };
  columnOrder: string[];
  columnWidths: Record<string, number>;
}

/**
 * Grid query for server-side operations.
 */
export interface GridQuery {
  entity: string;
  view?: string;
  filters: FilterClause[];
  sort: SortItem[];
  group: string[];
  search: string;
  columns: string[];
  cursor: string | null;
  limit: number;
}

/**
 * Grid result from server.
 */
export interface GridResult<TData> {
  rows: TData[];
  nextCursor: string | null;
  total: number;
  totalEstimated: boolean;
  aggregates: Record<string, unknown>;
  groups: GroupResult[];
}

/**
 * Group result with subtotals.
 */
export interface GroupResult {
  field: string;
  value: string | number;
  rows: GridResult<unknown>;
  aggregates: Record<string, unknown>;
  expanded: boolean;
}

/**
 * Props for the DataGrid component.
 */
export interface DataGridProps<TData> {
  data: TData[];
  columns: DataGridColumnDef<TData>[];
  loading?: boolean;
  loadingRows?: number;
  error?: string | null;
  onRetry?: () => void;
  forbidden?: boolean;
  offline?: boolean;
  enableRowSelection?: boolean;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  enableMultiSort?: boolean;
  maxMultiSortColCount?: number;
  initialSorting?: SortingState;
  enablePagination?: boolean;
  manualPagination?: boolean;
  rowCount?: number;
  initialPagination?: PaginationState;
  pageSizeOptions?: number[];
  enableGlobalSearch?: boolean;
  enableColumnFilters?: boolean;
  enableColumnVisibility?: boolean;
  enableExport?: boolean;
  exportFileName?: string;
  density?: TableDensity;
  onDensityChange?: (density: TableDensity) => void;
  emptyContent?: React.ReactNode;
  enableStickyHeader?: boolean;
  showFilterBar?: boolean;
  showPagination?: boolean;
  showToolbar?: boolean;
  renderRowActions?: (row: TData) => React.ReactNode;
  renderBulkActions?: (selectedRows: TData[]) => React.ReactNode;
  className?: string;
  tableClassName?: string;
  ariaLabel?: string;
  showTotalCount?: boolean;
  totalCountLoading?: boolean;
  /** Enable row virtualization for large datasets */
  virtualized?: boolean;
  /** Row height for virtualization */
  rowHeight?: number;
  /** Enable column virtualization */
  columnVirtualized?: boolean;
  /** Enable inline editing */
  editable?: boolean;
  /** Row version field for optimistic locking */
  rowVersionField?: string;
  /** Callback when cell edit is committed */
  onCellEdit?: (
    rowId: string,
    columnId: string,
    value: unknown,
    rowVersion: number,
  ) => Promise<{ success: boolean; error?: string; newVersion?: number }>;
  /** Callback when row is expanded */
  onRowExpand?: (rowId: string, expanded: boolean) => void;
  /** Render expanded row content */
  renderRowExpansion?: (row: TData) => React.ReactNode;
  /** Enable row expansion */
  enableRowExpansion?: boolean;
  /** Keyboard shortcuts enabled */
  keyboardShortcuts?: boolean;
  /** Show keyboard shortcut overlay */
  showShortcutsOverlay?: boolean;
  /** Toolbar configuration */
  toolbar?: React.ReactNode | DataGridToolbarConfig;
  /** Server-side data fetching */
  serverSide?: boolean;
  /** Fetch function for server-side data */
  fetchData?: (query: GridQuery) => Promise<GridResult<TData>>;
  /** Export function for server-side export */
  exportData?: (query: GridQuery) => Promise<Blob>;
}

/**
 * Toolbar configuration.
 */
export interface DataGridToolbarConfig {
  showSearch?: boolean;
  showFilters?: boolean;
  showColumns?: boolean;
  showDensity?: boolean;
  showExport?: boolean;
  showGridlinesToggle?: boolean;
  showZebraToggle?: boolean;
  showFullscreen?: boolean;
  customActions?: Array<{
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    shortcut?: string;
  }>;
}

/**
 * Toolbar slot props.
 */
export interface DataGridToolbarProps {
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

/**
 * Pagination bar props.
 */
export interface DataGridPaginationProps {
  pageIndex: number;
  pageSize: number;
  pageCount: number;
  rowCount: number;
  rowCountLoading: boolean;
  pageSizeOptions: number[];
  previousPageEnabled: boolean;
  nextPageEnabled: boolean;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onFirstPage: () => void;
  onLastPage: () => void;
  onPageSizeChange: (size: number) => void;
  onPageIndexChange: (index: number) => void;
}

/**
 * CSV export options.
 */
export interface CsvExportOptions {
  fileName?: string;
  selectedOnly?: boolean;
  visibleColumnsOnly?: boolean;
  separator?: string;
}

/**
 * Filter operator groups for UI rendering.
 */
export interface FilterOperatorGroup {
  label: string;
  operators: FilterOperator[];
}

/**
 * Mapping of column data types to their available filter operators.
 */
export const FILTER_OPERATORS_BY_TYPE: Record<
  ColumnDataType,
  FilterOperator[]
> = {
  text: [
    "contains",
    "notContains",
    "equals",
    "notEquals",
    "startsWith",
    "endsWith",
    "isEmpty",
    "isNotEmpty",
  ],
  number: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  date: ["isOn", "isBefore", "isAfter", "isBetween", "isEmpty", "isNotEmpty"],
  currency: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  status: ["equals", "notEquals"],
  enum: ["equals", "notEquals"],
  boolean: ["isTrue", "isFalse"],
  documentNumber: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
  party: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
  percent: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  quantity: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  dateTime: [
    "isOn",
    "isBefore",
    "isAfter",
    "isBetween",
    "isEmpty",
    "isNotEmpty",
  ],
  reference: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
  avatar: [],
  attachment: ["isEmpty", "isNotEmpty"],
  progress: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  sparkline: [],
  rating: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  drCrBalance: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  ageingBucket: ["equals", "notEquals"],
  stockLevel: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "greaterThanOrEqual",
    "lessThanOrEqual",
    "between",
    "isEmpty",
    "isNotEmpty",
  ],
  gstRate: ["equals", "notEquals"],
};

/**
 * Default page size options.
 */
export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

/**
 * Default page size.
 */
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Default loading skeleton rows.
 */
export const DEFAULT_LOADING_ROWS = 8;

/**
 * Default row height for virtualization.
 */
export const DEFAULT_ROW_HEIGHT = 44;

/**
 * Keyboard shortcuts mapping.
 */
export interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  meta?: boolean;
  action: string;
  description: string;
}

export const DEFAULT_KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  { key: "ArrowUp", action: "moveUp", description: "Move up" },
  { key: "ArrowDown", action: "moveDown", description: "Move down" },
  { key: "ArrowLeft", action: "moveLeft", description: "Move left" },
  { key: "ArrowRight", action: "moveRight", description: "Move right" },
  { key: "Home", action: "moveToStart", description: "Move to row start" },
  { key: "End", action: "moveToEnd", description: "Move to row end" },
  {
    key: "Home",
    ctrl: true,
    action: "moveToFirstRow",
    description: "Move to first row",
  },
  {
    key: "End",
    ctrl: true,
    action: "moveToLastRow",
    description: "Move to last row",
  },
  { key: "PageUp", action: "pageUp", description: "Page up" },
  { key: "PageDown", action: "pageDown", description: "Page down" },
  { key: "Enter", action: "startEdit", description: "Start editing" },
  { key: "F2", action: "startEdit", description: "Start editing" },
  { key: "Escape", action: "cancelEdit", description: "Cancel editing" },
  {
    key: "Tab",
    action: "commitAndMoveRight",
    description: "Commit and move right",
  },
  {
    key: "Tab",
    shift: true,
    action: "commitAndMoveLeft",
    description: "Commit and move left",
  },
  {
    key: "Enter",
    shift: true,
    action: "commitAndMoveDown",
    description: "Commit and move down",
  },
  { key: "Delete", action: "clearCell", description: "Clear cell" },
  { key: "d", ctrl: true, action: "fillDown", description: "Fill down" },
  { key: "r", ctrl: true, action: "fillRight", description: "Fill right" },
  { key: "z", ctrl: true, action: "undo", description: "Undo" },
  { key: "Z", ctrl: true, shift: true, action: "redo", description: "Redo" },
  { key: "c", ctrl: true, action: "copy", description: "Copy selection" },
  { key: "v", ctrl: true, action: "paste", description: "Paste" },
  { key: "a", ctrl: true, action: "selectAll", description: "Select all" },
  { key: "?", action: "showShortcuts", description: "Show shortcuts" },
];
