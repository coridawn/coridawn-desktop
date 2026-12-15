"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  BUILTIN_CARD_CATALOG,
  ROLE_CANVAS_PRESET_LABELS,
  buildPresetLayout,
  type BuiltinCardKey,
  type CanvasCardPlacement,
  type CanvasPresetKey,
  type CustomCardAggregation,
  type CustomCardChartType,
  type CustomCardComparisonMode,
  type CustomCardGroupBy,
  type CustomCardMetricKey,
  type CustomCardRecord,
  type HomeCanvasState,
} from "@coridawn/services/dashboard/types";
import type { CpcDashboardWidgets } from "@coridawn/services/cpc";
import type { DashboardData } from "@/lib/dashboard-data";
import { useCompanyHref } from "@/lib/company-urls";
import {
  createCustomDashboardCardAction,
  deleteCustomDashboardCardAction,
  saveHomeCanvasLayoutAction,
} from "@/app/(shell)/canvas-actions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@coridawn/ui/components/ui/chart";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BarChart3Icon,
  CheckIcon,
  ColumnsIcon,
  FileTextIcon,
  PlusIcon,
  RedoIcon,
  SlidersIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { cn } from "@coridawn/ui/lib/utils";
import { useEffectsMode } from "@/hooks/use-effects-mode";

const ALLOWED_COL_SPANS = [3, 4, 6, 12] as const;

const COL_SPAN_CLASS: Record<number, string> = {
  3: "col-span-1 md:col-span-3 lg:col-span-3",
  4: "col-span-1 md:col-span-3 lg:col-span-4",
  6: "col-span-1 md:col-span-6 lg:col-span-6",
  12: "col-span-1 md:col-span-6 lg:col-span-12",
};

const ROW_SPAN_CLASS: Record<number, string> = {
  1: "lg:row-span-1",
  2: "lg:row-span-2",
};

const CUSTOM_CHART_CONFIG: ChartConfig = {
  value: { label: "Current", color: "var(--chart-1)" },
  priorValue: { label: "Prior Period", color: "var(--chart-compare)" },
};

const METRIC_OPTIONS: Array<{ value: CustomCardMetricKey; label: string }> = [
  { value: "sales_total", label: "Sales revenue" },
  { value: "purchase_total", label: "Purchases & bills" },
  { value: "receipt_total", label: "Customer receipts" },
  { value: "payment_total", label: "Supplier payments" },
  { value: "expense_total", label: "Operating expenses" },
  { value: "gst_output", label: "GST tax lines" },
];

const AGGREGATION_OPTIONS: Array<{
  value: CustomCardAggregation;
  label: string;
}> = [
  { value: "sum", label: "Sum" },
  { value: "count", label: "Voucher count" },
  { value: "avg", label: "Average" },
];

const GROUP_BY_OPTIONS: Array<{ value: CustomCardGroupBy; label: string }> = [
  { value: "month", label: "Month" },
  { value: "party", label: "Customer / Supplier" },
  { value: "voucher_type", label: "Voucher type" },
  { value: "account_group", label: "Account group" },
];

function computeColGridClass(colSpan: number, rowSpan: number): string {
  const normalizedSpan =
    colSpan <= 3 ? 3 : colSpan <= 4 ? 4 : colSpan <= 6 ? 6 : 12;
  const normalizedRows = rowSpan >= 2 ? 2 : 1;
  return cn(COL_SPAN_CLASS[normalizedSpan], ROW_SPAN_CLASS[normalizedRows]);
}

function CustomCardContent({
  card,
}: {
  card: CustomCardRecord;
}): React.ReactElement {
  const effects = useEffectsMode();
  const chartData = React.useMemo(
    () =>
      card.series.map((row) => ({
        label: row.label,
        value: Number(row.value) || 0,
        priorValue:
          row.priorValue !== undefined && row.priorValue !== null
            ? Number(row.priorValue) || 0
            : undefined,
      })),
    [card.series],
  );

  if (card.chartType === "kpi") {
    return (
      <div className="flex flex-col gap-2">
        <div className="text-2xl font-semibold text-foreground tabular-nums">
          {card.aggregation === "count" ? (
            card.totalValue
          ) : (
            <Money value={card.totalValue} alignRight={false} />
          )}
        </div>
        {card.priorTotalValue !== null && (
          <span className="text-xs text-muted-foreground tabular-nums">
            Prior period:{" "}
            {card.aggregation === "count" ? (
              card.priorTotalValue
            ) : (
              <Money value={card.priorTotalValue} alignRight={false} />
            )}
          </span>
        )}
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No matching posted vouchers in the current period.
      </p>
    );
  }

  if (card.chartType === "table") {
    return (
      <div className="flex flex-col divide-y divide-border text-xs">
        {card.series.slice(0, 6).map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-2 py-1.5"
          >
            <span className="truncate font-medium text-foreground">
              {row.label}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-foreground">
              {card.aggregation === "count" ? (
                row.value
              ) : (
                <Money value={row.value} alignRight={false} />
              )}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <ChartContainer
      className="aspect-auto h-48 w-full"
      config={CUSTOM_CHART_CONFIG}
    >
      {card.chartType === "line" ? (
        <LineChart data={chartData}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            fontSize={11}
          />
          <YAxis tickLine={false} axisLine={false} fontSize={11} width={48} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line
            type="monotone"
            dataKey="value"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={{ r: 3 }}
            isAnimationActive={effects.chartAnimations}
          />
          {card.comparisonMode === "prior_period" && (
            <Line
              type="monotone"
              dataKey="priorValue"
              stroke="var(--chart-compare)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={effects.chartAnimations}
            />
          )}
        </LineChart>
      ) : (
        <BarChart data={chartData}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            fontSize={11}
          />
          <YAxis tickLine={false} axisLine={false} fontSize={11} width={48} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar
            dataKey="value"
            fill="var(--chart-1)"
            stroke="var(--background)"
            strokeWidth={1}
            radius={[4, 4, 0, 0]}
            isAnimationActive={effects.chartAnimations}
          />
          {card.comparisonMode === "prior_period" && (
            <Bar
              dataKey="priorValue"
              fill="var(--chart-compare)"
              stroke="var(--background)"
              strokeWidth={1}
              radius={[4, 4, 0, 0]}
              isAnimationActive={effects.chartAnimations}
            />
          )}
        </BarChart>
      )}
    </ChartContainer>
  );
}

export interface HomeCanvasWorkspaceProps {
  companyName: string;
  initialState: HomeCanvasState;
  dashboardData: DashboardData;
  cpcWidgets: CpcDashboardWidgets | null;
  cpcEnabled: boolean;
  canEdit: boolean;
  renderBuiltinSlot: (key: BuiltinCardKey) => React.ReactNode;
}

export function HomeCanvasWorkspace({
  companyName,
  initialState,
  cpcWidgets,
  cpcEnabled,
  canEdit,
  renderBuiltinSlot,
}: HomeCanvasWorkspaceProps) {
  const hrefFor = useCompanyHref();
  const [canvasState, setCanvasState] =
    React.useState<HomeCanvasState>(initialState);
  const [editMode, setEditMode] = React.useState(false);
  const [presetKey, setPresetKey] = React.useState<CanvasPresetKey>(
    initialState.presetKey,
  );
  const [cards, setCards] = React.useState<CanvasCardPlacement[]>(
    initialState.cards,
  );
  const [history, setHistory] = React.useState<CanvasCardPlacement[][]>([
    initialState.cards,
  ]);
  const [historyIdx, setHistoryIdx] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [galleryOpen, setGalleryOpen] = React.useState(false);
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [dragId, setDragId] = React.useState<string | null>(null);

  // Custom Card Wizard form state
  const [wizTitle, setWizTitle] = React.useState("");
  const [wizMetric, setWizMetric] =
    React.useState<CustomCardMetricKey>("sales_total");
  const [wizAgg, setWizAgg] = React.useState<CustomCardAggregation>("sum");
  const [wizGroup, setWizGroup] = React.useState<CustomCardGroupBy>("party");
  const [wizChart, setWizChart] = React.useState<CustomCardChartType>("bar");
  const [wizCompare, setWizCompare] =
    React.useState<CustomCardComparisonMode>("none");
  const [wizSpan, setWizSpan] = React.useState<string>("6");

  const resizeStartRef = React.useRef<{
    id: string;
    startX: number;
    startSpan: number;
  } | null>(null);

  const pushCards = React.useCallback(
    (next: CanvasCardPlacement[]) => {
      setCards(next);
      setHistory((prev) => {
        const head = prev.slice(Math.max(0, historyIdx - 19), historyIdx + 1);
        return [...head, next];
      });
      setHistoryIdx((idx) => Math.min(20, idx + 1));
    },
    [historyIdx],
  );

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = React.useCallback(() => {
    if (!canUndo) return;
    const targetIdx = historyIdx - 1;
    setHistoryIdx(targetIdx);
    setCards(history[targetIdx]!);
  }, [canUndo, history, historyIdx]);

  const handleRedo = React.useCallback(() => {
    if (!canRedo) return;
    const targetIdx = historyIdx + 1;
    setHistoryIdx(targetIdx);
    setCards(history[targetIdx]!);
  }, [canRedo, history, historyIdx]);

  React.useEffect(() => {
    if (!editMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, handleUndo, handleRedo]);

  const handlePresetChange = (nextPreset: CanvasPresetKey) => {
    setPresetKey(nextPreset);
    const nextCards = buildPresetLayout(nextPreset);
    // Keep any user custom cards appended at bottom
    const customPlacements = cards.filter((c) => c.kind === "custom");
    pushCards([...nextCards, ...customPlacements]);
  };

  const moveCard = (cardId: string, delta: -1 | 1) => {
    const idx = cards.findIndex((c) => c.id === cardId);
    if (idx < 0) return;
    const target = idx + delta;
    if (target < 0 || target >= cards.length) return;
    const next = [...cards];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked!);
    pushCards(next);
  };

  const cycleColSpan = (cardId: string, dir: -1 | 1) => {
    const next = cards.map((c) => {
      if (c.id !== cardId) return c;
      const curIdx = ALLOWED_COL_SPANS.indexOf(
        c.colSpan <= 3 ? 3 : c.colSpan <= 4 ? 4 : c.colSpan <= 6 ? 6 : 12,
      );
      const nextIdx = Math.min(
        ALLOWED_COL_SPANS.length - 1,
        Math.max(0, curIdx + dir),
      );
      return { ...c, colSpan: ALLOWED_COL_SPANS[nextIdx]! };
    });
    pushCards(next);
  };

  const toggleRowSpan = (cardId: string, rowSpan: 1 | 2) => {
    pushCards(cards.map((c) => (c.id === cardId ? { ...c, rowSpan } : c)));
  };

  const removeCard = (cardId: string) => {
    pushCards(cards.filter((c) => c.id !== cardId));
  };

  const addBuiltinCard = (key: BuiltinCardKey) => {
    if (cards.some((c) => c.cardKey === key)) return;
    const def = BUILTIN_CARD_CATALOG.find((c) => c.key === key);
    if (!def) return;
    pushCards([
      ...cards,
      {
        id: `builtin-${key}`,
        cardKey: key,
        kind: "builtin",
        col: 1,
        row: cards.length + 1,
        colSpan: def.defaultColSpan,
        rowSpan: def.defaultRowSpan,
      },
    ]);
  };

  const handleSaveLayout = async () => {
    setSaving(true);
    try {
      const res = await saveHomeCanvasLayoutAction({ presetKey, cards });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Save failed",
          description: res.error,
        });
        return;
      }
      setEditMode(false);
      toastManager.add({
        type: "success",
        title: "Home canvas saved",
        description: `Saved ${res.data.savedCount} card positions for ${companyName}.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wizTitle.trim()) return;
    setSaving(true);
    try {
      const res = await createCustomDashboardCardAction({
        title: wizTitle.trim(),
        metricKey: wizMetric,
        aggregation: wizAgg,
        groupBy: wizGroup,
        chartType: wizChart,
        comparisonMode: wizCompare,
        colSpan: Number(wizSpan) || 6,
        rowSpan: wizChart === "kpi" ? 1 : 2,
      });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Custom card failed",
          description: res.error,
        });
        return;
      }
      setCanvasState(res.data.state);
      const created = res.data.state.cards.find(
        (c) => c.cardKey === res.data.cardId,
      );
      if (created) {
        pushCards([
          ...cards.filter((c) => c.cardKey !== created.cardKey),
          created,
        ]);
      }
      setWizardOpen(false);
      setWizTitle("");
      toastManager.add({
        type: "success",
        title: "Custom card added",
        description:
          "Pinned to your Home Canvas and synced with ledger totals.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomCard = async (cardId: string) => {
    setSaving(true);
    try {
      const res = await deleteCustomDashboardCardAction(cardId);
      if (res.ok) {
        setCanvasState(res.data);
        pushCards(cards.filter((c) => c.cardKey !== cardId));
        toastManager.add({
          type: "info",
          title: "Custom card removed",
          description: "Card deleted from workspace canvas.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  React.useEffect(() => {
    const onPointerMove = (evt: PointerEvent) => {
      const active = resizeStartRef.current;
      if (!active) return;
      const dx = evt.clientX - active.startX;
      if (Math.abs(dx) < 55) return;
      const steps = Math.round(dx / 85);
      const startIdx = ALLOWED_COL_SPANS.indexOf(
        active.startSpan <= 3
          ? 3
          : active.startSpan <= 4
            ? 4
            : active.startSpan <= 6
              ? 6
              : 12,
      );
      const targetIdx = Math.min(
        ALLOWED_COL_SPANS.length - 1,
        Math.max(0, startIdx + steps),
      );
      const targetSpan = ALLOWED_COL_SPANS[targetIdx]!;
      setCards((prev) =>
        prev.map((c) =>
          c.id === active.id ? { ...c, colSpan: targetSpan } : c,
        ),
      );
    };
    const onPointerUp = () => {
      if (resizeStartRef.current) {
        resizeStartRef.current = null;
      }
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const customCardById = React.useMemo(
    () => new Map(canvasState.customCards.map((c) => [c.id, c])),
    [canvasState.customCards],
  );

  const activeKeys = new Set(cards.map((c) => c.cardKey));

  const renderBuiltInCard = (key: BuiltinCardKey): React.ReactNode => {
    if (key === "pending_approvals") {
      return (
        <Frame className="h-full">
          <FrameHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <FrameTitle>Pending PO approvals</FrameTitle>
              <FrameDescription>
                Orders awaiting release sign-off
              </FrameDescription>
            </div>
            <Button
              size="sm"
              variant="tertiary"
              render={<Link href={hrefFor("/purchases/orders")} />}
            >
              All POs
              <ArrowRightIcon className="size-3" aria-hidden="true" />
            </Button>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2">
            {canvasState.pendingApprovals.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                No purchase orders pending approval right now.
              </span>
            ) : (
              canvasState.pendingApprovals.map((po) => (
                <div
                  key={po.poId}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <Link
                    href={hrefFor(`/purchases/orders/${po.poId}`)}
                    className="truncate font-medium text-foreground hover:underline"
                  >
                    {po.poNumber} · {po.supplierName}
                  </Link>
                  <div className="flex shrink-0 items-center gap-2 tabular-nums">
                    <Badge variant="warning-light">{po.stepLabel}</Badge>
                    <Money value={po.totalAmount} alignRight={false} />
                  </div>
                </div>
              ))
            )}
          </FramePanel>
        </Frame>
      );
    }

    if (key === "inventory_alerts") {
      return (
        <Frame className="h-full">
          <FrameHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <FrameTitle>Low stock items</FrameTitle>
              <FrameDescription>
                SKUs at or below configured reorder level
              </FrameDescription>
            </div>
            <Button
              size="sm"
              variant="tertiary"
              render={<Link href={hrefFor("/items")} />}
            >
              Items
              <ArrowRightIcon className="size-3" aria-hidden="true" />
            </Button>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2">
            {canvasState.inventoryAlerts.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                All active stock items are above reorder thresholds.
              </span>
            ) : (
              canvasState.inventoryAlerts.map((item) => (
                <div
                  key={item.itemId}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <Link
                    href={hrefFor(`/items/${item.itemId}`)}
                    className="truncate font-medium text-foreground hover:underline"
                  >
                    {item.itemName}
                  </Link>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    Qty {item.currentQty} / Min {item.reorderLevel}
                  </span>
                </div>
              ))
            )}
          </FramePanel>
        </Frame>
      );
    }

    if (
      (key === "top_profit_centres" || key === "top_cost_centres") &&
      (!cpcEnabled || !cpcWidgets)
    ) {
      return (
        <Frame className="h-full">
          <FrameHeader>
            <FrameTitle>
              {key === "top_profit_centres"
                ? "Top profit centres"
                : "Top cost centres"}
            </FrameTitle>
            <FrameDescription>
              Enable Cost &amp; Profit Centres to view branch allocation splits.
            </FrameDescription>
          </FrameHeader>
          <FramePanel>
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={hrefFor("/accounting/cost-centres")} />}
            >
              Configure centres
            </Button>
          </FramePanel>
        </Frame>
      );
    }

    return renderBuiltinSlot(key);
  };

  return (
    <section
      aria-label="Customizable home canvas"
      className="mt-8 flex w-full flex-col gap-5"
    >
      {/* Canvas Control Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-heading-sm font-semibold text-foreground">
            Financial workspace canvas
          </h2>
          <p className="text-caption text-muted-foreground">
            Reconciled analytics and custom cards for {companyName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={presetKey}
            onValueChange={(val) => {
              if (val) handlePresetChange(val as CanvasPresetKey);
            }}
          >
            <SelectTrigger
              aria-label="Canvas role preset"
              size="sm"
              className="w-auto min-w-40"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                Object.keys(ROLE_CANVAS_PRESET_LABELS) as CanvasPresetKey[]
              ).map((k) => (
                <SelectItem key={k} value={k}>
                  {ROLE_CANVAS_PRESET_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            render={<Link href={hrefFor("/analytics")} />}
          >
            <BarChart3Icon className="size-3.5" aria-hidden="true" />
            Analytics
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            render={<Link href={hrefFor("/reports/studio")} />}
          >
            Report Studio
          </Button>

          {canEdit && (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setWizardOpen(true)}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                Custom card
              </Button>
              <Button
                type="button"
                size="sm"
                variant={editMode ? "primary" : "secondary"}
                onClick={() => {
                  if (editMode) {
                    void handleSaveLayout();
                  } else {
                    setEditMode(true);
                  }
                }}
                disabled={saving}
              >
                <SlidersIcon className="size-3.5" aria-hidden="true" />
                {editMode
                  ? saving
                    ? "Saving…"
                    : "Save layout"
                  : "Customize canvas"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Edit Mode Toolbar */}
      {editMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-4 py-2.5 shadow-100">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info-light">Edit mode</Badge>
            <span className="text-xs text-muted-foreground">
              Drag cards or use arrow keys (Shift + Left/Right to resize).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!canUndo}
              onClick={handleUndo}
              aria-label="Undo canvas change"
            >
              <UndoIcon className="size-3.5" aria-hidden="true" />
              Undo
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!canRedo}
              onClick={handleRedo}
              aria-label="Redo canvas change"
            >
              <RedoIcon className="size-3.5" aria-hidden="true" />
              Redo
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setGalleryOpen(true)}
            >
              <ColumnsIcon className="size-3.5" aria-hidden="true" />
              Add built-in card
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setEditMode(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Zero-dependency 12-Column Responsive Grid */}
      <div
        data-testid="home-canvas-grid"
        className="grid grid-cols-1 gap-4 md:grid-cols-6 lg:grid-cols-12"
      >
        {cards.map((placement) => {
          const customCard =
            placement.kind === "custom"
              ? customCardById.get(placement.cardKey)
              : undefined;

          if (placement.kind === "custom" && !customCard) return null;

          return (
            <div
              key={placement.id}
              data-canvas-card={placement.cardKey}
              draggable={editMode}
              onDragStart={() => setDragId(placement.id)}
              onDragOver={(e) => {
                if (editMode) e.preventDefault();
              }}
              onDrop={() => {
                if (!dragId || dragId === placement.id) return;
                const fromIdx = cards.findIndex((c) => c.id === dragId);
                const toIdx = cards.findIndex((c) => c.id === placement.id);
                if (fromIdx >= 0 && toIdx >= 0) {
                  const next = [...cards];
                  const [moved] = next.splice(fromIdx, 1);
                  next.splice(toIdx, 0, moved!);
                  pushCards(next);
                }
                setDragId(null);
              }}
              tabIndex={editMode ? 0 : undefined}
              onKeyDown={(e) => {
                if (!editMode) return;
                if (e.shiftKey && e.key === "ArrowRight") {
                  e.preventDefault();
                  cycleColSpan(placement.id, 1);
                } else if (e.shiftKey && e.key === "ArrowLeft") {
                  e.preventDefault();
                  cycleColSpan(placement.id, -1);
                } else if (e.shiftKey && e.key === "ArrowDown") {
                  e.preventDefault();
                  toggleRowSpan(placement.id, 2);
                } else if (e.shiftKey && e.key === "ArrowUp") {
                  e.preventDefault();
                  toggleRowSpan(placement.id, 1);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  moveCard(placement.id, -1);
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  moveCard(placement.id, 1);
                }
              }}
              className={cn(
                "relative flex flex-col transition-colors duration-200 motion-reduce:transition-none",
                computeColGridClass(placement.colSpan, placement.rowSpan),
                editMode &&
                  "rounded-card ring-1 ring-primary/30 focus-visible:ring-2 focus-visible:ring-primary",
                dragId === placement.id && "opacity-75 ring-2 ring-primary/50",
              )}
            >
              {editMode && (
                <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary px-2.5 py-1 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-foreground">
                      {placement.colSpan} col
                    </span>
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Move ${placement.cardKey} earlier`}
                      onClick={() => moveCard(placement.id, -1)}
                    >
                      <ArrowLeftIcon className="size-3" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Move ${placement.cardKey} later`}
                      onClick={() => moveCard(placement.id, 1)}
                    >
                      <ArrowRightIcon className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-1">
                    {ALLOWED_COL_SPANS.map((span) => (
                      <Button
                        key={span}
                        type="button"
                        size="sm"
                        variant={
                          placement.colSpan === span ? "primary" : "tertiary"
                        }
                        onClick={() =>
                          pushCards(
                            cards.map((c) =>
                              c.id === placement.id
                                ? { ...c, colSpan: span }
                                : c,
                            ),
                          )
                        }
                      >
                        {span}
                      </Button>
                    ))}
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Hide ${placement.cardKey}`}
                      onClick={() => removeCard(placement.id)}
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {placement.kind === "custom" && customCard ? (
                <Frame className="h-full">
                  <FrameHeader className="flex flex-row items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <FrameTitle>{customCard.title}</FrameTitle>
                      <FrameDescription>
                        {customCard.aggregation.toUpperCase()} by{" "}
                        {customCard.groupBy.replace("_", " ")}
                      </FrameDescription>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant="info-light">Custom</Badge>
                      {canEdit && (
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Delete custom card ${customCard.title}`}
                          onClick={() =>
                            void handleDeleteCustomCard(customCard.id)
                          }
                        >
                          <TrashIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </FrameHeader>
                  <FramePanel>
                    <CustomCardContent card={customCard} />
                  </FramePanel>
                </Frame>
              ) : (
                renderBuiltInCard(placement.cardKey as BuiltinCardKey)
              )}

              {editMode && (
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label={`Resize ${placement.cardKey} width`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    resizeStartRef.current = {
                      id: placement.id,
                      startX: e.clientX,
                      startSpan: placement.colSpan,
                    };
                  }}
                  className="absolute right-1.5 bottom-1.5 cursor-ew-resize text-muted-foreground"
                >
                  <FileTextIcon className="size-3" aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Built-in Cards Gallery Dialog */}
      <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Card Catalog (16 Reconciled Cards)</DialogTitle>
            <DialogDescription>
              Add or check built-in financial, GST, approval, and inventory
              cards for {companyName}.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="max-h-96">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {BUILTIN_CARD_CATALOG.map((def) => {
                const placed = activeKeys.has(def.key);
                return (
                  <div
                    key={def.key}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">
                        {def.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {def.description}
                      </span>
                    </div>
                    {placed ? (
                      <Badge variant="success-light">
                        <CheckIcon className="size-3" aria-hidden="true" />
                        Active
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => addBuiltinCard(def.key)}
                      >
                        Add
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" onClick={() => setGalleryOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Custom Card Wizard Dialog */}
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New Custom Card</DialogTitle>
            <DialogDescription>
              Build a custom financial metric card backed by posted vouchers.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => void handleCreateCustomCard(e)}
          >
            <DialogPanel className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="custom-card-title">Card title</Label>
                <Input
                  id="custom-card-title"
                  value={wizTitle}
                  onChange={(e) => setWizTitle(e.target.value)}
                  placeholder="e.g. Monthly Sales by Customer"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-metric">Metric</Label>
                  <Select
                    value={wizMetric}
                    onValueChange={(val) => {
                      if (val) setWizMetric(val as CustomCardMetricKey);
                    }}
                  >
                    <SelectTrigger id="custom-card-metric" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {METRIC_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-agg">Aggregation</Label>
                  <Select
                    value={wizAgg}
                    onValueChange={(val) => {
                      if (val) setWizAgg(val as CustomCardAggregation);
                    }}
                  >
                    <SelectTrigger id="custom-card-agg" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AGGREGATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-group">Group by</Label>
                  <Select
                    value={wizGroup}
                    onValueChange={(val) => {
                      if (val) setWizGroup(val as CustomCardGroupBy);
                    }}
                  >
                    <SelectTrigger id="custom-card-group" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GROUP_BY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-chart">Visualization</Label>
                  <Select
                    value={wizChart}
                    onValueChange={(val) => {
                      if (val) setWizChart(val as CustomCardChartType);
                    }}
                  >
                    <SelectTrigger id="custom-card-chart" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bar">Bar chart</SelectItem>
                      <SelectItem value="line">Line chart</SelectItem>
                      <SelectItem value="table">Ranked list</SelectItem>
                      <SelectItem value="kpi">KPI figure</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-compare">Comparison</Label>
                  <Select
                    value={wizCompare}
                    onValueChange={(val) => {
                      if (val) setWizCompare(val as CustomCardComparisonMode);
                    }}
                  >
                    <SelectTrigger id="custom-card-compare" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Current period only</SelectItem>
                      <SelectItem value="prior_period">
                        Compare prior period
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="custom-card-span">Width (columns)</Label>
                  <Select
                    value={wizSpan}
                    onValueChange={(val) => {
                      if (val) setWizSpan(val);
                    }}
                  >
                    <SelectTrigger id="custom-card-span" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3">Quarter (3 cols)</SelectItem>
                      <SelectItem value="4">Third (4 cols)</SelectItem>
                      <SelectItem value="6">Half (6 cols)</SelectItem>
                      <SelectItem value="12">Full width (12 cols)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </DialogPanel>

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setWizardOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} loading={saving}>
                Add card to canvas
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
