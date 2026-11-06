/**
 * DataGrid - Indisoftpro-styled spreadsheet-capable data table
 * Main exports for the DataGrid component and related utilities
 */

// Main component
export { default as DataGrid } from "../ui/data-grid";

// Types
export type {
  DataGridProps,
  DataGridColumnDef,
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
  registerCellType,
  cellTypeRegistry,
  type CellTypeDefinition,
  type CellTypeRegistry,
} from "./cell-types";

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

// Utils
export { parseExpression } from "./utils/expressionParser";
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
} from "./components/KeyboardShortcutsOverlay";
