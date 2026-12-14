import Decimal from "decimal.js";
import type {
  Row,
  RowSelectionState,
  SortingState,
  Updater,
} from "@tanstack/react-table";
import type { SortSpec } from "@coridawn/ui/lib/table-query";
import type { DataGridFeatures } from "@coridawn/ui/components/reui/data-grid/data-grid";

export function resolveTableUpdater<T>(updater: Updater<T>, previous: T): T {
  return typeof updater === "function"
    ? (updater as (previous: T) => T)(previous)
    : updater;
}

export function toSortingState(sorts: readonly SortSpec[]): SortingState {
  return sorts.map(({ columnId, direction }) => ({
    id: columnId,
    desc: direction === "desc",
  }));
}

export function fromSortingState(sorting: SortingState): SortSpec[] {
  return sorting.map(({ id, desc }) => ({
    columnId: id,
    direction: desc ? "desc" : "asc",
  }));
}

export function toRowSelectionState(
  selectedIds: readonly string[],
): RowSelectionState {
  const selection: RowSelectionState = {};
  for (const id of selectedIds) {
    selection[id] = true;
  }
  return selection;
}

export function pruneSelectedIds(
  selectedIds: readonly string[],
  visibleIds: ReadonlySet<string>,
): string[] {
  const seen = new Set<string>();
  const pruned: string[] = [];
  for (const id of selectedIds) {
    if (visibleIds.has(id) && !seen.has(id)) {
      seen.add(id);
      pruned.push(id);
    }
  }
  return pruned;
}

export function areSelectedIdsEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((id, index) => id === right[index])
  );
}

export function updateSelectedIds(
  updater: Updater<RowSelectionState>,
  selectedIds: readonly string[],
  visibleIds: ReadonlySet<string>,
): string[] {
  const previous = toRowSelectionState(
    pruneSelectedIds(selectedIds, visibleIds),
  );
  const next = resolveTableUpdater(updater, previous);
  return Array.from(
    new Set(
      Object.keys(next).filter((id) => Boolean(next[id]) && visibleIds.has(id)),
    ),
  );
}

export function compareDecimalValues<TData extends object>(
  rowA: Row<DataGridFeatures, TData>,
  rowB: Row<DataGridFeatures, TData>,
  columnId: string,
): number {
  const left = rowA.getValue(columnId);
  const right = rowB.getValue(columnId);
  if (left === undefined && right === undefined) return 0;
  if (left === undefined) return 1;
  if (right === undefined) return -1;

  try {
    return new Decimal(String(left)).comparedTo(new Decimal(String(right)));
  } catch {
    return String(left).localeCompare(String(right), "en-IN", {
      numeric: true,
      sensitivity: "base",
    });
  }
}
