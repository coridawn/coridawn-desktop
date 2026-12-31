"use client";

/**
 * Keyboard navigation hook for DataGrid implementing ARIA grid pattern.
 * Supports roving tabindex, cell focus, range selection, and all spreadsheet shortcuts.
 */

import { useCallback, useRef, useEffect, useState } from "react";
import type {
  CellFocusState,
  RangeSelectionState,
  KeyboardShortcut,
} from "../types";
import { DEFAULT_KEYBOARD_SHORTCUTS } from "../types";

export interface KeyboardNavigationOptions {
  /** Current cell focus state */
  cellFocus: CellFocusState;
  /** Set cell focus state */
  setCellFocus: (focus: CellFocusState) => void;
  /** Current range selection state */
  rangeSelection: RangeSelectionState;
  /** Set range selection state */
  setRangeSelection: (selection: RangeSelectionState) => void;
  /** Row IDs in current view */
  rowIds: string[];
  /** Column IDs in current view */
  columnIds: string[];
  /** Whether editing is enabled */
  editable: boolean;
  /** Whether we're currently editing a cell */
  isEditing: boolean;
  /** Start editing a cell (optional initialChar for type-to-edit) */
  startEdit: (rowId: string, columnId: string, initialChar?: string) => void;
  /** Optional handler for Space key to open Side-Peek / record detail */
  onSpacePeek?: (rowId: string) => void;
  /** Optional handler for Shift+Space key to expand focused cell */
  onShiftSpaceExpand?: (rowId: string, columnId: string) => void;
  /** Commit current edit */
  commitEdit: () => void;
  /** Cancel current edit */
  cancelEdit: () => void;
  /** Copy selection to clipboard */
  copySelection: () => Promise<void>;
  /** Paste from clipboard */
  pasteSelection: () => Promise<void>;
  /** Fill down */
  fillDown: () => void;
  /** Fill right */
  fillRight: () => void;
  /** Clear selection */
  clearSelection: () => void;
  /** Undo */
  undo: () => void;
  /** Redo */
  redo: () => void;
  /** Select all */
  selectAll: () => void;
  /** Show shortcuts overlay */
  showShortcutsOverlay: () => void;
  /** Get cell value */
  getCellValue: (rowId: string, columnId: string) => unknown;
  /** Set cell value */
  setCellValue: (rowId: string, columnId: string, value: unknown) => void;
  /** Check if cell is editable */
  isCellEditable: (rowId: string, columnId: string) => boolean;
  /** Total row count (for Ctrl+Home/End) */
  totalRowCount?: number;
  /** Total column count */
  totalColumnCount?: number;
}

export interface KeyboardNavigationResult {
  /** Handle keydown event */
  onKeyDown: (e: React.KeyboardEvent) => void;
  /** Handle focus event on cell */
  onCellFocus: (rowId: string, columnId: string) => void;
  /** Handle mouse down on cell (for range selection) */
  onCellMouseDown: (rowId: string, columnId: string, shiftKey: boolean) => void;
  /** Handle mouse enter on cell (for drag selection) */
  onCellMouseEnter: (rowId: string, columnId: string, buttons: number) => void;
  /** Copy selection to clipboard */
  copySelection: () => Promise<void>;
  /** Paste from clipboard */
  pasteSelection: () => Promise<void>;
  /** Current keyboard shortcuts */
  shortcuts: KeyboardShortcut[];
}

function findRowIndex(rowIds: string[], rowId: string): number {
  return rowIds.indexOf(rowId);
}

function findColumnIndex(columnIds: string[], columnId: string): number {
  return columnIds.indexOf(columnId);
}

function getNextEditableCell(
  rowIds: string[],
  columnIds: string[],
  startRow: number,
  startCol: number,
  direction: "right" | "left" | "down" | "up",
  isCellEditable: (rowId: string, columnId: string) => boolean,
): { rowId: string; columnId: string } | null {
  let row = startRow;
  let col = startCol;
  const maxIterations = rowIds.length * columnIds.length;

  for (let i = 0; i < maxIterations; i++) {
    switch (direction) {
      case "right":
        col++;
        if (col >= columnIds.length) {
          col = 0;
          row++;
        }
        break;
      case "left":
        col--;
        if (col < 0) {
          col = columnIds.length - 1;
          row--;
        }
        break;
      case "down":
        row++;
        break;
      case "up":
        row--;
        break;
    }

    if (row < 0 || row >= rowIds.length) return null;
    if (col < 0 || col >= columnIds.length) return null;

    const rowId = rowIds[row]!;
    const columnId = columnIds[col]!;

    if (isCellEditable(rowId, columnId)) {
      return { rowId, columnId };
    }
  }

  return null;
}

export function useKeyboardNavigation({
  cellFocus,
  setCellFocus,
  rangeSelection,
  setRangeSelection,
  rowIds,
  columnIds,
  editable,
  isEditing,
  startEdit,
  commitEdit,
  cancelEdit,
  copySelection,
  pasteSelection,
  fillDown,
  fillRight,
  undo,
  redo,
  selectAll,
  showShortcutsOverlay,
  setCellValue,
  isCellEditable,
  onSpacePeek,
  onShiftSpaceExpand,
}: KeyboardNavigationOptions): KeyboardNavigationResult {
  const [shortcuts] = useState<KeyboardShortcut[]>(DEFAULT_KEYBOARD_SHORTCUTS);
  const isSelectingRef = useRef(false);
  const selectionAnchorRef = useRef<{ rowId: string; columnId: string } | null>(
    null,
  );

  // Focus a cell
  const focusCell = useCallback(
    (rowId: string, columnId: string, isEditing = false) => {
      const rowIndex = findRowIndex(rowIds, rowId);
      const colIndex = findColumnIndex(columnIds, columnId);

      if (rowIndex === -1 || colIndex === -1) return;

      setCellFocus({
        rowId,
        columnId,
        isEditing,
      });
    },
    [rowIds, columnIds, setCellFocus],
  );

  // Handle keydown
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const { rowId, columnId } = cellFocus;
      if (!rowId || !columnId) return;

      const rowIndex = findRowIndex(rowIds, rowId);
      const colIndex = findColumnIndex(columnIds, columnId);

      if (rowIndex === -1 || colIndex === -1) return;

      const isCtrl = e.ctrlKey || e.metaKey;
      const isShift = e.shiftKey;
      const isAlt = e.altKey;

      // If editing, handle editor keys first
      if (isEditing) {
        switch (e.key) {
          case "Enter":
            if (!isShift) {
              e.preventDefault();
              commitEdit();
              // Move down
              const nextRow = getNextEditableCell(
                rowIds,
                columnIds,
                rowIndex,
                colIndex,
                "down",
                isCellEditable,
              );
              if (nextRow) {
                focusCell(nextRow.rowId, nextRow.columnId, true);
              }
            } else {
              // Shift+Enter = commit and move up
              e.preventDefault();
              commitEdit();
              const prevRow = getNextEditableCell(
                rowIds,
                columnIds,
                rowIndex,
                colIndex,
                "up",
                isCellEditable,
              );
              if (prevRow) {
                focusCell(prevRow.rowId, prevRow.columnId, true);
              }
            }
            return;
          case "Tab":
            e.preventDefault();
            commitEdit();
            if (isShift) {
              // Move left
              const prevCell = getNextEditableCell(
                rowIds,
                columnIds,
                rowIndex,
                colIndex,
                "left",
                isCellEditable,
              );
              if (prevCell) {
                focusCell(prevCell.rowId, prevCell.columnId, true);
              }
            } else {
              // Move right
              const nextCell = getNextEditableCell(
                rowIds,
                columnIds,
                rowIndex,
                colIndex,
                "right",
                isCellEditable,
              );
              if (nextCell) {
                focusCell(nextCell.rowId, nextCell.columnId, true);
              }
            }
            return;
          case "Escape":
            e.preventDefault();
            cancelEdit();
            return;
        }
        // Allow typing in editor
        return;
      }

      // Navigation keys (when not editing)
      switch (e.key) {
        case "ArrowRight":
          e.preventDefault();
          if (isShift) {
            // Extend range selection
            const nextCol = Math.min(colIndex + 1, columnIds.length - 1);
            const newEndColumnId = columnIds[nextCol]!;
            setRangeSelection({
              ...rangeSelection,
              endRowId: rowId,
              endColumnId: newEndColumnId,
            });
          } else if (isCtrl) {
            // Move to last column
            focusCell(rowId, columnIds[columnIds.length - 1]!);
          } else {
            // Move right
            const nextCol = Math.min(colIndex + 1, columnIds.length - 1);
            focusCell(rowId, columnIds[nextCol]!);
          }
          return;

        case "ArrowLeft":
          e.preventDefault();
          if (isShift) {
            const prevCol = Math.max(colIndex - 1, 0);
            const newEndColumnId = columnIds[prevCol]!;
            setRangeSelection({
              ...rangeSelection,
              endRowId: rowId,
              endColumnId: newEndColumnId,
            });
          } else if (isCtrl) {
            focusCell(rowId, columnIds[0]!);
          } else {
            const prevCol = Math.max(colIndex - 1, 0);
            focusCell(rowId, columnIds[prevCol]!);
          }
          return;

        case "ArrowDown":
          e.preventDefault();
          if (isShift) {
            const nextRow = Math.min(rowIndex + 1, rowIds.length - 1);
            const newEndRowId = rowIds[nextRow]!;
            setRangeSelection({
              ...rangeSelection,
              endRowId: newEndRowId,
              endColumnId: columnId,
            });
          } else if (isCtrl) {
            // Move to last row
            focusCell(rowIds[rowIds.length - 1]!, columnId);
          } else {
            const nextRow = Math.min(rowIndex + 1, rowIds.length - 1);
            focusCell(rowIds[nextRow]!, columnId);
          }
          return;

        case "ArrowUp":
          e.preventDefault();
          if (isShift) {
            const prevRow = Math.max(rowIndex - 1, 0);
            const newEndRowId = rowIds[prevRow]!;
            setRangeSelection({
              ...rangeSelection,
              endRowId: newEndRowId,
              endColumnId: columnId,
            });
          } else if (isCtrl) {
            focusCell(rowIds[0]!, columnId);
          } else {
            const prevRow = Math.max(rowIndex - 1, 0);
            focusCell(rowIds[prevRow]!, columnId);
          }
          return;

        case "Home":
          e.preventDefault();
          if (isCtrl) {
            // Ctrl+Home = first cell
            focusCell(rowIds[0]!, columnIds[0]!);
          } else if (isShift) {
            setRangeSelection({
              ...rangeSelection,
              endRowId: rowId,
              endColumnId: columnIds[0]!,
            });
          } else {
            // Home = first column in row
            focusCell(rowId, columnIds[0]!);
          }
          return;

        case "End":
          e.preventDefault();
          if (isCtrl) {
            // Ctrl+End = last cell
            focusCell(
              rowIds[rowIds.length - 1]!,
              columnIds[columnIds.length - 1]!,
            );
          } else if (isShift) {
            setRangeSelection({
              ...rangeSelection,
              endRowId: rowId,
              endColumnId: columnIds[columnIds.length - 1]!,
            });
          } else {
            focusCell(rowId, columnIds[columnIds.length - 1]!);
          }
          return;

        case "PageDown":
          e.preventDefault();
          // Page down - move by visible rows (approximate 20 rows)
          {
            const pageSize = 20;
            const nextRow = Math.min(rowIndex + pageSize, rowIds.length - 1);
            focusCell(rowIds[nextRow]!, columnId);
          }
          return;

        case "PageUp":
          e.preventDefault();
          {
            const pageSize = 20;
            const prevRow = Math.max(rowIndex - pageSize, 0);
            focusCell(rowIds[prevRow]!, columnId);
          }
          return;

        case "Enter":
        case "F2":
          e.preventDefault();
          if (editable && isCellEditable(rowId, columnId)) {
            startEdit(rowId, columnId);
          }
          return;

        case "Delete":
        case "Backspace":
          e.preventDefault();
          if (editable && isCellEditable(rowId, columnId)) {
            setCellValue(rowId, columnId, "");
            commitEdit();
          }
          return;

        case "d":
          if (isCtrl && !isShift) {
            e.preventDefault();
            fillDown();
          }
          return;

        case "r":
          if (isCtrl && !isShift) {
            e.preventDefault();
            fillRight();
          }
          return;

        case "z":
          if (isCtrl && !isShift) {
            e.preventDefault();
            undo();
          } else if (isCtrl && isShift) {
            e.preventDefault();
            redo();
          }
          return;

        case "c":
          if (isCtrl) {
            e.preventDefault();
            copySelection();
          }
          return;

        case "v":
          if (isCtrl) {
            e.preventDefault();
            pasteSelection();
          }
          return;

        case "a":
          if (isCtrl) {
            e.preventDefault();
            selectAll();
          }
          return;

        case "?":
          if (isShift) {
            e.preventDefault();
            showShortcutsOverlay();
          }
          return;

        case " ":
          e.preventDefault();
          if (isShift) {
            onShiftSpaceExpand?.(rowId, columnId);
          } else {
            onSpacePeek?.(rowId);
          }
          return;

        default:
          // Typing a printable character starts editing seeded with that character
          if (
            editable &&
            !isEditing &&
            e.key.length === 1 &&
            !isCtrl &&
            !isAlt
          ) {
            if (isCellEditable(rowId, columnId)) {
              e.preventDefault();
              startEdit(rowId, columnId, e.key);
            }
          }
      }
    },
    [
      cellFocus,
      rowIds,
      columnIds,
      isEditing,
      editable,
      isCellEditable,
      rangeSelection,
      setRangeSelection,
      focusCell,
      startEdit,
      commitEdit,
      cancelEdit,
      copySelection,
      pasteSelection,
      fillDown,
      fillRight,
      undo,
      redo,
      selectAll,
      showShortcutsOverlay,
      setCellValue,
      onSpacePeek,
      onShiftSpaceExpand,
    ],
  );

  // Handle cell focus (click or programmatic)
  const onCellFocus = useCallback(
    (rowId: string, columnId: string) => {
      focusCell(rowId, columnId, false);
    },
    [focusCell],
  );

  // Handle mouse down for range selection
  const onCellMouseDown = useCallback(
    (rowId: string, columnId: string, shiftKey: boolean) => {
      if (shiftKey && rangeSelection.startRowId) {
        // Extend selection from anchor
        setRangeSelection({
          ...rangeSelection,
          endRowId: rowId,
          endColumnId: columnId,
        });
      } else {
        // Start new selection
        selectionAnchorRef.current = { rowId, columnId };
        setRangeSelection({
          startRowId: rowId,
          startColumnId: columnId,
          endRowId: rowId,
          endColumnId: columnId,
        });
        isSelectingRef.current = true;
      }
      focusCell(rowId, columnId, false);
    },
    [rangeSelection, setRangeSelection, focusCell],
  );

  // Handle mouse enter for drag selection
  const onCellMouseEnter = useCallback(
    (rowId: string, columnId: string, buttons: number) => {
      if (
        buttons === 1 &&
        isSelectingRef.current &&
        selectionAnchorRef.current
      ) {
        setRangeSelection({
          ...rangeSelection,
          endRowId: rowId,
          endColumnId: columnId,
        });
      }
    },
    [rangeSelection, setRangeSelection],
  );

  // Cleanup on mouse up
  useEffect(() => {
    const handleMouseUp = () => {
      isSelectingRef.current = false;
      selectionAnchorRef.current = null;
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, []);

  return {
    onKeyDown,
    onCellFocus,
    onCellMouseDown,
    onCellMouseEnter,
    copySelection,
    pasteSelection,
    shortcuts,
  };
}

// ============================================================================
// Range selection utilities
// ============================================================================

export interface RangeSelectionUtils {
  /** Get all cells in the current range */
  getRangeCells: (
    range: RangeSelectionState,
    rowIds: string[],
    columnIds: string[],
  ) => Array<{ rowId: string; columnId: string }>;

  /** Check if a cell is in the range */
  isCellInRange: (
    range: RangeSelectionState,
    rowId: string,
    columnId: string,
    rowIds: string[],
    columnIds: string[],
  ) => boolean;

  /** Get range bounds */
  getRangeBounds: (
    range: RangeSelectionState,
    rowIds: string[],
    columnIds: string[],
  ) => {
    startRow: number;
    endRow: number;
    startCol: number;
    endCol: number;
  } | null;

  /** Expand range to include row/column headers */
  expandRangeToHeaders: (
    range: RangeSelectionState,
    rowIds: string[],
    columnIds: string[],
  ) => RangeSelectionState;
}

export const rangeSelectionUtils: RangeSelectionUtils = {
  getRangeCells(range, rowIds, columnIds) {
    if (
      !range.startRowId ||
      !range.startColumnId ||
      !range.endRowId ||
      !range.endColumnId
    ) {
      return [];
    }

    const startRow = findRowIndex(rowIds, range.startRowId);
    const endRow = findRowIndex(rowIds, range.endRowId);
    const startCol = findColumnIndex(columnIds, range.startColumnId);
    const endCol = findColumnIndex(columnIds, range.endColumnId);

    if (startRow === -1 || endRow === -1 || startCol === -1 || endCol === -1) {
      return [];
    }

    const minRow = Math.min(startRow, endRow);
    const maxRow = Math.max(startRow, endRow);
    const minCol = Math.min(startCol, endCol);
    const maxCol = Math.max(startCol, endCol);

    const cells: Array<{ rowId: string; columnId: string }> = [];
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        cells.push({ rowId: rowIds[r]!, columnId: columnIds[c]! });
      }
    }
    return cells;
  },

  isCellInRange(range, rowId, columnId, rowIds, columnIds) {
    const cells = this.getRangeCells(range, rowIds, columnIds);
    return cells.some((c) => c.rowId === rowId && c.columnId === columnId);
  },

  getRangeBounds(range, rowIds, columnIds) {
    if (
      !range.startRowId ||
      !range.startColumnId ||
      !range.endRowId ||
      !range.endColumnId
    ) {
      return null;
    }

    const startRow = findRowIndex(rowIds, range.startRowId);
    const endRow = findRowIndex(rowIds, range.endRowId);
    const startCol = findColumnIndex(columnIds, range.startColumnId);
    const endCol = findColumnIndex(columnIds, range.endColumnId);

    if (startRow === -1 || endRow === -1 || startCol === -1 || endCol === -1) {
      return null;
    }

    return {
      startRow: Math.min(startRow, endRow),
      endRow: Math.max(startRow, endRow),
      startCol: Math.min(startCol, endCol),
      endCol: Math.max(startCol, endCol),
    };
  },

  expandRangeToHeaders(_range, _rowIds, _columnIds) {
    // For future: select entire rows/columns when header clicked
    return _range;
  },
};
