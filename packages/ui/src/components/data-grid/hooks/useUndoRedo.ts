"use client";

/**
 * Undo/Redo hook for DataGrid cell edits.
 * Tracks changes per cell and supports undo/redo across cells within a session.
 */

import { useState, useCallback, useRef } from "react";

export interface EditAction {
  /** Unique ID for this action */
  id: string;
  /** Row ID */
  rowId: string;
  /** Column ID */
  columnId: string;
  /** Previous value */
  previousValue: unknown;
  /** New value */
  newValue: unknown;
  /** Timestamp */
  timestamp: number;
  /** Row version before edit */
  rowVersion: number;
}

export interface UndoRedoState {
  /** Past actions (for undo) */
  past: EditAction[];
  /** Future actions (for redo) */
  future: EditAction[];
  /** Whether undo is available */
  canUndo: boolean;
  /** Whether redo is available */
  canRedo: boolean;
}

export interface UndoRedoActions {
  /** Record a new edit action */
  recordEdit: (action: Omit<EditAction, "id" | "timestamp">) => void;
  /** Undo the last action */
  undo: () => EditAction | null;
  /** Redo the last undone action */
  redo: () => EditAction | null;
  /** Clear history */
  clear: () => void;
  /** Get history for debugging */
  getHistory: () => { past: EditAction[]; future: EditAction[] };
}

export function useUndoRedo(maxHistory = 100): UndoRedoState & UndoRedoActions {
  const [past, setPast] = useState<EditAction[]>([]);
  const [future, setFuture] = useState<EditAction[]>([]);
  const actionIdRef = useRef(0);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  const recordEdit = useCallback(
    (action: Omit<EditAction, "id" | "timestamp">) => {
      const newAction: EditAction = {
        ...action,
        id: `edit-${++actionIdRef.current}-${Date.now()}`,
        timestamp: Date.now(),
      };

      setPast((prev) => {
        const newPast = [...prev, newAction];
        // Limit history size
        if (newPast.length > maxHistory) {
          return newPast.slice(-maxHistory);
        }
        return newPast;
      });

      // Clear future when new action is recorded
      setFuture([]);
    },
    [maxHistory],
  );

  const undo = useCallback((): EditAction | null => {
    if (past.length === 0) return null;

    const lastAction = past[past.length - 1];

    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [lastAction, ...prev] as EditAction[]);

    return lastAction ?? null;
  }, [past]);

  const redo = useCallback((): EditAction | null => {
    if (future.length === 0) return null;

    const nextAction = future[0];

    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev, nextAction!] as EditAction[]);

    return nextAction ?? null;
  }, [future]);

  const clear = useCallback(() => {
    setPast([]);
    setFuture([]);
  }, []);

  const getHistory = useCallback(
    () => ({
      past: [...past],
      future: [...future],
    }),
    [past, future],
  );

  return {
    past,
    future,
    canUndo,
    canRedo,
    recordEdit,
    undo,
    redo,
    clear,
    getHistory,
  };
}

// ============================================================================
// Batch undo/redo for multiple cell changes (e.g., paste, fill down)
// ============================================================================

export interface BatchEditAction {
  id: string;
  edits: EditAction[];
  timestamp: number;
}

export function useBatchUndoRedo(maxHistory = 50) {
  const [past, setPast] = useState<BatchEditAction[]>([]);
  const [future, setFuture] = useState<BatchEditAction[]>([]);
  const batchIdRef = useRef(0);
  const actionIdRef = useRef(0);
  const currentBatchRef = useRef<EditAction[]>([]);
  const isRecordingBatchRef = useRef(false);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  const startBatch = useCallback(() => {
    isRecordingBatchRef.current = true;
    currentBatchRef.current = [];
  }, []);

  const addToBatch = useCallback(
    (action: Omit<EditAction, "id" | "timestamp">) => {
      if (!isRecordingBatchRef.current) return;

      currentBatchRef.current.push({
        ...action,
        id: `edit-${++actionIdRef.current}-${Date.now()}`,
        timestamp: Date.now(),
      });
    },
    [],
  );

  const endBatch = useCallback(() => {
    if (!isRecordingBatchRef.current || currentBatchRef.current.length === 0) {
      isRecordingBatchRef.current = false;
      return;
    }

    const batch: BatchEditAction = {
      id: `batch-${++batchIdRef.current}-${Date.now()}`,
      edits: [...currentBatchRef.current],
      timestamp: Date.now(),
    };

    setPast((prev) => {
      const newPast = [...prev, batch];
      if (newPast.length > maxHistory) {
        return newPast.slice(-maxHistory);
      }
      return newPast;
    });

    setFuture([]);
    currentBatchRef.current = [];
    isRecordingBatchRef.current = false;
  }, [maxHistory]);

  const undo = useCallback((): BatchEditAction | null => {
    if (past.length === 0) return null;

    const lastBatch = past[past.length - 1];

    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [lastBatch, ...prev] as BatchEditAction[]);

    return lastBatch ?? null;
  }, [past]);

  const redo = useCallback((): BatchEditAction | null => {
    if (future.length === 0) return null;

    const nextBatch = future[0];

    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev, nextBatch!] as BatchEditAction[]);

    return nextBatch ?? null;
  }, [future]);

  const clear = useCallback(() => {
    setPast([]);
    setFuture([]);
    currentBatchRef.current = [];
    isRecordingBatchRef.current = false;
  }, []);

  return {
    past,
    future,
    canUndo,
    canRedo,
    startBatch,
    addToBatch,
    endBatch,
    undo,
    redo,
    clear,
  };
}
