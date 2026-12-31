"use client";

import * as React from "react";

export interface StudioHistoryApi<T> {
  canUndo: boolean;
  canRedo: boolean;
  pushSnapshot: (snapshot: T) => void;
  undo: () => T | undefined;
  redo: () => T | undefined;
  clear: () => void;
}

const DEFAULT_MAX_HISTORY = 30;

/**
 * Bounded Undo / Redo snapshot stack for Invoice / Voucher Entry Studio.
 * Supports `Ctrl+Z` / `Cmd+Z` (undo) and `Ctrl+Shift+Z` / `Cmd+Shift+Z` (redo)
 * while ignoring keystrokes inside editable inputs so native text undo still works.
 */
export function useStudioHistory<T>(
  options: {
    maxEntries?: number;
    onApplySnapshot?: (snapshot: T) => void;
    enableKeyboard?: boolean;
  } = {},
): StudioHistoryApi<T> {
  const {
    maxEntries = DEFAULT_MAX_HISTORY,
    onApplySnapshot,
    enableKeyboard = true,
  } = options;

  const pastRef = React.useRef<T[]>([]);
  const futureRef = React.useRef<T[]>([]);
  const [counts, setCounts] = React.useState({ past: 0, future: 0 });
  const onApplyRef = React.useRef(onApplySnapshot);
  onApplyRef.current = onApplySnapshot;

  const syncCounts = React.useCallback(() => {
    setCounts({
      past: pastRef.current.length,
      future: futureRef.current.length,
    });
  }, []);

  const pushSnapshot = React.useCallback(
    (snapshot: T) => {
      pastRef.current.push(snapshot);
      if (pastRef.current.length > maxEntries) {
        pastRef.current.shift();
      }
      futureRef.current = [];
      syncCounts();
    },
    [maxEntries, syncCounts],
  );

  const undo = React.useCallback((): T | undefined => {
    const snap = pastRef.current.pop();
    if (snap === undefined) return undefined;
    futureRef.current.push(snap);
    syncCounts();
    onApplyRef.current?.(snap);
    return snap;
  }, [syncCounts]);

  const redo = React.useCallback((): T | undefined => {
    const snap = futureRef.current.pop();
    if (snap === undefined) return undefined;
    pastRef.current.push(snap);
    syncCounts();
    onApplyRef.current?.(snap);
    return snap;
  }, [syncCounts]);

  const clear = React.useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    syncCounts();
  }, [syncCounts]);

  React.useEffect(() => {
    if (!enableKeyboard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.shiftKey) {
        if (futureRef.current.length > 0) {
          e.preventDefault();
          redo();
        }
      } else if (pastRef.current.length > 0) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableKeyboard, redo, undo]);

  return {
    canUndo: counts.past > 0,
    canRedo: counts.future > 0,
    pushSnapshot,
    undo,
    redo,
    clear,
  };
}
