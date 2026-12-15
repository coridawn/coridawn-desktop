"use client";

/**
 * Inline editing hook for DataGrid.
 * Handles optimistic updates, row version conflict detection, and per-cell edit state.
 */

import { useState, useCallback, useRef } from "react";

export interface CellEditState {
  /** Current value being edited */
  value: unknown;
  /** Original value before edit */
  originalValue: unknown;
  /** Whether the cell is currently saving */
  isSaving: boolean;
  /** Whether the cell has an error */
  error: string | null;
  /** Row version when edit started */
  rowVersion: number;
}

export interface InlineEditState {
  /** Map of cellId -> CellEditState */
  edits: Record<string, CellEditState>;
  /** Currently editing cell ID (format: "rowId:columnId") */
  editingCellId: string | null;
  /** Whether any cell is currently saving */
  isAnySaving: boolean;
}

export interface InlineEditActions {
  /** Start editing a cell */
  startEdit: (
    rowId: string,
    columnId: string,
    value: unknown,
    rowVersion: number,
  ) => void;
  /** Update the value being edited */
  updateEditValue: (rowId: string, columnId: string, value: unknown) => void;
  /** Commit the edit (save to server) */
  commitEdit: (
    rowId: string,
    columnId: string,
  ) => Promise<{ success: boolean; error?: string; newVersion?: number }>;
  /** Cancel the edit */
  cancelEdit: (rowId: string, columnId: string) => void;
  /** Check if a cell is being edited */
  isEditing: (rowId: string, columnId: string) => boolean;
  /** Get edit state for a cell */
  getEditState: (rowId: string, columnId: string) => CellEditState | null;
  /** Clear all edits */
  clearEdits: () => void;
}

export interface UseInlineEditOptions {
  /** Callback to save cell value to server */
  onSave: (
    rowId: string,
    columnId: string,
    value: unknown,
    rowVersion: number,
  ) => Promise<{ success: boolean; error?: string; newVersion?: number }>;
  /** Validate a cell value */
  validate?: (rowId: string, columnId: string, value: unknown) => string | null;
  /** Get current row version */
  getRowVersion: (rowId: string) => number;
}

export function useInlineEdit({
  onSave,
  validate,
  getRowVersion,
}: UseInlineEditOptions): InlineEditState & InlineEditActions {
  const [edits, setEdits] = useState<Record<string, CellEditState>>({});
  const editsRef = useRef<Record<string, CellEditState>>({});
  const [editingCellId, setEditingCellId] = useState<string | null>(null);
  const isCommittingRef = useRef<Set<string>>(new Set());

  const makeCellId = (rowId: string, columnId: string) =>
    `${rowId}:${columnId}`;

  const isAnySaving = Object.values(edits).some((e) => e.isSaving);

  const startEdit = useCallback(
    (rowId: string, columnId: string, value: unknown, rowVersion: number) => {
      const cellId = makeCellId(rowId, columnId);
      const entry: CellEditState = {
        value,
        originalValue: value,
        isSaving: false,
        error: null,
        rowVersion,
      };
      editsRef.current = { ...editsRef.current, [cellId]: entry };
      setEdits((prev) => ({
        ...prev,
        [cellId]: entry,
      }));
      setEditingCellId(cellId);
    },
    [],
  );

  const updateEditValue = useCallback(
    (rowId: string, columnId: string, value: unknown) => {
      const cellId = makeCellId(rowId, columnId);
      const current = editsRef.current[cellId];
      if (current) {
        let error: string | null = null;
        if (validate) {
          error = validate(rowId, columnId, value);
        }
        editsRef.current = {
          ...editsRef.current,
          [cellId]: {
            ...current,
            value,
            error,
          },
        };
      }
      setEdits((prev) => {
        const existing = prev[cellId];
        if (!existing) return prev;

        let error: string | null = null;
        if (validate) {
          error = validate(rowId, columnId, value);
        }

        return {
          ...prev,
          [cellId]: {
            ...existing,
            value,
            error,
          },
        };
      });
    },
    [validate],
  );

  const commitEdit = useCallback(
    async (rowId: string, columnId: string) => {
      const cellId = makeCellId(rowId, columnId);
      const currentEdit = editsRef.current[cellId] ?? edits[cellId];

      if (
        !currentEdit ||
        currentEdit.isSaving ||
        isCommittingRef.current.has(cellId)
      ) {
        return { success: false, error: "Already saving" };
      }

      // Check for conflicts (row version changed)
      const currentRowVersion = getRowVersion(rowId);
      if (currentRowVersion !== currentEdit.rowVersion) {
        return {
          success: false,
          error:
            "Row was modified by another user. Please refresh and try again.",
        };
      }

      // Validate
      if (validate) {
        const error = validate(rowId, columnId, currentEdit.value);
        if (error) {
          setEdits((prev) => {
            const existing = prev[cellId];
            if (!existing) return prev;
            return {
              ...prev,
              [cellId]: {
                value: existing.value,
                originalValue: existing.originalValue,
                isSaving: existing.isSaving,
                error,
                rowVersion: existing.rowVersion,
              },
            };
          });
          return { success: false, error };
        }
      }

      isCommittingRef.current.add(cellId);

      setEdits((prev) => {
        const existing = prev[cellId];
        if (!existing) return prev;
        return {
          ...prev,
          [cellId]: {
            value: existing.value,
            originalValue: existing.originalValue,
            isSaving: true,
            error: null,
            rowVersion: existing.rowVersion,
          },
        };
      });

      try {
        const result = await onSave(
          rowId,
          columnId,
          currentEdit.value,
          currentEdit.rowVersion,
        );

        if (result.success) {
          // Update successful - clear edit state
          const nextRef = { ...editsRef.current };
          delete nextRef[cellId];
          editsRef.current = nextRef;
          setEdits((prev) => {
            const next = { ...prev };
            delete next[cellId];
            return next;
          });
          setEditingCellId(null);
        } else {
          // Update failed - show error
          setEdits((prev) => {
            const existing = prev[cellId];
            if (!existing) return prev;
            return {
              ...prev,
              [cellId]: {
                value: existing.value,
                originalValue: existing.originalValue,
                isSaving: false,
                error: result.error ?? "Save failed",
                rowVersion: existing.rowVersion,
              },
            };
          });
        }

        return result;
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Save failed";
        setEdits((prev) => {
          const existing = prev[cellId];
          if (!existing) return prev;
          return {
            ...prev,
            [cellId]: {
              value: existing.value,
              originalValue: existing.originalValue,
              isSaving: false,
              error: errorMessage,
              rowVersion: existing.rowVersion,
            },
          };
        });
        return { success: false, error: errorMessage };
      } finally {
        isCommittingRef.current.delete(cellId);
      }
    },
    [edits, onSave, validate, getRowVersion],
  );

  const cancelEdit = useCallback(
    (rowId: string, columnId: string) => {
      const cellId = makeCellId(rowId, columnId);
      const nextRef = { ...editsRef.current };
      delete nextRef[cellId];
      editsRef.current = nextRef;
      setEdits((prev) => {
        const next = { ...prev };
        delete next[cellId];
        return next;
      });
      if (editingCellId === cellId) {
        setEditingCellId(null);
      }
    },
    [editingCellId],
  );

  const isEditing = useCallback(
    (rowId: string, columnId: string) => {
      return editingCellId === makeCellId(rowId, columnId);
    },
    [editingCellId],
  );

  const getEditState = useCallback(
    (rowId: string, columnId: string): CellEditState | null => {
      const cellId = makeCellId(rowId, columnId);
      return editsRef.current[cellId] ?? edits[cellId] ?? null;
    },
    [edits],
  );

  const clearEdits = useCallback(() => {
    setEdits({});
    setEditingCellId(null);
  }, []);

  return {
    edits,
    editingCellId,
    isAnySaving,
    startEdit,
    updateEditValue,
    commitEdit,
    cancelEdit,
    isEditing,
    getEditState,
    clearEdits,
  };
}

// ============================================================================
// Conflict resolution hook
// ============================================================================

export interface ConflictResolution {
  /** Show conflict dialog */
  showConflict: (
    rowId: string,
    columnId: string,
    serverValue: unknown,
    localValue: unknown,
    rowVersion: number,
  ) => void;
  /** Resolve conflict by keeping local value */
  keepMine: () => Promise<void>;
  /** Resolve conflict by taking server value */
  takeTheirs: () => Promise<void>;
  /** Current conflict state */
  conflict: {
    rowId: string | null;
    columnId: string | null;
    serverValue: unknown;
    localValue: unknown;
    rowVersion: number;
    isOpen: boolean;
  } | null;
}

export function useConflictResolution(): ConflictResolution {
  const [conflict, setConflict] =
    useState<ConflictResolution["conflict"]>(null);
  const resolveCallbackRef = useRef<
    ((choice: "mine" | "theirs") => void) | null
  >(null);

  const showConflict = useCallback(
    (
      rowId: string,
      columnId: string,
      serverValue: unknown,
      localValue: unknown,
      rowVersion: number,
    ) => {
      setConflict({
        rowId,
        columnId,
        serverValue,
        localValue,
        rowVersion,
        isOpen: true,
      });
    },
    [],
  );

  const keepMine = useCallback(async () => {
    if (!conflict || !resolveCallbackRef.current) return;
    resolveCallbackRef.current("mine");
    setConflict(null);
  }, [conflict]);

  const takeTheirs = useCallback(async () => {
    if (!conflict || !resolveCallbackRef.current) return;
    resolveCallbackRef.current("theirs");
    setConflict(null);
  }, [conflict]);

  return {
    showConflict,
    keepMine,
    takeTheirs,
    conflict,
  };
}
