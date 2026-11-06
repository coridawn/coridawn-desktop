import Decimal from "decimal.js";
import type {
  Row,
  RowSelectionState,
  SortingState,
  Updater,
} from "@tanstack/react-table";
import type { SortSpec } from "@indisoftpro/ui/lib/table-query";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";

export function resolveTableUpdater<T>(
  updater: Updater<T>,
  previous: T,
): T {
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

export function updateSelectedIds(
  updater: Updater<RowSelectionState>,
  selectedIds: readonly string[],
  visibleIds: ReadonlySet<string>,
): string[] {
  const previous: RowSelectionState = {};
  for (const id of selectedIds) previous[id] = true;
  const next = resolveTableUpdater(updater, previous);
  const retainedIds = selectedIds.filter((id) => !visibleIds.has(id));
  return [
    ...retainedIds,
    ...Object.keys(next).filter((id) => next[id]),
  ];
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
