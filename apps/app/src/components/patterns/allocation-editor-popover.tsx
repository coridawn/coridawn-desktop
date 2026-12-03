"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type {
  AllocationTemplateDto,
  CostCategoryRow,
  CostCentreRow,
  CpcSettings,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import {
  BuildingIcon,
  CheckIcon,
  PlusIcon,
  SlidersIcon,
  SparklesIcon,
  StoreIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  getCpcBootstrapAction,
  listAllocationTemplatesAction,
  saveAllocationTemplateAction,
} from "@/app/(shell)/accounting/cpc-actions";
import { useOptionalShell } from "@/components/shell/shell-context";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";

export interface LineAllocationDraft {
  costCategoryId?: string | null;
  costCentreId: string;
  amountPaise?: number | null;
  amount?: string | null;
  percent?: string | number | null;
  shareBasis?: "amount" | "percent" | "equal" | "derived";
}

export const EMPTY_COST_ALLOCATIONS: LineAllocationDraft[] = [];

export interface CpcLineSuggestion {
  suggestedCostCentreId?: string | null;
  suggestedCostCentreName?: string | null;
  suggestedProfitCentreId?: string | null;
  suggestedProfitCentreName?: string | null;
  suggestionLabel?: string | null;
}

export interface CpcEntryContext {
  enabled: boolean;
  postingDate?: string;
  costCategories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  settings: CpcSettings | null;
  lineSuggestions?: Record<string, CpcLineSuggestion>;
  onCreateCostCentre?: React.ComponentProps<
    typeof CostCentrePicker
  >["onCreated"];
  onCreateProfitCentre?: React.ComponentProps<
    typeof ProfitCentrePicker
  >["onCreated"];
}

export function useCpcEntryContext(
  postingDate?: string,
): CpcEntryContext | null {
  const shell = useOptionalShell();
  const cpcEnabled = shell?.cpcEnabled ?? false;
  const [settings, setSettings] = React.useState<CpcSettings | null>(null);
  const [costCategories, setCostCategories] = React.useState<CostCategoryRow[]>(
    [],
  );
  const [costCentres, setCostCentres] = React.useState<CostCentreRow[]>([]);
  const [profitCentres, setProfitCentres] = React.useState<ProfitCentreRow[]>(
    [],
  );
  const [refreshTick, setRefreshTick] = React.useState(0);

  React.useEffect(() => {
    if (!cpcEnabled) return;
    let cancelled = false;
    void getCpcBootstrapAction().then((res) => {
      if (!cancelled && res.ok) {
        setSettings(res.data.settings);
        setCostCategories(res.data.categories);
        setCostCentres(res.data.costCentres);
        setProfitCentres(res.data.profitCentres.filter((p) => !p.isSystem));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cpcEnabled, refreshTick]);

  return React.useMemo(() => {
    if (!cpcEnabled) return null;
    const triggerReload = () => setRefreshTick((n) => n + 1);
    return {
      enabled: true,
      postingDate,
      costCategories,
      costCentres,
      profitCentres,
      settings,
      onCreateCostCentre: triggerReload,
      onCreateProfitCentre: triggerReload,
    };
  }, [
    cpcEnabled,
    postingDate,
    costCategories,
    costCentres,
    profitCentres,
    settings,
  ]);
}

export interface AllocationEditorPopoverProps {
  lineAmountPaise: number;
  postingDate?: string;
  costCategories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  allowMultiCentreSplits?: boolean;
  trackCostCentres?: boolean;
  trackProfitCentres?: boolean;
  profitCentreId: string | null;
  allocations: LineAllocationDraft[];
  suggestedCostCentreId?: string | null;
  suggestedCostCentreName?: string | null;
  suggestedProfitCentreId?: string | null;
  suggestedProfitCentreName?: string | null;
  suggestionLabel?: string | null;
  reclassifyMode?: boolean;
  disabled?: boolean;
  triggerVariant?: "compact" | "button";
  onApply?: (result: {
    profitCentreId: string | null;
    allocations: LineAllocationDraft[];
    reason?: string;
  }) => void | Promise<void>;
  onCreateCostCentre?: React.ComponentProps<
    typeof CostCentrePicker
  >["onCreated"];
  onCreateProfitCentre?: React.ComponentProps<
    typeof ProfitCentrePicker
  >["onCreated"];
}

type SplitMode = "single" | "equal" | "percent" | "amount";

interface DraftSplitRow {
  rowKey: string;
  costCentreId: string;
  percent: string;
  amountRupees: string;
}

function paiseToRupeesStr(paise: number): string {
  return new Decimal(paise).div(100).toFixed(2);
}

/** Client-side Hamilton largest-remainder split matching packages/services/src/cpc/split-rounding.ts. */
function computeClientSplitPaise(
  totalPaise: number,
  items: Array<{
    costCentreId: string;
    weight: number | string;
    order: number;
  }>,
): number[] {
  if (items.length === 0) return [];
  const absTotal = Math.abs(Math.round(totalPaise));
  const sign = totalPaise < 0 ? -1 : 1;
  const weights = items.map((i) => {
    try {
      const d = new Decimal(i.weight || 0);
      return d.isNegative() ? new Decimal(0) : d;
    } catch {
      return new Decimal(0);
    }
  });
  const sum = weights.reduce((a, b) => a.plus(b), new Decimal(0));
  if (sum.lte(0)) return items.map(() => 0);

  const shares = items.map((item, idx) => {
    const exact = weights[idx]!.div(sum).times(absTotal);
    const floor = exact.floor().toNumber();
    return {
      idx,
      costCentreId: item.costCentreId,
      floor,
      rem: exact.minus(floor),
      alloc: floor,
    };
  });
  const rem = absTotal - shares.reduce((a, s) => a + s.floor, 0);
  if (rem > 0) {
    const ranked = [...shares].sort((a, b) => {
      const cmp = b.rem.cmp(a.rem);
      if (cmp !== 0) return cmp;
      return a.costCentreId.localeCompare(b.costCentreId);
    });
    for (let i = 0; i < rem; i++) {
      ranked[i % ranked.length]!.alloc += 1;
    }
  }
  return shares.map((s) => sign * s.alloc);
}

export function AllocationEditorPopover({
  lineAmountPaise,
  postingDate,
  costCategories,
  costCentres,
  profitCentres,
  allowMultiCentreSplits = true,
  trackCostCentres = true,
  trackProfitCentres = true,
  profitCentreId,
  allocations,
  suggestedCostCentreId,
  suggestedCostCentreName,
  suggestedProfitCentreId,
  suggestedProfitCentreName,
  suggestionLabel,
  reclassifyMode = false,
  disabled = false,
  triggerVariant = "compact",
  onApply,
  onCreateCostCentre,
  onCreateProfitCentre,
}: AllocationEditorPopoverProps) {
  const [open, setOpen] = React.useState(false);
  const activeCategories = React.useMemo(
    () => costCategories.filter((c) => c.active),
    [costCategories],
  );
  const ccById = React.useMemo(
    () => new Map(costCentres.map((c) => [c.id, c])),
    [costCentres],
  );
  const pcById = React.useMemo(
    () => new Map(profitCentres.map((p) => [p.id, p])),
    [profitCentres],
  );

  const defaultCatId =
    activeCategories.find((c) => c.isPrimary)?.id ??
    activeCategories[0]?.id ??
    costCategories[0]?.id ??
    "primary";

  const [selectedCategoryId, setSelectedCategoryId] =
    React.useState(defaultCatId);
  const [draftPcId, setDraftPcId] = React.useState<string | null>(
    profitCentreId,
  );
  const [byCategoryRows, setByCategoryRows] = React.useState<
    Record<string, { mode: SplitMode; rows: DraftSplitRow[] }>
  >({});
  const [reason, setReason] = React.useState("");
  const [templates, setTemplates] = React.useState<AllocationTemplateDto[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = React.useState(false);
  const [saveTplOpen, setSaveTplOpen] = React.useState(false);
  const [tplName, setTplName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const resetDraftFromProps = React.useCallback(() => {
    setDraftPcId(profitCentreId);
    setReason("");
    setErrorMsg(null);
    const grouped: Record<string, { mode: SplitMode; rows: DraftSplitRow[] }> =
      {};
    const catsToSeed =
      activeCategories.length > 0
        ? activeCategories.map((c) => c.id)
        : [defaultCatId];

    for (const catId of catsToSeed) {
      const catAllocs = allocations.filter(
        (a) => (a.costCategoryId ?? defaultCatId) === catId && a.costCentreId,
      );
      if (catAllocs.length === 0) {
        grouped[catId] = {
          mode: "single",
          rows: [
            {
              rowKey: `${catId}-1`,
              costCentreId: "",
              percent: "100",
              amountRupees: "",
            },
          ],
        };
      } else if (catAllocs.length === 1) {
        const one = catAllocs[0]!;
        grouped[catId] = {
          mode: "single",
          rows: [
            {
              rowKey: `${catId}-1`,
              costCentreId: one.costCentreId,
              percent:
                one.percent !== undefined && one.percent !== null
                  ? String(one.percent)
                  : "100",
              amountRupees:
                one.amount ??
                (one.amountPaise
                  ? paiseToRupeesStr(one.amountPaise)
                  : paiseToRupeesStr(lineAmountPaise)),
            },
          ],
        };
      } else {
        const basis = catAllocs[0]?.shareBasis;
        const mode: SplitMode =
          basis === "equal"
            ? "equal"
            : basis === "amount"
              ? "amount"
              : "percent";
        grouped[catId] = {
          mode,
          rows: catAllocs.map((a, idx) => ({
            rowKey: `${catId}-${idx + 1}`,
            costCentreId: a.costCentreId,
            percent:
              a.percent !== undefined && a.percent !== null
                ? String(a.percent)
                : "",
            amountRupees:
              a.amount ??
              (a.amountPaise ? paiseToRupeesStr(a.amountPaise) : ""),
          })),
        };
      }
    }
    setByCategoryRows(grouped);
    setSelectedCategoryId(defaultCatId);
  }, [
    activeCategories,
    allocations,
    defaultCatId,
    lineAmountPaise,
    profitCentreId,
  ]);

  const wasOpenRef = React.useRef(false);

  React.useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      resetDraftFromProps();
      if (!templatesLoaded && allowMultiCentreSplits) {
        void listAllocationTemplatesAction().then((res) => {
          if (res.ok) {
            setTemplates(res.data);
            setTemplatesLoaded(true);
          }
        });
      }
    }
  }, [open, resetDraftFromProps, templatesLoaded, allowMultiCentreSplits]);

  const currentCatState = React.useMemo(
    () =>
      byCategoryRows[selectedCategoryId] ?? {
        mode: "single" as SplitMode,
        rows: [
          {
            rowKey: "r-1",
            costCentreId: "",
            percent: "100",
            amountRupees: "",
          },
        ],
      },
    [byCategoryRows, selectedCategoryId],
  );

  const setCatState = (
    updater: (prev: { mode: SplitMode; rows: DraftSplitRow[] }) => {
      mode: SplitMode;
      rows: DraftSplitRow[];
    },
  ) => {
    setByCategoryRows((prev) => ({
      ...prev,
      [selectedCategoryId]: updater(
        prev[selectedCategoryId] ?? {
          mode: "single",
          rows: [
            {
              rowKey: "r-1",
              costCentreId: "",
              percent: "100",
              amountRupees: "",
            },
          ],
        },
      ),
    }));
  };

  const computedPreviewPaise = React.useMemo(() => {
    const { mode, rows } = currentCatState;
    const valid = rows.filter((r) => r.costCentreId);
    if (valid.length === 0) return new Map<string, number>();
    if (mode === "single") {
      return new Map([[valid[0]!.rowKey, lineAmountPaise]]);
    }
    if (mode === "equal") {
      const shares = computeClientSplitPaise(
        lineAmountPaise,
        valid.map((r, idx) => ({
          costCentreId: r.costCentreId,
          weight: 1,
          order: idx,
        })),
      );
      return new Map(valid.map((r, i) => [r.rowKey, shares[i] ?? 0]));
    }
    if (mode === "percent") {
      const shares = computeClientSplitPaise(
        lineAmountPaise,
        valid.map((r, idx) => ({
          costCentreId: r.costCentreId,
          weight: r.percent || "0",
          order: idx,
        })),
      );
      return new Map(valid.map((r, i) => [r.rowKey, shares[i] ?? 0]));
    }
    return new Map(
      rows.map((r) => {
        try {
          const p = Math.round(
            new Decimal(r.amountRupees || "0").times(100).toNumber(),
          );
          return [r.rowKey, Number.isFinite(p) ? p : 0];
        } catch {
          return [r.rowKey, 0];
        }
      }),
    );
  }, [currentCatState, lineAmountPaise]);

  const percentTotal = React.useMemo(() => {
    return currentCatState.rows
      .filter((r) => r.costCentreId)
      .reduce((acc, r) => {
        try {
          return acc.plus(new Decimal(r.percent || "0"));
        } catch {
          return acc;
        }
      }, new Decimal(0));
  }, [currentCatState.rows]);

  const amountRemainingPaise = React.useMemo(() => {
    const sum = currentCatState.rows.reduce(
      (acc, r) => acc + (computedPreviewPaise.get(r.rowKey) ?? 0),
      0,
    );
    return lineAmountPaise - sum;
  }, [computedPreviewPaise, currentCatState.rows, lineAmountPaise]);

  const handleApplySuggestion = () => {
    if (suggestedProfitCentreId) setDraftPcId(suggestedProfitCentreId);
    if (suggestedCostCentreId) {
      setByCategoryRows((prev) => ({
        ...prev,
        [defaultCatId]: {
          mode: "single",
          rows: [
            {
              rowKey: `${defaultCatId}-sug`,
              costCentreId: suggestedCostCentreId,
              percent: "100",
              amountRupees: paiseToRupeesStr(lineAmountPaise),
            },
          ],
        },
      }));
    }
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const targetCat = tpl.costCategoryId || selectedCategoryId;
    setSelectedCategoryId(targetCat);
    setByCategoryRows((prev) => ({
      ...prev,
      [targetCat]: {
        mode: "percent",
        rows: tpl.rows.map((r, idx) => ({
          rowKey: `tpl-${idx + 1}`,
          costCentreId: r.costCentreId,
          percent: r.percent,
          amountRupees: "",
        })),
      },
    }));
  };

  const handleSaveTemplate = async () => {
    if (!tplName.trim()) {
      setErrorMsg("Enter a template name.");
      return;
    }
    const valid = currentCatState.rows.filter((r) => r.costCentreId);
    if (valid.length === 0) {
      setErrorMsg("Select at least one cost centre before saving a template.");
      return;
    }
    const totalW =
      currentCatState.mode === "percent"
        ? valid.map((r) => ({
            costCentreId: r.costCentreId,
            costCentreName: ccById.get(r.costCentreId)?.name,
            percent: new Decimal(r.percent || "0").toFixed(2),
          }))
        : valid.map((r) => {
            const p = computedPreviewPaise.get(r.rowKey) ?? 0;
            const pct =
              lineAmountPaise > 0
                ? new Decimal(p).div(lineAmountPaise).times(100).toFixed(2)
                : new Decimal(100).div(valid.length).toFixed(2);
            return {
              costCentreId: r.costCentreId,
              costCentreName: ccById.get(r.costCentreId)?.name,
              percent: pct,
            };
          });
    const res = await saveAllocationTemplateAction({
      name: tplName.trim(),
      costCategoryId:
        selectedCategoryId !== "primary" ? selectedCategoryId : null,
      rows: totalW,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setTemplates((prev) => [res.data, ...prev]);
    setTplName("");
    setSaveTplOpen(false);
    toastManager.add({
      title: `Template "${res.data.name}" saved`,
      type: "success",
    });
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (reclassifyMode && reason.trim().length < 3) {
      setErrorMsg("Enter a reason (at least 3 characters) to reclassify.");
      return;
    }

    const outAllocs: LineAllocationDraft[] = [];
    for (const [catId, state] of Object.entries(byCategoryRows)) {
      const valid = state.rows.filter((r) => r.costCentreId);
      if (valid.length === 0) continue;
      const catArg = catId === "primary" ? null : catId;

      if (state.mode === "single") {
        const chosen = valid[0]!;
        outAllocs.push({
          costCategoryId: catArg,
          costCentreId: chosen.costCentreId,
          amountPaise: lineAmountPaise,
          amount: paiseToRupeesStr(lineAmountPaise),
          percent: "100.00",
          shareBasis: "derived",
        });
      } else if (state.mode === "equal") {
        const shares = computeClientSplitPaise(
          lineAmountPaise,
          valid.map((r, idx) => ({
            costCentreId: r.costCentreId,
            weight: 1,
            order: idx,
          })),
        );
        valid.forEach((r, idx) => {
          const amtP = shares[idx] ?? 0;
          const pct =
            lineAmountPaise !== 0
              ? new Decimal(amtP).div(lineAmountPaise).times(100).toFixed(2)
              : new Decimal(100).div(valid.length).toFixed(2);
          outAllocs.push({
            costCategoryId: catArg,
            costCentreId: r.costCentreId,
            amountPaise: amtP,
            amount: paiseToRupeesStr(amtP),
            percent: pct,
            shareBasis: "equal",
          });
        });
      } else if (state.mode === "percent") {
        const pctSum = valid.reduce((acc, r) => {
          try {
            return acc.plus(new Decimal(r.percent || "0"));
          } catch {
            return acc;
          }
        }, new Decimal(0));
        if (pctSum.minus(100).abs().gt(0.05)) {
          setErrorMsg(
            `Percentages must total 100.00% (currently ${pctSum.toFixed(2)}%).`,
          );
          return;
        }
        const shares = computeClientSplitPaise(
          lineAmountPaise,
          valid.map((r, idx) => ({
            costCentreId: r.costCentreId,
            weight: r.percent || "0",
            order: idx,
          })),
        );
        valid.forEach((r, idx) => {
          const amtP = shares[idx] ?? 0;
          outAllocs.push({
            costCategoryId: catArg,
            costCentreId: r.costCentreId,
            amountPaise: amtP,
            amount: paiseToRupeesStr(amtP),
            percent: new Decimal(r.percent || "0").toFixed(2),
            shareBasis: "percent",
          });
        });
      } else {
        let sumPaise = 0;
        const rowsWithP = valid.map((r) => {
          const p = Math.round(
            new Decimal(r.amountRupees || "0").times(100).toNumber(),
          );
          if (!Number.isFinite(p) || p <= 0) {
            throw new Error(
              "Every split row must have a positive rupee amount.",
            );
          }
          sumPaise += p;
          return { costCentreId: r.costCentreId, p };
        });
        if (lineAmountPaise > 0 && Math.abs(lineAmountPaise - sumPaise) > 0) {
          setErrorMsg(
            `Split amounts must equal ${formatInr(paiseToRupeesStr(lineAmountPaise))} (remaining ${formatInr(paiseToRupeesStr(lineAmountPaise - sumPaise))}).`,
          );
          return;
        }
        rowsWithP.forEach((r) => {
          const pct =
            lineAmountPaise > 0
              ? new Decimal(r.p).div(lineAmountPaise).times(100).toFixed(2)
              : "100.00";
          outAllocs.push({
            costCategoryId: catArg,
            costCentreId: r.costCentreId,
            amountPaise: r.p,
            amount: paiseToRupeesStr(r.p),
            percent: pct,
            shareBasis: "amount",
          });
        });
      }
    }

    setSaving(true);
    try {
      await onApply?.({
        profitCentreId: draftPcId,
        allocations: outAllocs,
        reason: reclassifyMode ? reason.trim() : undefined,
      });
      setOpen(false);
    } catch (e) {
      setErrorMsg(
        e instanceof Error ? e.message : "Could not save allocation.",
      );
    } finally {
      setSaving(false);
    }
  };

  // Trigger summary label
  const primaryAllocs = allocations.filter((a) => a.costCentreId);
  const ccNames = Array.from(
    new Set(
      primaryAllocs.map((a) => ccById.get(a.costCentreId)?.name ?? "Centre"),
    ),
  );
  const pcObj = profitCentreId ? pcById.get(profitCentreId) : null;
  const pcLabel = pcObj && !pcObj.isSystem ? pcObj.name : null;

  const hasAssignment = ccNames.length > 0 || Boolean(pcLabel);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant={
              triggerVariant === "button" || !hasAssignment
                ? "secondary"
                : "secondary"
            }
            size="sm"
            disabled={disabled}
            data-testid="line-allocation-trigger"
            className="gap-1.5 font-normal"
          >
            {ccNames.length > 1 ? (
              <SlidersIcon className="size-3 shrink-0" />
            ) : ccNames.length === 1 ? (
              <BuildingIcon className="size-3 shrink-0" />
            ) : pcLabel ? (
              <StoreIcon className="size-3 shrink-0" />
            ) : (
              <SlidersIcon className="size-3 shrink-0 text-muted-foreground" />
            )}
            <span className="max-w-36 truncate">
              {ccNames.length > 1
                ? `${ccNames.length} centres`
                : ccNames.length === 1
                  ? ccNames[0]
                  : pcLabel
                    ? pcLabel
                    : reclassifyMode
                      ? "Reclassify"
                      : "Allocate"}
            </span>
            {ccNames.length > 0 && pcLabel && (
              <Badge
                variant="outline"
                size="xs"
                className="hidden sm:inline-flex"
              >
                {pcLabel}
              </Badge>
            )}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-[440px] max-w-[95vw] p-3.5">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-foreground">
                {reclassifyMode
                  ? "Reclassify line analysis"
                  : "Cost & profit allocation"}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                Line amount:{" "}
                <strong className="text-foreground">
                  {formatInr(paiseToRupeesStr(lineAmountPaise))}
                </strong>
              </span>
            </div>
            {(suggestedCostCentreId || suggestedProfitCentreId) && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleApplySuggestion}
                title={suggestionLabel ?? undefined}
                className="gap-1"
              >
                <SparklesIcon className="size-3" />
                <span>
                  {suggestedCostCentreName || suggestedProfitCentreName}
                </span>
              </Button>
            )}
          </div>

          {trackProfitCentres && (
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Profit centre</Label>
              <ProfitCentrePicker
                profitCentres={profitCentres}
                value={draftPcId}
                suggested={
                  suggestedProfitCentreId
                    ? {
                        id: suggestedProfitCentreId,
                        confidenceLabel: "Suggested",
                        reason: suggestionLabel ?? undefined,
                      }
                    : null
                }
                onChange={(id) => setDraftPcId(id)}
                postingDate={postingDate}
                allowClear
                placeholder="Default / company-wide..."
                onCreated={onCreateProfitCentre}
              />
            </div>
          )}

          {trackCostCentres && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs">Cost centre allocation</Label>
                {allowMultiCentreSplits && (
                  <Tabs
                    value={currentCatState.mode}
                    onValueChange={(v) => {
                      const nextMode = v as SplitMode;
                      setCatState((prev) => ({
                        mode: nextMode,
                        rows:
                          nextMode === "single"
                            ? prev.rows.slice(0, 1)
                            : prev.rows.length >= 2
                              ? prev.rows
                              : [
                                  prev.rows[0] ?? {
                                    rowKey: "r-1",
                                    costCentreId: "",
                                    percent: "50",
                                    amountRupees: "",
                                  },
                                  {
                                    rowKey: `r-${Date.now()}`,
                                    costCentreId: "",
                                    percent: "50",
                                    amountRupees: "",
                                  },
                                ],
                      }));
                    }}
                  >
                    <TabsList size="sm">
                      <TabsTrigger value="single">Single</TabsTrigger>
                      <TabsTrigger value="equal">Split =</TabsTrigger>
                      <TabsTrigger value="percent">%</TabsTrigger>
                      <TabsTrigger value="amount">₹</TabsTrigger>
                    </TabsList>
                  </Tabs>
                )}
              </div>

              {activeCategories.length > 1 && (
                <Tabs
                  value={selectedCategoryId}
                  onValueChange={(v) => setSelectedCategoryId(String(v))}
                >
                  <TabsList size="sm" variant="underline">
                    {activeCategories.map((cat) => (
                      <TabsTrigger key={cat.id} value={cat.id}>
                        {cat.name}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              )}

              <div className="flex flex-col gap-2">
                {currentCatState.rows.map((row, idx) => {
                  const previewP = computedPreviewPaise.get(row.rowKey) ?? 0;
                  return (
                    <div key={row.rowKey} className="flex items-center gap-1.5">
                      <div className="min-w-0 flex-1">
                        <CostCentrePicker
                          costCentres={costCentres}
                          value={row.costCentreId || null}
                          suggested={
                            suggestedCostCentreId
                              ? {
                                  id: suggestedCostCentreId,
                                  confidenceLabel: "Suggested",
                                  reason: suggestionLabel ?? undefined,
                                }
                              : null
                          }
                          onChange={(id, pickedItem) => {
                            setCatState((prev) => ({
                              ...prev,
                              rows: prev.rows.map((r, i) =>
                                i === idx
                                  ? { ...r, costCentreId: id ?? "" }
                                  : r,
                              ),
                            }));
                            if (
                              !draftPcId &&
                              pickedItem?.defaultProfitCentreId
                            ) {
                              setDraftPcId(pickedItem.defaultProfitCentreId);
                            }
                          }}
                          postingDate={postingDate}
                          categoryId={
                            selectedCategoryId !== "primary"
                              ? selectedCategoryId
                              : undefined
                          }
                          allowClear={currentCatState.mode === "single"}
                          placeholder="Select cost centre..."
                          onCreated={onCreateCostCentre}
                        />
                      </div>
                      {currentCatState.mode === "percent" && (
                        <div className="flex w-20 shrink-0 items-center gap-1">
                          <Input
                            size="sm"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            aria-label={`Row ${idx + 1} percent`}
                            value={row.percent}
                            onChange={(e) =>
                              setCatState((prev) => ({
                                ...prev,
                                rows: prev.rows.map((r, i) =>
                                  i === idx
                                    ? { ...r, percent: e.target.value }
                                    : r,
                                ),
                              }))
                            }
                            className="tabular-nums text-right"
                          />
                          <span className="text-xs text-muted-foreground">
                            %
                          </span>
                        </div>
                      )}
                      {currentCatState.mode === "amount" && (
                        <div className="w-24 shrink-0">
                          <Input
                            size="sm"
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Row ${idx + 1} rupee amount`}
                            value={row.amountRupees}
                            onChange={(e) =>
                              setCatState((prev) => ({
                                ...prev,
                                rows: prev.rows.map((r, i) =>
                                  i === idx
                                    ? { ...r, amountRupees: e.target.value }
                                    : r,
                                ),
                              }))
                            }
                            placeholder="0.00"
                            className="tabular-nums text-right"
                          />
                        </div>
                      )}
                      {currentCatState.mode !== "single" && (
                        <>
                          <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                            {formatInr(paiseToRupeesStr(previewP))}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            disabled={currentCatState.rows.length <= 2}
                            onClick={() =>
                              setCatState((prev) => ({
                                ...prev,
                                rows: prev.rows.filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label="Remove split row"
                          >
                            <TrashIcon className="size-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {currentCatState.mode !== "single" && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() =>
                      setCatState((prev) => ({
                        ...prev,
                        rows: [
                          ...prev.rows,
                          {
                            rowKey: `r-${Date.now()}-${prev.rows.length}`,
                            costCentreId: "",
                            percent: "0",
                            amountRupees: "",
                          },
                        ],
                      }))
                    }
                    className="gap-1"
                  >
                    <PlusIcon className="size-3" />
                    Add row
                  </Button>

                  <div className="flex items-center gap-2">
                    {currentCatState.mode === "percent" && (
                      <Badge
                        variant={
                          percentTotal.minus(100).abs().lte(0.05)
                            ? "success-light"
                            : "warning-light"
                        }
                        size="xs"
                      >
                        Total: {percentTotal.toFixed(2)}%
                      </Badge>
                    )}
                    {currentCatState.mode === "amount" && (
                      <Badge
                        variant={
                          amountRemainingPaise === 0
                            ? "success-light"
                            : "warning-light"
                        }
                        size="xs"
                      >
                        Remaining:{" "}
                        {formatInr(paiseToRupeesStr(amountRemainingPaise))}
                      </Badge>
                    )}
                  </div>
                </div>
              )}

              {allowMultiCentreSplits && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                  {templates.length > 0 ? (
                    <Select
                      onValueChange={(v) => v && handleApplyTemplate(String(v))}
                    >
                      <SelectTrigger size="sm" className="w-44 text-xs">
                        <SelectValue placeholder="Apply template..." />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      No saved split templates
                    </span>
                  )}

                  {currentCatState.mode !== "single" && !saveTplOpen && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      onClick={() => setSaveTplOpen(true)}
                    >
                      Save as template
                    </Button>
                  )}
                </div>
              )}

              {saveTplOpen && (
                <div className="flex items-center gap-1.5">
                  <Input
                    size="sm"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Template name (e.g. Head Office 60/40)"
                    className="flex-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleSaveTemplate}
                  >
                    Save
                  </Button>
                </div>
              )}
            </div>
          )}

          {reclassifyMode && (
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Reason for reclassification</Label>
              <Input
                size="sm"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Tagged to Maharashtra branch project"
                className="text-xs"
              />
            </div>
          )}

          {errorMsg && (
            <Alert variant="error">
              <AlertDescription className="text-xs">
                {errorMsg}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => {
                setDraftPcId(null);
                setByCategoryRows({
                  [defaultCatId]: {
                    mode: "single",
                    rows: [
                      {
                        rowKey: "cleared",
                        costCentreId: "",
                        percent: "100",
                        amountRupees: "",
                      },
                    ],
                  },
                });
              }}
            >
              Clear
            </Button>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={handleSubmit}
                data-testid="allocation-apply-btn"
                loading={saving}
              >
                <CheckIcon className="size-3.5" />
                Apply
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
