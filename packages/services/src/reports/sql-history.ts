export interface SqlHistoryEntry {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  timestampMs: number;
}

export interface SqlHistoryState {
  entries: SqlHistoryEntry[];
  index: number;
}

export const MAX_SQL_HISTORY = 200;
export const HISTORY_COALESCE_MS = 500;

export function createSqlHistory(
  initialValue: string,
  nowMs = 0,
): SqlHistoryState {
  return {
    entries: [
      {
        value: initialValue,
        selectionStart: initialValue.length,
        selectionEnd: initialValue.length,
        timestampMs: nowMs,
      },
    ],
    index: 0,
  };
}

export function canUndoSql(state: SqlHistoryState): boolean {
  return state.index > 0;
}

export function canRedoSql(state: SqlHistoryState): boolean {
  return state.index < state.entries.length - 1;
}

/**
 * Records interactive typing edits, coalescing consecutive keystrokes inside
 * the 500 ms window when they are single-character typing steps.
 */
export function pushSqlEdit(
  state: SqlHistoryState,
  value: string,
  selectionStart: number,
  selectionEnd: number,
  nowMs = Date.now(),
): SqlHistoryState {
  const current = state.entries[state.index];
  if (current && current.value === value) {
    return state;
  }

  const head = state.entries.slice(0, state.index + 1);
  const last = head[head.length - 1];
  const isSmallDelta =
    last !== undefined && Math.abs(value.length - last.value.length) <= 2;

  if (
    last &&
    isSmallDelta &&
    nowMs - last.timestampMs <= HISTORY_COALESCE_MS &&
    head.length > 1
  ) {
    const replaced = [
      ...head.slice(0, -1),
      {
        value,
        selectionStart,
        selectionEnd,
        timestampMs: nowMs,
      },
    ];
    return { entries: replaced, index: replaced.length - 1 };
  }

  const appended = [
    ...head,
    { value, selectionStart, selectionEnd, timestampMs: nowMs },
  ];
  const trimmed =
    appended.length > MAX_SQL_HISTORY
      ? appended.slice(appended.length - MAX_SQL_HISTORY)
      : appended;
  return { entries: trimmed, index: trimmed.length - 1 };
}

/**
 * Records programmatic edits (AI accept, quick-fix, autocomplete accept,
 * format, snippet insert) as a single discrete undo step.
 */
export function pushSqlDiscrete(
  state: SqlHistoryState,
  value: string,
  selectionStart: number,
  selectionEnd: number,
  nowMs = Date.now(),
): SqlHistoryState {
  const current = state.entries[state.index];
  if (current && current.value === value) {
    return state;
  }
  const head = state.entries.slice(0, state.index + 1);
  const appended = [
    ...head,
    { value, selectionStart, selectionEnd, timestampMs: nowMs },
  ];
  const trimmed =
    appended.length > MAX_SQL_HISTORY
      ? appended.slice(appended.length - MAX_SQL_HISTORY)
      : appended;
  return { entries: trimmed, index: trimmed.length - 1 };
}

export function undoSqlHistory(state: SqlHistoryState): {
  state: SqlHistoryState;
  entry: SqlHistoryEntry | null;
} {
  if (!canUndoSql(state)) return { state, entry: null };
  const nextIdx = state.index - 1;
  return {
    state: { ...state, index: nextIdx },
    entry: state.entries[nextIdx] ?? null,
  };
}

export function redoSqlHistory(state: SqlHistoryState): {
  state: SqlHistoryState;
  entry: SqlHistoryEntry | null;
} {
  if (!canRedoSql(state)) return { state, entry: null };
  const nextIdx = state.index + 1;
  return {
    state: { ...state, index: nextIdx },
    entry: state.entries[nextIdx] ?? null,
  };
}
