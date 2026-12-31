"use client";

import type React from "react";
import type {
  ColumnDef,
  RowData,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import type { UnifiedTableFeatures, UnifiedTableInstance } from "./features";

export type EntityReferenceKind =
  | "stock_item"
  | "party"
  | "voucher"
  | "warehouse"
  | "ledger"
  | "cost_centre"
  | "profit_centre"
  | "purchase_order"
  | "gst_return"
  | "custom";

export interface ColumnReferenceConfig<TData> {
  /** Semantic entity type (resolved via app-wide EntityRouteProvider or custom href) */
  entity: EntityReferenceKind;
  /** Extracts the referenced record's ID from the row (e.g. row => row.itemId) */
  getId?: (row: TData) => string | null | undefined;
  /** Explicit override URL builder if not using the global entity route registry */
  getHref?: (row: TData, value: unknown) => string | null | undefined;
  /** Optional target URL for the COLUMN HEADER jump arrow (e.g. jump to /items master list) */
  columnHref?: string;
  /** Tooltip / aria-label for the cell jump arrow (e.g. "Open stock item") */
  cellLabel?: (row: TData, value: unknown) => string;
  /** Tooltip / aria-label for the column header jump arrow (e.g. "Open Stock Items register") */
  columnLabel?: string;
  /** Optional quick-peek handler (e.g. Shift+Click or secondary peek icon opens Sheet drawer) */
  onPeek?: (row: TData, id: string) => void;
  /** Show arrow subtly at all times instead of hover-reveal (default: false on desktop) */
  alwaysShowArrow?: boolean;
  /** Render style for the linked record reference (default: "chip" for FK columns) */
  variant?: "chip" | "inline";
  /** Enable click-through navigation to the referenced record (default: true when href resolves) */
  redirectEnabled?: boolean;
}

export interface EntityRouteResolver {
  resolveRecordHref: (entity: EntityReferenceKind, id: string) => string | null;
  resolveRegisterHref: (entity: EntityReferenceKind) => string | null;
}

export interface DataGridFeatures {
  // Core navigation & visual structure
  sorting?: boolean; // default: true
  multiSort?: boolean; // default: true
  columnResizing?: boolean; // default: true
  columnPinning?: boolean; // default: true
  columnReordering?: boolean; // default: true
  columnVisibility?: boolean; // default: true
  stickyHeader?: boolean; // default: true
  densityControl?: boolean; // default: true
  gridlinesToggle?: boolean; // default: false
  zebraToggle?: boolean; // default: false
  fullscreen?: boolean; // default: false

  // Filtering, search & views (Notion / Airtable style)
  globalSearch?: boolean; // default: true
  columnFilters?: boolean; // default: true
  filterBuilder?: boolean; // default: false (structured multi-condition filter popover)
  savedViews?: boolean; // default: false
  grouping?: boolean; // default: false (collapsible groupBy rows with subtotals)

  // Selection, actions & hierarchy
  rowSelection?: boolean; // default: false
  rowNumbers?: boolean; // default: false
  rowExpansion?: boolean; // default: false
  bulkActions?: boolean; // default: false

  // Spreadsheet & inline editing (opt-in!)
  inlineEdit?: boolean; // default: false
  spreadsheetNav?: boolean; // default: false (ARIA arrow nav, range select, TSV copy/paste, Cmd+D fill down)
  undoRedo?: boolean; // default: false
  ghostAddRow?: boolean; // default: false

  // Aggregates, export & performance
  footerAggregates?: boolean; // default: false
  pagination?: boolean; // default: true
  virtualize?: boolean | "auto"; // default: "auto" (activates automatically above 80 visible rows)
  export?: boolean; // default: false (CSV / XLSX / Copy TSV)
  contextMenu?: boolean; // default: true
  shortcutsOverlay?: boolean; // default: false
  mobileCardView?: boolean; // default: true (switches to clean app-like rows on narrow screens)
}

export interface DataGridCacheConfig<TData> {
  /** Stable key for SWR caching & cross-tab invalidation (e.g. "items:list", "vouchers:sales") */
  resourceKey: string;
  /** Tenant scope (companySlug / companyId) so switching companies never leaks cached rows */
  tenantKey: string;
  /** Async fetcher receiving the current query state + AbortSignal */
  fetcher: (
    query: GridQuery,
    signal: AbortSignal,
  ) => Promise<GridResult<TData>>;
  /** Time (ms) before cached data is considered stale and silently revalidated (default: 15_000) */
  staleTimeMs?: number;
  /** Automatic background polling interval in ms (e.g. 30_000; paused when tab hidden) */
  refetchIntervalMs?: number | false;
  /** Silently revalidate when user returns to the browser tab (default: true) */
  refetchOnWindowFocus?: boolean;
  /** Silently revalidate when network comes back online (default: true) */
  refetchOnReconnect?: boolean;
  /** Optional server-rendered initial data to hydrate instantly with zero client waterfall */
  initialData?: GridResult<TData>;
}

/**
 * Column data types that determine filter operators and display format.
 */
export type ColumnDataType =
  | "text"
  | "title"
  | "longText"
  | "note"
  | "number"
  | "qty"
  | "date"
  | "datetime"
  | "currency"
  | "money"
  | "status"
  | "enum"
  | "select"
  | "boolean"
  | "documentNumber"
  | "party"
  | "person"
  | "percent"
  | "tax"
  | "quantity"
  | "dateTime"
  | "reference"
  | "relation"
  | "stock"
  | "inventory"
  | "avatar"
  | "attachment"
  | "media"
  | "formula"
  | "computed"
  | "ai"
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
  | "sum"
  | "average"
  | "count"
  | "min"
  | "max"
  | "distinct"
  | "unique"
  | "empty"
  | "filled"
  | "none";

export interface SelectOptionItem {
  value: string;
  label: string;
  variant?: BadgeStatusVariant;
}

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
export type TableDensity = "compact" | "comfortable" | "spacious";

export type BadgeStatusVariant =
  | "default"
  | "success"
  | "warning"
  | "destructive"
  | "secondary"
  | "success-light"
  | "warning-light"
  | "destructive-light"
  | "info-light"
  | "outline";

export interface UnifiedColumnMeta<
  TData extends RowData = Record<string, unknown>,
> {
  label?: string;
  headerTitle?: string;
  headerClassName?: string;
  cellClassName?: string;
  dataType?: ColumnDataType;
  rightAlign?: boolean;
  tabularNums?: boolean;
  statusVariants?: Record<string, BadgeStatusVariant>;
  currencySymbol?: string;
  stickyOnMobile?: boolean;
  /** Whether this column is pinned (left/right or start/end) */
  pinned?: "left" | "right" | "start" | "end";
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
  cellRenderer?: (props: CellRendererProps<TData, unknown>) => React.ReactNode;
  /** Custom cell editor */
  cellEditor?: (props: CellEditorProps<TData, unknown>) => React.ReactNode;
  /** Whether the column is editable */
  editable?: boolean | ((row: TData) => boolean);
  /** Edit validation function */
  validateEdit?: (value: unknown, row: TData) => string | null;
  /** Aggregate function for footer */
  aggregate?: AggregateFunction;
  /** Optional custom formatter for footer summary cells (e.g. "0 Pcs") */
  formatSummary?: (
    value: unknown,
    fn: AggregateFunction,
    rows: TData[],
  ) => string;
  /** Optional raw numeric extractor for footer aggregates on custom-rendered columns */
  aggregateValue?: (row: TData) => number | string | null | undefined;
  /** Grouping configuration */
  group?: GroupConfig;
  /** Entity reference navigation config */
  reference?: ColumnReferenceConfig<TData>;
  /** Custom filter operators */
  filterOperators?: FilterOperator[];
  /** Enum options for filtering / editing */
  enumValues?: Array<{ value: string; label: string }>;
  /** Options for searchable inline Combobox editor */
  selectOptions?: SelectOptionItem[];
  /** Plain-English helper tooltip shown beside column header */
  helperText?: string;
  /** Formats raw DB values (e.g. "72000.000000") into clean edit input text ("72000") */
  formatEditValue?: (value: unknown, row: TData) => string;
  /** Parses user input back before commit */
  parseEditValue?: (input: string, row: TData) => unknown;
  /** Skeleton placeholder for loading rows */
  skeleton?: React.ReactNode;
  /** Allow absorbing extra horizontal container space */
  fillWidth?: boolean;
}

/**
 * Column config extends TanStack v9 ColumnDef with accounting & reference metadata.
 */
export type DataGridColumnDef<TData extends RowData = Record<string, unknown>> =
  Omit<
    ColumnDef<UnifiedTableFeatures, TData, unknown>,
    "meta" | "id" | "accessorKey"
  > & {
    id?: string;
    label?: string;
    accessorKey?: string;
    accessorFn?: (originalRow: TData, index: number) => unknown;
    dataType?: ColumnDataType;
    rightAlign?: boolean;
    tabularNums?: boolean;
    hiddenByDefault?: boolean;
    filterable?: boolean;
    sortable?: boolean;
    pinnable?: boolean;
    resizable?: boolean;
    reorderable?: boolean;
    groupable?: boolean;
    minSize?: number;
    maxSize?: number;
    defaultSize?: number;
    pin?: "left" | "right" | false;
    filterOperators?: FilterOperator[];
    reference?: ColumnReferenceConfig<TData>;
    enumValues?: Array<{ value: string; label: string }>;
    selectOptions?: SelectOptionItem[];
    helperText?: string;
    formatEditValue?: (value: unknown, row: TData) => string;
    parseEditValue?: (input: string, row: TData) => unknown;
    statusVariants?: Record<string, BadgeStatusVariant>;
    currencySymbol?: string;
    stickyOnMobile?: boolean;
    isRowNumber?: boolean;
    isExpand?: boolean;
    cellType?: CellType;
    cellTypeConfig?: CellTypeConfig;
    cellRenderer?: (props: CellRendererProps<TData>) => React.ReactNode;
    cellEditor?: (props: CellEditorProps<TData>) => React.ReactNode;
    editable?: boolean | ((row: TData) => boolean);
    validateEdit?: (value: unknown, row: TData) => string | null;
    aggregate?: AggregateFunction;
    formatSummary?: (
      value: unknown,
      fn: AggregateFunction,
      rows: TData[],
    ) => string;
    aggregateValue?: (row: TData) => number | string | null | undefined;
    group?: GroupConfig;
    meta?: UnifiedColumnMeta<TData>;
  };

/**
 * Props passed to cell renderer.
 */
export interface CellRendererProps<
  TData extends RowData = Record<string, unknown>,
  TValue = unknown,
> {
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
export interface CellEditorProps<
  TData extends RowData = Record<string, unknown>,
  TValue = unknown,
> {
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

export interface SavedGridView {
  id: string;
  name: string;
  count?: number;
  filters?: FilterClause[];
  sorting?: SortItem[];
  grouping?: string[];
  columnVisibility?: Record<string, boolean>;
  columnPinning?: { left: string[]; right: string[] };
  columnSizing?: Record<string, number>;
  columnOrder?: string[];
  globalFilter?: string;
  isBuiltin?: boolean;
  predicate?: (row: unknown) => boolean;
}

export interface DataGridBulkAction<TData> {
  id: string;
  label: string;
  icon?: React.ReactNode;
  tone?: "default" | "critical";
  onAction: (selectedRows: TData[], clearSelection: () => void) => void;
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

export interface DataGridRef<TData = Record<string, unknown>> {
  exportCsv: () => void;
  exportXlsx: () => void;
  copySelection: () => Promise<void>;
  pasteSelection: () => Promise<void>;
  refresh: () => Promise<void>;
  getTable: () => UnifiedTableInstance<TData & object> | null;
  getSelectedRows: () => TData[];
}

/**
 * Props for the unified DataGrid component.
 */
export interface DataGridProps<
  TData extends RowData = Record<string, unknown>,
> {
  data?: TData[];
  columns: DataGridColumnDef<TData>[];
  /** Unified declarative feature switches */
  features?: DataGridFeatures;
  /** SWR live cache & auto-refetching config */
  cache?: DataGridCacheConfig<TData>;
  /** Render borderless/shadowless when mounted inside a FramePanel or Section */
  embedded?: boolean;
  /** localStorage persistence key for sizing, pinning, order, visibility & density */
  viewStorageKey?: string;
  /** Row ID extractor */
  getRowId?: (row: TData, index: number) => string;
  /** Row click handler */
  onRowClick?: (row: TData) => void;
  /** Opens a non-destructive Side-Peek inspector drawer for a row */
  onOpenPeek?: (row: TData) => void;
  /** Returns canonical detail URL for a row (supports Ctrl/Cmd+Click in new tab) */
  getRowHref?: (row: TData) => string | undefined;
  /** Duplicate row handler for context menu */
  onDuplicateRow?: (row: TData) => void | Promise<void>;
  /** Archive/deactivate row handler for context menu */
  onArchiveRow?: (row: TData) => void | Promise<void>;
  /** Delete row handler for context menu */
  onDeleteRow?: (row: TData) => void | Promise<void>;
  /** Singular human-readable entity label (e.g. "item") */
  entityLabel?: string;
  /** Plural human-readable entity label (e.g. "items") */
  entityPluralLabel?: string;
  /** Optional count badge shown beside the sub-row expansion toggle */
  getSubRowCount?: (row: TData) => number;
  /** Saved views strip configuration */
  savedViews?: SavedGridView[];
  /** Optional ReactNode rendered as a unified view-tab header strip inside `.cd-grid-shell` above the toolbar */
  headerTabs?: React.ReactNode;
  activeViewId?: string;
  onActiveViewChange?: (viewId: string) => void;
  onSaveView?: (view: SavedGridView) => void;
  /** Controlled or initial grouping columns */
  groupBy?: string[];
  onGroupByChange?: (groupBy: string[]) => void;
  /** Bulk action buttons shown in floating bar when rows are selected */
  bulkActions?: DataGridBulkAction<TData>[];
  /** Ghost add row callback */
  onAddRow?: (values: Record<string, unknown>) => void | Promise<void>;
  requiredFields?: string[];
  /** Optional external row predicate applied before grid filtering (composes with SWR cache) */
  rowFilter?: (row: TData) => boolean;
  /** Custom filter clauses */
  filterClauses?: FilterClause[];
  onFilterClausesChange?: (clauses: FilterClause[]) => void;

  loading?: boolean;
  loadingRows?: number;
  error?: string | null;
  onRetry?: () => void;
  /** Optional refresh handler surfaced in toolbar when SWR cache/serverSide isn't used */
  onRefresh?: () => void;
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
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  enableStickyHeader?: boolean;
  showFilterBar?: boolean;
  showPagination?: boolean;
  showToolbar?: boolean;
  renderRowActions?: (row: TData) => React.ReactNode;
  renderBulkActions?: (
    selectedRows: TData[],
    clearSelection: () => void,
  ) => React.ReactNode;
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
  /** Toolbar configuration or custom slot */
  toolbar?: React.ReactNode | DataGridToolbarConfig;
  /** Optional extra controls rendered inside the toolbar */
  toolbarExtra?: React.ReactNode;
  /** Server-side data fetching (legacy) */
  serverSide?: boolean;
  /** Fetch function for server-side data (legacy) */
  fetchData?: (query: GridQuery) => Promise<GridResult<TData>>;
  /** Export function for server-side export */
  exportData?: (query: GridQuery) => Promise<Blob>;
}

/**
 * Column config type alias for external callers.
 */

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
  title: [
    "contains",
    "notContains",
    "equals",
    "notEquals",
    "startsWith",
    "endsWith",
    "isEmpty",
    "isNotEmpty",
  ],
  longText: ["contains", "notContains", "isEmpty", "isNotEmpty"],
  note: ["contains", "notContains", "isEmpty", "isNotEmpty"],
  qty: [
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
  money: [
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
  tax: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
  datetime: [
    "isOn",
    "isBefore",
    "isAfter",
    "isBetween",
    "isEmpty",
    "isNotEmpty",
  ],
  select: ["equals", "notEquals"],
  relation: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
  stock: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
  inventory: ["equals", "notEquals", "greaterThan", "lessThan", "between"],
  person: ["contains", "equals", "startsWith", "isEmpty", "isNotEmpty"],
  media: ["isEmpty", "isNotEmpty"],
  formula: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "isEmpty",
    "isNotEmpty",
  ],
  computed: [
    "equals",
    "notEquals",
    "greaterThan",
    "lessThan",
    "isEmpty",
    "isNotEmpty",
  ],
  ai: ["contains", "equals", "isEmpty", "isNotEmpty"],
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
