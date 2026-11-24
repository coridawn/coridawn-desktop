"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type {
  SavedViewColumnState,
  TablePreferenceConfig,
} from "@indisoftpro/services";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ColumnsIcon,
  PinIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  getTablePreferenceAction,
  resetTablePreferenceAction,
  saveTablePreferenceAction,
} from "@/lib/table-preference-actions";

export interface ManagedColumnMeta {
  id: string;
  label: string;
  defaultVisible?: boolean;
  canHide?: boolean;
  defaultWidth?: number;
  minWidth?: number;
}

export interface ColumnManagerState {
  visibleColumns: string[];
  columnOrder: string[];
  columnWidths: Record<string, number>;
  pinFirstColumn: boolean;
}

export function defaultColumnState(
  columns: ManagedColumnMeta[],
): ColumnManagerState {
  const columnWidths: Record<string, number> = {};
  for (const col of columns) {
    if (col.defaultWidth) columnWidths[col.id] = col.defaultWidth;
  }
  return {
    visibleColumns: columns
      .filter((c) => c.defaultVisible !== false)
      .map((c) => c.id),
    columnOrder: columns.map((c) => c.id),
    columnWidths,
    pinFirstColumn: true,
  };
}

const inFlightTablePrefCache = new Map<
  string,
  { promise: ReturnType<typeof getTablePreferenceAction>; at: number }
>();

function fetchTablePreferenceDeduped(tableKey: string) {
  const now = Date.now();
  const cached = inFlightTablePrefCache.get(tableKey);
  if (cached && now - cached.at < 2000) return cached.promise;
  const promise = getTablePreferenceAction(tableKey);
  inFlightTablePrefCache.set(tableKey, { promise, at: now });
  return promise;
}

export function usePersistedTableColumns({
  tableKey,
  columns,
}: {
  tableKey: string;
  columns: ManagedColumnMeta[];
}) {
  const defaults = useMemo(() => defaultColumnState(columns), [columns]);
  const [state, setState] = useState<ColumnManagerState>(defaults);
  const [savedViews, setSavedViews] = useState<SavedViewColumnState[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isSaving, startTransition] = useTransition();
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;

  useEffect(() => {
    let active = true;
    void fetchTablePreferenceDeduped(tableKey).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const pref = res.data;
        const currentColumns = columnsRef.current;
        const currentDefaults = defaultsRef.current;
        const validIds = new Set(currentColumns.map((c) => c.id));
        const nextOrder = pref.columnOrder?.length
          ? [
              ...pref.columnOrder.filter((id) => validIds.has(id)),
              ...currentDefaults.columnOrder.filter(
                (id) => !pref.columnOrder?.includes(id),
              ),
            ]
          : currentDefaults.columnOrder;
        const nextVisible = pref.visibleColumns?.length
          ? pref.visibleColumns.filter((id) => validIds.has(id))
          : currentDefaults.visibleColumns;
        setState({
          visibleColumns: nextVisible.length
            ? nextVisible
            : currentDefaults.visibleColumns,
          columnOrder: nextOrder,
          columnWidths: pref.columnWidths ?? currentDefaults.columnWidths,
          pinFirstColumn: pref.pinFirstColumn ?? currentDefaults.pinFirstColumn,
        });
        setSavedViews(pref.savedViews ?? []);
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [tableKey]);

  const saveConfig = useCallback(
    (nextState: ColumnManagerState, nextViews: SavedViewColumnState[]) => {
      const config: TablePreferenceConfig = {
        visibleColumns: nextState.visibleColumns,
        columnOrder: nextState.columnOrder,
        columnWidths: nextState.columnWidths,
        pinFirstColumn: nextState.pinFirstColumn,
        savedViews: nextViews,
      };
      startTransition(async () => {
        await saveTablePreferenceAction({ tableKey, config });
      });
    },
    [tableKey],
  );

  const persist = useCallback(
    (next: ColumnManagerState) => {
      setState(next);
      saveConfig(next, savedViews);
    },
    [saveConfig, savedViews],
  );

  const resetToDefault = useCallback(() => {
    setState(defaults);
    if (savedViews.length === 0) {
      startTransition(async () => {
        await resetTablePreferenceAction(tableKey);
      });
    } else {
      saveConfig(defaults, savedViews);
    }
  }, [defaults, tableKey, savedViews, saveConfig]);

  const saveView = useCallback(
    (
      label: string,
      extra?: {
        groupId?: string | null;
        includeSubgroups?: boolean;
        search?: string;
      },
    ): SavedViewColumnState => {
      const created: SavedViewColumnState = {
        id: `view-${Date.now()}`,
        label: label.trim().slice(0, 80),
        visibleColumns: state.visibleColumns,
        columnOrder: state.columnOrder,
        columnWidths: state.columnWidths,
        pinFirstColumn: state.pinFirstColumn,
        groupId: extra?.groupId ?? null,
        includeSubgroups: extra?.includeSubgroups,
        search: extra?.search,
      };
      const nextViews = [...savedViews, created];
      setSavedViews(nextViews);
      saveConfig(state, nextViews);
      return created;
    },
    [state, savedViews, saveConfig],
  );

  const renameView = useCallback(
    (id: string, newLabel: string) => {
      const trimmed = newLabel.trim().slice(0, 80);
      if (!trimmed) return;
      const nextViews = savedViews.map((v) =>
        v.id === id ? { ...v, label: trimmed } : v,
      );
      setSavedViews(nextViews);
      saveConfig(state, nextViews);
    },
    [savedViews, state, saveConfig],
  );

  const deleteView = useCallback(
    (id: string) => {
      const nextViews = savedViews.filter((v) => v.id !== id);
      setSavedViews(nextViews);
      saveConfig(state, nextViews);
    },
    [savedViews, state, saveConfig],
  );

  const applyView = useCallback(
    (id: string): SavedViewColumnState | null => {
      const target = savedViews.find((v) => v.id === id);
      if (!target) return null;
      const validIds = new Set(columns.map((c) => c.id));
      const nextOrder = target.columnOrder?.length
        ? [
            ...target.columnOrder.filter((colId) => validIds.has(colId)),
            ...defaults.columnOrder.filter(
              (colId) => !target.columnOrder?.includes(colId),
            ),
          ]
        : state.columnOrder;
      const nextVisible = target.visibleColumns?.length
        ? target.visibleColumns.filter((colId) => validIds.has(colId))
        : state.visibleColumns;
      const nextState: ColumnManagerState = {
        visibleColumns: nextVisible.length ? nextVisible : state.visibleColumns,
        columnOrder: nextOrder,
        columnWidths: target.columnWidths ?? state.columnWidths,
        pinFirstColumn: target.pinFirstColumn ?? state.pinFirstColumn,
      };
      setState(nextState);
      saveConfig(nextState, savedViews);
      return target;
    },
    [savedViews, columns, defaults.columnOrder, state, saveConfig],
  );

  const columnVisibility = useMemo(() => {
    const map: Record<string, boolean> = {};
    const visibleSet = new Set(state.visibleColumns);
    for (const col of columns) {
      map[col.id] = col.canHide === false ? true : visibleSet.has(col.id);
    }
    return map;
  }, [columns, state.visibleColumns]);

  const columnPinning = useMemo(() => {
    if (!state.pinFirstColumn)
      return { start: [] as string[], end: [] as string[] };
    const firstVisible = state.columnOrder.find(
      (id) => columnVisibility[id] !== false,
    );
    return { start: firstVisible ? [firstVisible] : [], end: [] as string[] };
  }, [state.pinFirstColumn, state.columnOrder, columnVisibility]);

  const columnSizing = useMemo(() => {
    const next = { ...state.columnWidths };
    for (const col of columns) {
      if (col.minWidth !== undefined) {
        const current = next[col.id] ?? col.defaultWidth ?? 0;
        if (current < col.minWidth) {
          next[col.id] = col.minWidth;
        }
      }
    }
    return next;
  }, [columns, state.columnWidths]);

  return {
    state,
    savedViews,
    loaded,
    isSaving,
    columnVisibility,
    columnOrder: state.columnOrder,
    columnSizing,
    columnPinning,
    setState: persist,
    resetToDefault,
    saveView,
    renameView,
    deleteView,
    applyView,
  };
}

export function ColumnManager({
  columns,
  state,
  onChange,
  onReset,
  isSaving = false,
}: {
  columns: ManagedColumnMeta[];
  state: ColumnManagerState;
  onChange: (next: ColumnManagerState) => void;
  onReset: () => void;
  isSaving?: boolean;
}) {
  const byId = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns]);
  const orderedCols = useMemo(
    () =>
      state.columnOrder
        .map((id) => byId.get(id))
        .filter((c): c is ManagedColumnMeta => Boolean(c)),
    [state.columnOrder, byId],
  );
  const visibleSet = new Set(state.visibleColumns);

  const toggleColumn = (id: string, checked: boolean) => {
    const col = byId.get(id);
    if (col?.canHide === false) return;
    const nextVisible = checked
      ? [...state.visibleColumns.filter((c) => c !== id), id]
      : state.visibleColumns.filter((c) => c !== id);
    if (nextVisible.length === 0) return;
    onChange({ ...state, visibleColumns: nextVisible });
  };

  const moveColumn = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= state.columnOrder.length) return;
    const next = [...state.columnOrder];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(nextIdx, 0, item);
    onChange({ ...state, columnOrder: next });
  };

  const stepWidth = (id: string, delta: number) => {
    const current = state.columnWidths[id] ?? byId.get(id)?.defaultWidth ?? 160;
    const clamped = Math.max(80, Math.min(480, current + delta));
    onChange({
      ...state,
      columnWidths: { ...state.columnWidths, [id]: clamped },
    });
  };

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="column-manager-trigger"
            className="gap-1.5"
          >
            <ColumnsIcon aria-hidden="true" className="size-3.5" />
            Columns
          </Button>
        }
      />
      <PopoverPopup align="end" className="w-80 p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">
              Customize columns
            </span>
            <span className="text-xs text-muted-foreground">
              {isSaving ? "Saving…" : "Saved automatically per table"}
            </span>
          </div>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={onReset}
            className="gap-1 text-muted-foreground"
          >
            <RefreshCwIcon aria-hidden="true" className="size-3" />
            Reset to default
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground">
            <PinIcon
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            Pin first column
          </div>
          <Switch
            aria-label="Pin first column"
            checked={state.pinFirstColumn}
            onCheckedChange={(checked) =>
              onChange({ ...state, pinFirstColumn: Boolean(checked) })
            }
          />
        </div>

        <div className="max-h-64 overflow-y-auto flex flex-col gap-1 pr-0.5">
          {orderedCols.map((col, idx) => {
            const isVisible = col.canHide === false || visibleSet.has(col.id);
            const width = state.columnWidths[col.id] ?? col.defaultWidth ?? 160;
            return (
              <div
                key={col.id}
                className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 hover:bg-muted/60 transition-colors"
              >
                <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-foreground cursor-pointer">
                  <Checkbox
                    checked={isVisible}
                    disabled={col.canHide === false}
                    onCheckedChange={(checked) =>
                      toggleColumn(col.id, Boolean(checked))
                    }
                  />
                  <span className="truncate">{col.label}</span>
                </label>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label={`Narrow ${col.label}`}
                    onClick={() => stepWidth(col.id, -20)}
                    className="text-xs text-muted-foreground"
                  >
                    −
                  </Button>
                  <span className="w-8 text-center text-xs tabular-nums text-muted-foreground">
                    {width}
                  </span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label={`Widen ${col.label}`}
                    onClick={() => stepWidth(col.id, 20)}
                    className="text-xs text-muted-foreground"
                  >
                    +
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label={`Move ${col.label} up`}
                    disabled={idx === 0}
                    onClick={() => moveColumn(idx, -1)}
                  >
                    <ChevronUpIcon aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label={`Move ${col.label} down`}
                    disabled={idx === orderedCols.length - 1}
                    onClick={() => moveColumn(idx, 1)}
                  >
                    <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
