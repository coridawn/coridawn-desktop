/**
 * DataGrid - Coridawn-styled spreadsheet-capable data table
 * Main exports for the DataGrid component and related utilities
 */

// Main component
export { default as DataGrid, getPinnedColumnStyles } from "../ui/data-grid";

// TanStack v9 Feature Bundle
export {
  unifiedDataGridFeatures,
  type UnifiedTableFeatures,
  type UnifiedTableInstance,
} from "./features";

// Types
export type {
  DataGridProps,
  DataGridRef,
  DataGridFeatures,
  DataGridCacheConfig,
  DataGridColumnDef,
  UnifiedColumnMeta,
  EntityReferenceKind,
  ColumnReferenceConfig,
  EntityRouteResolver,
  SavedGridView,
  DataGridBulkAction,
  TableDensity,
  CellType,
  CellRendererProps,
  CellEditorProps,
  CellTypeConfig,
  GridQuery,
  GridResult,
  FilterClause,
  SortItem,
  RangeSelectionState,
  CellFocusState,
  ColumnDataType,
  AggregateFunction,
  SelectOptionItem,
  PaginationState,
  DataGridState,
  DataGridToolbarConfig,
  DataGridToolbarProps,
  DataGridPaginationProps,
  CsvExportOptions,
  FilterOperator,
  FilterOperatorGroup,
  GroupConfig,
  GroupResult,
  DatePreset,
  SortDirection,
  RowExpansionState,
  ColumnVisibilityPreset,
} from "./types";

export {
  DEFAULT_PAGE_SIZE,
  DEFAULT_PAGE_SIZE_OPTIONS,
  DEFAULT_LOADING_ROWS,
  DEFAULT_ROW_HEIGHT,
  DEFAULT_KEYBOARD_SHORTCUTS,
  FILTER_OPERATORS_BY_TYPE,
  type KeyboardShortcut,
} from "./types";

// Cell types
export {
  getCellRenderer,
  getCellEditor,
  getCellTypeFromDataType,
  isCellTypeEditable,
  registerCellType,
  cellTypeRegistry,
  stripTrailingZeros,
  type CellTypeDefinition,
  type CellTypeRegistry,
} from "./cell-types";
export {
  computeColumnAggregate,
  formatIndianDecimal,
} from "./components/AggregateFooter";

// Hooks
export {
  useVirtualization,
  useFixedColumnVirtualization,
} from "./hooks/useVirtualization";
export {
  useKeyboardNavigation,
  rangeSelectionUtils,
} from "./hooks/useKeyboardNavigation";
export { useInlineEdit, type InlineEditState } from "./hooks/useInlineEdit";
export { useUndoRedo, type EditAction } from "./hooks/useUndoRedo";
export { useServerSide, useInfiniteScroll } from "./hooks/useServerSide";
export {
  useGridQueryCache,
  invalidateGridResource,
  prefetchGridQuery,
} from "./hooks/useGridQueryCache";
export {
  useSavedGridPresets,
  getSavedViewsStorageKey,
  mergeSavedGridViews,
} from "./hooks/useSavedGridPresets";

// Utils
export { parseExpression } from "./utils/expressionParser";
export {
  computeSmartColumnWidths,
  getSemanticWidthSpec,
  estimateTextWidthPx,
  type AutoFitColumnInput,
  type ComputeSmartColumnWidthsOptions,
  type SmartColumnWidthResult,
  type SemanticWidthSpec,
} from "./utils/auto-fit";
export {
  exportToCsv,
  exportToXlsx,
  copyToClipboard,
  parseTsv,
  validatePasteData,
} from "./utils/export";
export { toCsv, downloadCsv, copyAsTsv, sanitizeCsvCell } from "./export";

// Components
export {
  KeyboardShortcutsOverlay,
  DEFAULT_DATAGRID_SHORTCUTS,
  EntityReferenceCell,
  type EntityReferenceCellProps,
  EntityRouteProvider,
  useEntityRouteResolver,
  type EntityRouteContextValue,
} from "./components";
export {
  ColumnTypeIcon,
  type ColumnTypeIconProps,
} from "../ui/column-type-icon";
export {
  ReferenceCell,
  type ReferenceCellProps,
  type ReferenceCellVariant,
} from "../ui/reference-cell";
export {
  StatusPillPicker,
  type StatusPillOption,
  type StatusPillPickerProps,
} from "../ui/status-pill-picker";
