"use client";

import * as React from "react";
import { D, ensureMoneyDecimalConfig } from "@coridawn/contracts/money";
import type { FlowAccount } from "@coridawn/services/transactions";
import type {
  FlowCostCentreAllocationInput,
  FlowId,
  FlowLine,
  ItcEligibilityKind,
} from "@coridawn/services/transactions/flows";
import type { AllocationTemplateDto } from "@coridawn/services/cpc";
import { TDS_TCS_RULES, resolveStatutoryRegimeForDate } from "@coridawn/tax";
import {
  isExpiryBeforeMfg,
  suggestExpiryFromMfg,
} from "@coridawn/services/stock/batch-utils";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { listAllocationTemplatesAction } from "@/app/(shell)/accounting/cpc-actions";
import type { CpcEntryContext } from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import {
  GodownPicker,
  type GodownOption,
} from "@/components/patterns/godown-picker";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  CopyIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Separator } from "@coridawn/ui/components/ui/separator";
import {
  Sheet,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetDescription,
} from "@coridawn/ui/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { formatInr } from "../../../indian-states";
import type { TaxRateOption } from "../../../types";
import type { LineExtraMeta } from "../../../sections/items-section";
import { rescaleFlowLineAllocations } from "@/modules/transactions/hydrate-initial-flow";
import {
  ITC_ELIGIBILITY_OPTIONS,
  buildCentrePickerSuggestions,
  computeDecimalSplitPaise,
  computeDiscountFromPercent,
  computeDiscountPercentFromAmount,
  computeLineNetDecimal,
  decimalToPaise,
  isLineCostCentreNotApplicable,
  paiseToRupees,
  resolveProfitCentreSourceLabel,
  type ExtendedSmartLineBundleResult,
} from "./line-dimensions";

ensureMoneyDecimalConfig();

type SplitMode = "single" | "equal" | "percent" | "amount";

interface DraftSplitRow {
  rowKey: string;
  costCentreId: string;
  percent: string;
  amountRupees: string;
}

export interface InternalOrderOption {
  id: string;
  code: string;
  name: string;
}

export interface LineAccountingDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lineIndex: number;
  lines: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  flowId: FlowId;
  postingDate?: string;
  accounts?: FlowAccount[];
  stockItems: StockItemOption[];
  taxRates: TaxRateOption[];
  godowns: GodownOption[];
  selectedGodownId?: string | null;
  cpcContext?: CpcEntryContext | null;
  cpcTier?: "essentials" | "controller" | "enterprise";
  statisticalTrackingEnabled?: boolean;
  internalOrders?: InternalOrderOption[];
  defaultProfitCentreId?: string | null;
  defaultCostCentreId?: string | null;
  lineBundle?: ExtendedSmartLineBundleResult | null;
  onAcceptAndRememberRule?: (
    lineKey: string,
    bundle: ExtendedSmartLineBundleResult,
  ) => void;
  onSaveLine: (
    index: number,
    nextLine: FlowLine,
    nextMetaPatch: Partial<LineExtraMeta>,
  ) => void;
  onCopyDimensionsToAll?: (sourceLine: FlowLine) => void;
}

export function LineAccountingDrawer({
  open,
  onOpenChange,
  lineIndex,
  lines,
  lineMeta,
  flowId,
  postingDate,
  accounts = [],
  stockItems,
  taxRates,
  godowns,
  selectedGodownId = null,
  cpcContext,
  cpcTier = "essentials",
  statisticalTrackingEnabled = false,
  internalOrders = [],
  defaultProfitCentreId = null,
  defaultCostCentreId = null,
  lineBundle = null,
  onAcceptAndRememberRule,
  onSaveLine,
  onCopyDimensionsToAll,
}: LineAccountingDrawerProps) {
  const line = lines[lineIndex] ?? null;
  const meta = line
    ? (lineMeta[line.key] ?? {
        hsnSac: "",
        unit: "Nos",
        discountMode: "amount" as const,
        discountPercent: "0",
      })
    : {
        hsnSac: "",
        unit: "Nos",
        discountMode: "amount" as const,
        discountPercent: "0",
      };

  const accountsById = React.useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const stockItemsById = React.useMemo(
    () => new Map(stockItems.map((s) => [s.id, s])),
    [stockItems],
  );
  const ccById = React.useMemo(
    () => new Map((cpcContext?.costCentres ?? []).map((c) => [c.id, c])),
    [cpcContext?.costCentres],
  );

  const eligibleLedgers = React.useMemo(() => {
    return accounts.filter(
      (a) =>
        !a.isParty &&
        a.reservedKey !== "duties_taxes" &&
        a.reservedKey !== "duties_and_taxes",
    );
  }, [accounts]);

  const activeCategories = React.useMemo(
    () => (cpcContext?.costCategories ?? []).filter((c) => c.active),
    [cpcContext?.costCategories],
  );
  const defaultCatId =
    activeCategories.find((c) => c.isPrimary)?.id ??
    activeCategories[0]?.id ??
    "primary";

  const tdsRules = React.useMemo(() => {
    const regime = resolveStatutoryRegimeForDate(postingDate);
    return TDS_TCS_RULES.filter(
      (r) => r.kind === "tds" && !r.isRepealed && r.regime === regime,
    );
  }, [postingDate]);

  // Local draft state for safe multi-split / percentage editing before commit
  const [draftLine, setDraftLine] = React.useState<FlowLine | null>(null);
  const [draftHsnSac, setDraftHsnSac] = React.useState("");
  const [draftDiscountMode, setDraftDiscountMode] = React.useState<
    "amount" | "percent"
  >("amount");
  const [draftDiscountPct, setDraftDiscountPct] = React.useState("0");
  const [splitMode, setSplitMode] = React.useState<SplitMode>("single");
  const [splitRows, setSplitRows] = React.useState<DraftSplitRow[]>([]);
  const [templates, setTemplates] = React.useState<AllocationTemplateDto[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = React.useState(false);
  const [splitError, setSplitError] = React.useState<string | null>(null);
  const [ccNaOverridden, setCcNaOverridden] = React.useState(false);
  const rowSeqRef = React.useRef(1);

  const seedDraftFromLine = React.useCallback(
    (source: FlowLine, sourceMeta: LineExtraMeta) => {
      setDraftLine({ ...source });
      setDraftHsnSac(sourceMeta.hsnSac || source.hsnSac || "");
      const pctFromLine =
        source.discountPercent ?? sourceMeta.discountPercent ?? "0";
      let hasPct: boolean;
      try {
        hasPct = D(pctFromLine || "0").gt(0);
      } catch {
        hasPct = false;
      }
      setDraftDiscountMode(
        sourceMeta.discountMode === "percent" || hasPct ? "percent" : "amount",
      );
      setDraftDiscountPct(hasPct ? D(pctFromLine || "0").toString() : "0");
      setSplitError(null);

      const linePaise = decimalToPaise(
        computeLineNetDecimal(source).toFixed(2),
      );
      const allocs = (source.costCentreAllocations ?? []).filter(
        (a) => a.costCentreId,
      );
      if (allocs.length === 0) {
        setSplitMode("single");
        setSplitRows([
          {
            rowKey: `split-${rowSeqRef.current++}`,
            costCentreId: "",
            percent: "100",
            amountRupees: paiseToRupees(linePaise),
          },
        ]);
      } else if (allocs.length === 1) {
        const one = allocs[0]!;
        setSplitMode("single");
        setSplitRows([
          {
            rowKey: `split-${rowSeqRef.current++}`,
            costCentreId: one.costCentreId,
            percent:
              one.percent !== null && one.percent !== undefined
                ? String(one.percent)
                : "100",
            amountRupees:
              one.amount ??
              (one.amountPaise
                ? paiseToRupees(one.amountPaise)
                : paiseToRupees(linePaise)),
          },
        ]);
      } else {
        const basis = allocs[0]?.shareBasis;
        const nextMode: SplitMode =
          basis === "equal"
            ? "equal"
            : basis === "amount"
              ? "amount"
              : "percent";
        setSplitMode(nextMode);
        setSplitRows(
          allocs.map((a) => ({
            rowKey: `split-${rowSeqRef.current++}`,
            costCentreId: a.costCentreId,
            percent:
              a.percent !== null && a.percent !== undefined
                ? String(a.percent)
                : "",
            amountRupees:
              a.amount ?? (a.amountPaise ? paiseToRupees(a.amountPaise) : ""),
          })),
        );
      }
    },
    [],
  );

  React.useEffect(() => {
    if (open && line) {
      setCcNaOverridden(false);
      seedDraftFromLine(line, meta);
      if (
        cpcContext?.enabled &&
        cpcContext.settings?.allowMultiCentreSplits !== false &&
        !templatesLoaded
      ) {
        void listAllocationTemplatesAction().then((res) => {
          if (res.ok) {
            setTemplates(res.data);
            setTemplatesLoaded(true);
          }
        });
      }
    }
    // Re-seed whenever the drawer opens or switches lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lineIndex, line?.key]);

  const activeDraft = draftLine ?? line;
  const lineItem = activeDraft?.stockItemId
    ? (stockItemsById.get(activeDraft.stockItemId) ?? null)
    : null;
  const lineAccount = activeDraft?.accountId
    ? (accountsById.get(activeDraft.accountId) ?? null)
    : null;

  const isResaleNa = activeDraft
    ? isLineCostCentreNotApplicable({
        flowId,
        account: lineAccount,
        stockItem: lineItem,
      })
    : false;
  const hasExplicitSplit = splitRows.some((r) => Boolean(r.costCentreId));
  const effectiveCcNa =
    (isResaleNa || Boolean(lineBundle?.recommendedCostCentreNa)) &&
    !ccNaOverridden &&
    !hasExplicitSplit;

  const pcSuggestions = React.useMemo(
    () =>
      buildCentrePickerSuggestions(
        lineBundle,
        "profit_centre",
        line
          ? {
              id: cpcContext?.lineSuggestions?.[line.key]
                ?.suggestedProfitCentreId,
              reason: cpcContext?.lineSuggestions?.[line.key]?.suggestionLabel,
            }
          : null,
      ),
    [cpcContext?.lineSuggestions, line, lineBundle],
  );
  const ccSuggestions = React.useMemo(
    () =>
      buildCentrePickerSuggestions(
        lineBundle,
        "cost_centre",
        line
          ? {
              id: cpcContext?.lineSuggestions?.[line.key]
                ?.suggestedCostCentreId,
              reason: cpcContext?.lineSuggestions?.[line.key]?.suggestionLabel,
            }
          : null,
      ),
    [cpcContext?.lineSuggestions, line, lineBundle],
  );

  const lineNetDec = activeDraft ? computeLineNetDecimal(activeDraft) : D(0);
  const lineAmountPaise = decimalToPaise(lineNetDec.toFixed(2));

  const computedPreviewPaise = React.useMemo(() => {
    const valid = splitRows.filter((r) => r.costCentreId);
    if (valid.length === 0) return new Map<string, number>();
    if (splitMode === "single") {
      return new Map([[valid[0]!.rowKey, lineAmountPaise]]);
    }
    if (splitMode === "equal") {
      const shares = computeDecimalSplitPaise(
        lineAmountPaise,
        valid.map((r) => ({ costCentreId: r.costCentreId, weight: "1" })),
      );
      return new Map(valid.map((r, i) => [r.rowKey, shares[i] ?? 0]));
    }
    if (splitMode === "percent") {
      const shares = computeDecimalSplitPaise(
        lineAmountPaise,
        valid.map((r) => ({
          costCentreId: r.costCentreId,
          weight: r.percent || "0",
        })),
      );
      return new Map(valid.map((r, i) => [r.rowKey, shares[i] ?? 0]));
    }
    return new Map(
      splitRows.map((r) => [r.rowKey, decimalToPaise(r.amountRupees)]),
    );
  }, [lineAmountPaise, splitMode, splitRows]);

  const percentTotal = React.useMemo(() => {
    return splitRows
      .filter((r) => r.costCentreId)
      .reduce((acc, r) => {
        try {
          return acc.plus(D(r.percent || "0"));
        } catch {
          return acc;
        }
      }, D(0));
  }, [splitRows]);

  const amountRemainingPaise = React.useMemo(() => {
    const allocatedSum = splitRows.reduce(
      (sum, r) => sum + (computedPreviewPaise.get(r.rowKey) ?? 0),
      0,
    );
    return lineAmountPaise - allocatedSum;
  }, [computedPreviewPaise, lineAmountPaise, splitRows]);

  if (!activeDraft) return null;

  const buildValidatedAllocations = ():
    FlowCostCentreAllocationInput[] | null => {
    if (effectiveCcNa || !cpcContext?.enabled) return [];
    const valid = splitRows.filter((r) => r.costCentreId);
    if (valid.length === 0) return [];

    const catArg = defaultCatId === "primary" ? null : defaultCatId;

    if (splitMode === "single") {
      const chosen = valid[0]!;
      return [
        {
          costCategoryId: catArg,
          costCentreId: chosen.costCentreId,
          costCentreName: ccById.get(chosen.costCentreId)?.name ?? null,
          amountPaise: lineAmountPaise,
          amount: paiseToRupees(lineAmountPaise),
          percent: "100.00",
          shareBasis: "derived",
          source: "user",
        },
      ];
    }

    if (splitMode === "equal") {
      const shares = computeDecimalSplitPaise(
        lineAmountPaise,
        valid.map((r) => ({ costCentreId: r.costCentreId, weight: "1" })),
      );
      return valid.map((r, idx) => {
        const amtP = shares[idx] ?? 0;
        const pct =
          lineAmountPaise > 0
            ? D(amtP).div(lineAmountPaise).times(100).toFixed(2)
            : D(100).div(valid.length).toFixed(2);
        return {
          costCategoryId: catArg,
          costCentreId: r.costCentreId,
          costCentreName: ccById.get(r.costCentreId)?.name ?? null,
          amountPaise: amtP,
          amount: paiseToRupees(amtP),
          percent: pct,
          shareBasis: "equal",
          source: "user",
        };
      });
    }

    if (splitMode === "percent") {
      if (percentTotal.minus(100).abs().gt("0.05")) {
        setSplitError(
          `Split percentages must total 100.00% (currently ${percentTotal.toFixed(2)}%).`,
        );
        return null;
      }
      const shares = computeDecimalSplitPaise(
        lineAmountPaise,
        valid.map((r) => ({
          costCentreId: r.costCentreId,
          weight: r.percent || "0",
        })),
      );
      return valid.map((r, idx) => {
        const amtP = shares[idx] ?? 0;
        return {
          costCategoryId: catArg,
          costCentreId: r.costCentreId,
          costCentreName: ccById.get(r.costCentreId)?.name ?? null,
          amountPaise: amtP,
          amount: paiseToRupees(amtP),
          percent: D(r.percent || "0").toFixed(2),
          shareBasis: "percent",
          source: "user",
        };
      });
    }

    // "amount" mode
    const totalAmtPaise = valid.reduce(
      (sum, r) => sum + decimalToPaise(r.amountRupees),
      0,
    );
    if (lineAmountPaise > 0 && Math.abs(totalAmtPaise - lineAmountPaise) > 0) {
      setSplitError(
        `Allocated amounts (${formatInr(paiseToRupees(totalAmtPaise))}) must match line total (${formatInr(paiseToRupees(lineAmountPaise))}).`,
      );
      return null;
    }
    return valid.map((r) => {
      const amtP = decimalToPaise(r.amountRupees);
      const pct =
        lineAmountPaise > 0
          ? D(amtP).div(lineAmountPaise).times(100).toFixed(2)
          : "0.00";
      return {
        costCategoryId: catArg,
        costCentreId: r.costCentreId,
        costCentreName: ccById.get(r.costCentreId)?.name ?? null,
        amountPaise: amtP,
        amount: paiseToRupees(amtP),
        percent: pct,
        shareBasis: "amount",
        source: "user",
      };
    });
  };

  const handleApplyAndClose = () => {
    const validatedAllocs = buildValidatedAllocations();
    if (validatedAllocs === null) return;

    const finalLine: FlowLine = {
      ...activeDraft,
      hsnSac: draftHsnSac.trim() || null,
      costCentreAllocations: effectiveCcNa
        ? undefined
        : validatedAllocs.length > 0
          ? validatedAllocs
          : undefined,
    };

    onSaveLine(lineIndex, finalLine, {
      hsnSac: draftHsnSac.trim(),
      discountMode: draftDiscountMode,
      discountPercent: draftDiscountPct,
    });
    onOpenChange(false);
  };

  const handleCopyFromLineAbove = () => {
    if (lineIndex <= 0) return;
    const above = lines[lineIndex - 1];
    if (!above) return;
    const rescaledAllocs =
      !effectiveCcNa &&
      above.costCentreAllocations &&
      above.costCentreAllocations.length > 0
        ? lineAmountPaise > 0
          ? rescaleFlowLineAllocations(
              above.costCentreAllocations,
              lineAmountPaise,
            )
          : above.costCentreAllocations
        : undefined;

    const nextDraft: FlowLine = {
      ...activeDraft,
      profitCentreId: above.profitCentreId ?? defaultProfitCentreId ?? null,
      profitCentreSource: above.profitCentreId
        ? "user"
        : activeDraft.profitCentreSource,
      costCentreAllocations: rescaledAllocs,
      postingType: above.postingType ?? activeDraft.postingType ?? null,
      internalOrderId:
        above.internalOrderId ?? activeDraft.internalOrderId ?? null,
      costCategoryValues: above.costCategoryValues
        ? { ...above.costCategoryValues }
        : activeDraft.costCategoryValues,
      godownId: above.godownId ?? activeDraft.godownId ?? null,
      godownOverridden: Boolean(
        above.godownId &&
        selectedGodownId &&
        above.godownId !== selectedGodownId,
      ),
      itcEligibility:
        above.itcEligibility ?? activeDraft.itcEligibility ?? null,
      tdsSection: above.tdsSection ?? activeDraft.tdsSection ?? null,
      tdsRate: above.tdsRate ?? activeDraft.tdsRate ?? null,
    };
    seedDraftFromLine(nextDraft, {
      ...meta,
      hsnSac: draftHsnSac,
      discountMode: draftDiscountMode,
      discountPercent: draftDiscountPct,
    });
    toastManager.add({
      title: `Copied dimensions from line ${lineIndex}`,
      type: "success",
    });
  };

  const handleCopyToAllLines = () => {
    if (!onCopyDimensionsToAll) return;
    const validatedAllocs = buildValidatedAllocations();
    if (validatedAllocs === null) return;
    const prepared: FlowLine = {
      ...activeDraft,
      hsnSac: draftHsnSac.trim() || null,
      costCentreAllocations: effectiveCcNa
        ? undefined
        : validatedAllocs.length > 0
          ? validatedAllocs
          : undefined,
    };
    onSaveLine(lineIndex, prepared, {
      hsnSac: draftHsnSac.trim(),
      discountMode: draftDiscountMode,
      discountPercent: draftDiscountPct,
    });
    onCopyDimensionsToAll(prepared);
    toastManager.add({
      title: "Copied dimensions to all lines (resale stock CC rules preserved)",
      type: "success",
    });
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setSplitMode("percent");
    setSplitError(null);
    setSplitRows(
      tpl.rows.map((r) => ({
        rowKey: `tpl-${rowSeqRef.current++}`,
        costCentreId: r.costCentreId,
        percent: r.percent,
        amountRupees: "",
      })),
    );
  };

  const showPurchaseStatutory =
    flowId === "purchase" ||
    flowId === "purchase-return" ||
    Boolean(activeDraft.itcEligibility);
  const showStatisticalToggle =
    cpcTier === "controller" ||
    cpcTier === "enterprise" ||
    statisticalTrackingEnabled ||
    activeDraft.postingType === "STATISTICAL";
  const allowMultiSplits =
    cpcContext?.settings?.allowMultiCentreSplits !== false;
  const expiryError = isExpiryBeforeMfg(
    activeDraft.manufacturingDate,
    activeDraft.expiryDate,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup side="right" className="max-w-xl p-0">
        <SheetHeader className="border-0 bg-transparent px-6 pt-6 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <SheetTitle className="text-base">
              Line {lineIndex + 1} · Accounting &amp; Dimensions
            </SheetTitle>
            <Badge variant="outline" className="tabular-nums">
              {formatInr(lineNetDec.toFixed(2))}
            </Badge>
          </div>
          <SheetDescription>
            {activeDraft.description || lineItem?.name || "Line item details"}
          </SheetDescription>

          {/* Batch Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={lineIndex === 0}
              onClick={handleCopyFromLineAbove}
            >
              <CopyIcon className="size-3.5" aria-hidden="true" />
              <span>Copy from line above</span>
            </Button>
            {onCopyDimensionsToAll && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={lines.length <= 1}
                onClick={handleCopyToAllLines}
              >
                <CopyIcon className="size-3.5" aria-hidden="true" />
                <span>Copy dimensions to all lines</span>
              </Button>
            )}
          </div>
        </SheetHeader>

        <SheetPanel className="flex flex-col gap-5 px-6 py-4">
          {lineBundle?.warnings && lineBundle.warnings.length > 0 && (
            <div className="flex flex-col gap-2">
              {lineBundle.warnings.map((w) => (
                <Alert
                  key={`${w.dimension}:${w.code}:${w.suggestedId}`}
                  variant="warning"
                >
                  <AlertTitle>Pattern mismatch</AlertTitle>
                  <AlertDescription>{w.message}</AlertDescription>
                  <AlertAction>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (w.dimension === "profit_centre") {
                          setDraftLine((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  profitCentreId: w.suggestedId,
                                  profitCentreSource: "user",
                                }
                              : prev,
                          );
                        } else {
                          setCcNaOverridden(true);
                          setSplitMode("single");
                          setSplitError(null);
                          setSplitRows([
                            {
                              rowKey: `warn-${rowSeqRef.current++}`,
                              costCentreId: w.suggestedId,
                              percent: "100",
                              amountRupees: paiseToRupees(lineAmountPaise),
                            },
                          ]);
                        }
                      }}
                    >
                      Switch to {w.suggestedName}
                    </Button>
                  </AlertAction>
                </Alert>
              ))}
            </div>
          )}

          {lineBundle?.sharedOverheadNote && (
            <Alert variant="info">
              <AlertTitle>Shared overhead</AlertTitle>
              <AlertDescription>
                {lineBundle.sharedOverheadNote}
              </AlertDescription>
            </Alert>
          )}

          {lineBundle?.suggestedSplitTemplate && !effectiveCcNa && (
            <Alert variant="info">
              <AlertTitle>Suggested split template</AlertTitle>
              <AlertDescription>
                {lineBundle.suggestedSplitTemplate.name} —{" "}
                {lineBundle.suggestedSplitTemplate.reason}
              </AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const tpl = lineBundle.suggestedSplitTemplate!;
                    setSplitMode("percent");
                    setSplitError(null);
                    setSplitRows(
                      tpl.rows.map((r) => ({
                        rowKey: `sug-tpl-${rowSeqRef.current++}`,
                        costCentreId: r.costCentreId,
                        percent: r.percent,
                        amountRupees: "",
                      })),
                    );
                  }}
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  <span>Apply {lineBundle.suggestedSplitTemplate.name}</span>
                </Button>
              </AlertAction>
            </Alert>
          )}

          {/* 1. Profit & Cost Centres */}
          {cpcContext?.enabled && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  Profit &amp; Cost Centres
                </h3>
                <div className="flex items-center gap-1.5">
                  {activeDraft.profitCentreId && (
                    <Badge variant="outline">
                      {resolveProfitCentreSourceLabel(
                        activeDraft.profitCentreSource,
                      )}
                    </Badge>
                  )}
                  {lineBundle?.canSaveAsRule &&
                    onAcceptAndRememberRule &&
                    line && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() =>
                          onAcceptAndRememberRule(line.key, lineBundle)
                        }
                      >
                        <SparklesIcon className="size-3.5" aria-hidden="true" />
                        <span>Remember rule</span>
                      </Button>
                    )}
                </div>
              </div>

              {cpcContext.settings?.trackProfitCentres !== false && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium">Profit Centre</Label>
                    {activeDraft.profitCentreId && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() =>
                          setDraftLine((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  profitCentreId: null,
                                  profitCentreSource: null,
                                }
                              : prev,
                          )
                        }
                      >
                        Clear override
                      </Button>
                    )}
                  </div>
                  <ProfitCentrePicker
                    profitCentres={cpcContext.profitCentres}
                    value={activeDraft.profitCentreId ?? null}
                    suggestions={pcSuggestions}
                    suggested={pcSuggestions[0] ?? null}
                    onChange={(pcId) =>
                      setDraftLine((prev) =>
                        prev
                          ? {
                              ...prev,
                              profitCentreId: pcId,
                              profitCentreSource: pcId ? "user" : null,
                            }
                          : prev,
                      )
                    }
                    postingDate={postingDate}
                    allowClear
                    placeholder={
                      defaultProfitCentreId
                        ? `Inherits: ${cpcContext.profitCentres.find((p) => p.id === defaultProfitCentreId)?.name ?? "Default"}`
                        : "Select profit centre..."
                    }
                    onCreated={cpcContext.onCreateProfitCentre}
                  />
                </div>
              )}

              {cpcContext.settings?.trackCostCentres !== false && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-medium">Cost Centre</Label>
                    {effectiveCcNa ? (
                      <Badge variant="secondary">N/A (Resale Stock)</Badge>
                    ) : (
                      templates.length > 0 &&
                      allowMultiSplits && (
                        <Select
                          value=""
                          onValueChange={(tplId) => {
                            if (tplId) handleApplyTemplate(tplId);
                          }}
                        >
                          <SelectTrigger size="sm" className="w-48 text-xs">
                            <SelectValue placeholder="Apply split template..." />
                          </SelectTrigger>
                          <SelectContent>
                            {templates.map((tpl) => (
                              <SelectItem key={tpl.id} value={tpl.id}>
                                {tpl.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )
                    )}
                  </div>

                  {effectiveCcNa ? (
                    <Alert variant="info">
                      <AlertTitle>Cost Centre not applicable</AlertTitle>
                      <AlertDescription>
                        {lineBundle?.naReason ??
                          "Resale inventory purchases post to Balance Sheet stock; Cost Centres apply to P&L expense and revenue lines."}
                      </AlertDescription>
                      <AlertAction>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setCcNaOverridden(true)}
                        >
                          Override
                        </Button>
                      </AlertAction>
                    </Alert>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {allowMultiSplits && (
                        <Tabs
                          value={splitMode}
                          onValueChange={(val) => {
                            const nextMode = val as SplitMode;
                            setSplitMode(nextMode);
                            setSplitError(null);
                            if (nextMode !== "single" && splitRows.length < 2) {
                              setSplitRows((prev) => [
                                ...(prev.length > 0
                                  ? prev
                                  : [
                                      {
                                        rowKey: `split-${rowSeqRef.current++}`,
                                        costCentreId: "",
                                        percent: "50",
                                        amountRupees: "",
                                      },
                                    ]),
                                {
                                  rowKey: `split-${rowSeqRef.current++}`,
                                  costCentreId: "",
                                  percent: "50",
                                  amountRupees: "",
                                },
                              ]);
                            }
                          }}
                        >
                          <TabsList className="w-full">
                            <TabsTrigger value="single">Single</TabsTrigger>
                            <TabsTrigger value="equal">Equal</TabsTrigger>
                            <TabsTrigger value="percent">% Split</TabsTrigger>
                            <TabsTrigger value="amount">₹ Amount</TabsTrigger>
                          </TabsList>
                        </Tabs>
                      )}

                      {splitMode === "single" ? (
                        <CostCentrePicker
                          costCentres={cpcContext.costCentres}
                          value={splitRows[0]?.costCentreId || null}
                          suggestions={ccSuggestions}
                          suggested={ccSuggestions[0] ?? null}
                          onChange={(ccId) => {
                            setSplitError(null);
                            setSplitRows([
                              {
                                rowKey:
                                  splitRows[0]?.rowKey ??
                                  `split-${rowSeqRef.current++}`,
                                costCentreId: ccId ?? "",
                                percent: "100",
                                amountRupees: paiseToRupees(lineAmountPaise),
                              },
                            ]);
                          }}
                          postingDate={postingDate}
                          allowClear
                          placeholder={
                            defaultCostCentreId
                              ? `Inherits: ${ccById.get(defaultCostCentreId)?.name ?? "Default"}`
                              : "Select cost centre..."
                          }
                          onCreated={cpcContext.onCreateCostCentre}
                        />
                      ) : (
                        <div className="flex flex-col gap-2">
                          {splitRows.map((row, rIdx) => {
                            const previewPaise =
                              computedPreviewPaise.get(row.rowKey) ?? 0;
                            return (
                              <div
                                key={row.rowKey}
                                className="flex items-center gap-2"
                              >
                                <div className="min-w-0 flex-1">
                                  <CostCentrePicker
                                    costCentres={cpcContext.costCentres}
                                    value={row.costCentreId || null}
                                    onChange={(ccId) => {
                                      setSplitError(null);
                                      setSplitRows((prev) =>
                                        prev.map((item, i) =>
                                          i === rIdx
                                            ? {
                                                ...item,
                                                costCentreId: ccId ?? "",
                                              }
                                            : item,
                                        ),
                                      );
                                    }}
                                    postingDate={postingDate}
                                    allowClear
                                    placeholder={`Cost centre ${rIdx + 1}...`}
                                    onCreated={cpcContext.onCreateCostCentre}
                                  />
                                </div>
                                {splitMode === "percent" && (
                                  <Input
                                    size="sm"
                                    aria-label={`Split row ${rIdx + 1} percentage`}
                                    value={row.percent}
                                    onChange={(e) => {
                                      setSplitError(null);
                                      const val = e.target.value;
                                      setSplitRows((prev) =>
                                        prev.map((item, i) =>
                                          i === rIdx
                                            ? { ...item, percent: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                    placeholder="%"
                                    className="w-20 text-right tabular-nums"
                                  />
                                )}
                                {splitMode === "amount" && (
                                  <Input
                                    size="sm"
                                    aria-label={`Split row ${rIdx + 1} rupee amount`}
                                    value={row.amountRupees}
                                    onChange={(e) => {
                                      setSplitError(null);
                                      const val = e.target.value;
                                      setSplitRows((prev) =>
                                        prev.map((item, i) =>
                                          i === rIdx
                                            ? { ...item, amountRupees: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                    placeholder="0.00"
                                    className="w-28 text-right tabular-nums"
                                  />
                                )}
                                {splitMode !== "amount" && (
                                  <span className="w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                                    {formatInr(paiseToRupees(previewPaise))}
                                  </span>
                                )}
                                <Button
                                  type="button"
                                  variant="tertiary"
                                  size="icon"
                                  aria-label={`Remove split row ${rIdx + 1}`}
                                  disabled={splitRows.length <= 2}
                                  onClick={() =>
                                    setSplitRows((prev) =>
                                      prev.filter((_, i) => i !== rIdx),
                                    )
                                  }
                                >
                                  <TrashIcon className="size-3.5" />
                                </Button>
                              </div>
                            );
                          })}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setSplitRows((prev) => [
                                  ...prev,
                                  {
                                    rowKey: `split-${rowSeqRef.current++}`,
                                    costCentreId: "",
                                    percent: "0",
                                    amountRupees: "0.00",
                                  },
                                ])
                              }
                            >
                              <PlusIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Add split</span>
                            </Button>
                            {splitMode === "percent" && (
                              <span className="tabular-nums">
                                Total: {percentTotal.toFixed(2)}% / 100.00%
                              </span>
                            )}
                            {splitMode === "amount" && (
                              <span className="tabular-nums">
                                Remaining:{" "}
                                {formatInr(paiseToRupees(amountRemainingPaise))}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {splitError && (
                        <Alert variant="error">
                          <AlertDescription>{splitError}</AlertDescription>
                        </Alert>
                      )}
                    </div>
                  )}
                </div>
              )}

              {showStatisticalToggle && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs font-medium">Posting Type</Label>
                  <Select
                    value={activeDraft.postingType ?? "REAL"}
                    onValueChange={(val) => {
                      if (val === "REAL" || val === "STATISTICAL") {
                        setDraftLine((prev) =>
                          prev ? { ...prev, postingType: val } : prev,
                        );
                      }
                    }}
                  >
                    <SelectTrigger size="sm" className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="REAL">
                        REAL — Financial &amp; Management Books
                      </SelectItem>
                      <SelectItem value="STATISTICAL">
                        STATISTICAL — Analytics / Memo Only
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {(internalOrders.length > 0 || activeDraft.internalOrderId) && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs font-medium">Internal Order</Label>
                  {internalOrders.length > 0 ? (
                    <Select
                      value={activeDraft.internalOrderId ?? "__none__"}
                      onValueChange={(val) =>
                        setDraftLine((prev) =>
                          prev
                            ? {
                                ...prev,
                                internalOrderId:
                                  !val || val === "__none__" ? null : val,
                              }
                            : prev,
                        )
                      }
                    >
                      <SelectTrigger size="sm" className="text-xs">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {internalOrders.map((io) => (
                          <SelectItem key={io.id} value={io.id}>
                            {io.code} · {io.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="info-light">Internal Order linked</Badge>
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() =>
                          setDraftLine((prev) =>
                            prev ? { ...prev, internalOrderId: null } : prev,
                          )
                        }
                      >
                        <XIcon className="size-3.5" aria-hidden="true" />
                        <span>Clear</span>
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {(cpcContext.settings?.trackCostCategories ||
                activeCategories.length > 1) &&
                activeCategories.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <Label className="text-xs font-medium">
                      Active Cost Categories
                    </Label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activeCategories.map((cat) => (
                        <div key={cat.id} className="flex flex-col gap-1">
                          <Label className="text-xs text-muted-foreground">
                            {cat.name}
                          </Label>
                          <Input
                            size="sm"
                            aria-label={`${cat.name} category value`}
                            placeholder={`Enter ${cat.name.toLowerCase()} tag...`}
                            value={
                              activeDraft.costCategoryValues?.[cat.id] ?? ""
                            }
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setDraftLine((prev) => {
                                if (!prev) return prev;
                                const nextMap = {
                                  ...(prev.costCategoryValues ?? {}),
                                };
                                if (nextVal) {
                                  nextMap[cat.id] = nextVal;
                                } else {
                                  delete nextMap[cat.id];
                                }
                                return {
                                  ...prev,
                                  costCategoryValues:
                                    Object.keys(nextMap).length > 0
                                      ? nextMap
                                      : null,
                                };
                              });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </section>
          )}

          {cpcContext?.enabled && <Separator />}

          {/* 2. Warehouse, Batch, Serial & Expiry */}
          {lineItem?.itemType !== "service" && (
            <section className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Warehouse &amp; Tracking
              </h3>

              {godowns.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs font-medium">
                    Warehouse / Godown
                  </Label>
                  <GodownPicker
                    godowns={godowns}
                    value={activeDraft.godownId ?? selectedGodownId ?? ""}
                    allowClear
                    onValueChange={(nextGodownId) =>
                      setDraftLine((prev) =>
                        prev
                          ? {
                              ...prev,
                              godownId: nextGodownId || null,
                              godownOverridden: Boolean(
                                nextGodownId &&
                                nextGodownId !== selectedGodownId,
                              ),
                            }
                          : prev,
                      )
                    }
                    placeholder="Select warehouse..."
                    size="sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs font-medium">Batch No.</Label>
                  <Input
                    size="sm"
                    placeholder="Optional batch"
                    value={activeDraft.batchName ?? ""}
                    onChange={(e) =>
                      setDraftLine((prev) =>
                        prev
                          ? { ...prev, batchName: e.target.value || null }
                          : prev,
                      )
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-xs font-medium">Serial No.</Label>
                  <Input
                    size="sm"
                    placeholder="Optional serial / IMEI"
                    value={activeDraft.serialNumber ?? ""}
                    onChange={(e) =>
                      setDraftLine((prev) =>
                        prev
                          ? { ...prev, serialNumber: e.target.value || null }
                          : prev,
                      )
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-xs font-medium">Mfg Date</Label>
                  <DateField
                    ariaLabel="Manufacturing date"
                    placeholder="YYYY-MM-DD"
                    value={activeDraft.manufacturingDate ?? ""}
                    onChange={(val) => {
                      const nextMfg = val || null;
                      const suggestedExp =
                        !activeDraft.expiryDate && lineItem?.shelfLifeDays
                          ? suggestExpiryFromMfg(
                              nextMfg,
                              lineItem.shelfLifeDays,
                            )
                          : undefined;
                      setDraftLine((prev) =>
                        prev
                          ? {
                              ...prev,
                              manufacturingDate: nextMfg,
                              ...(suggestedExp !== undefined
                                ? { expiryDate: suggestedExp }
                                : {}),
                            }
                          : prev,
                      );
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-xs font-medium">Expiry Date</Label>
                  <DateField
                    ariaLabel="Expiry date"
                    placeholder="YYYY-MM-DD"
                    value={activeDraft.expiryDate ?? ""}
                    onChange={(val) =>
                      setDraftLine((prev) =>
                        prev ? { ...prev, expiryDate: val || null } : prev,
                      )
                    }
                  />
                </div>
              </div>

              {expiryError && (
                <Alert variant="error">
                  <AlertDescription>
                    Expiry date cannot be earlier than manufacturing date.
                  </AlertDescription>
                </Alert>
              )}
            </section>
          )}

          {lineItem?.itemType !== "service" && <Separator />}

          {/* 3. Accounting Ledger, GST & Statutory */}
          <section className="flex flex-col gap-3">
            <h3 className="text-xs font-semibold text-muted-foreground">
              Accounting &amp; Statutory
            </h3>

            {eligibleLedgers.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs font-medium">Accounting Ledger</Label>
                <Select
                  value={activeDraft.accountId || ""}
                  onValueChange={(nextAccId) => {
                    if (!nextAccId) return;
                    const nextAcc = accountsById.get(nextAccId);
                    const nextNa = isLineCostCentreNotApplicable({
                      flowId,
                      account: nextAcc,
                      stockItem: lineItem,
                    });
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            accountId: nextAccId,
                            ...(nextNa
                              ? { costCentreAllocations: undefined }
                              : {}),
                          }
                        : prev,
                    );
                    if (nextNa) {
                      setSplitMode("single");
                      setSplitRows([
                        {
                          rowKey: `split-${rowSeqRef.current++}`,
                          costCentreId: "",
                          percent: "100",
                          amountRupees: paiseToRupees(lineAmountPaise),
                        },
                      ]);
                    }
                  }}
                >
                  <SelectTrigger size="sm" className="text-xs">
                    <SelectValue placeholder="Select ledger..." />
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleLedgers.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium">HSN / SAC</Label>
                <HsnSacCombobox
                  aria-label="Line HSN or SAC"
                  value={draftHsnSac}
                  placeholder="Enter HSN / SAC"
                  size="sm"
                  contextHint={{
                    title: activeDraft.description,
                    unitHint: meta.unit || lineItem?.baseUnit,
                    supplyTypeHint:
                      lineItem?.itemType === "service" ? "services" : undefined,
                  }}
                  onChange={setDraftHsnSac}
                  onSelectEntry={(entry) => {
                    setDraftHsnSac(entry.code);
                    const matchedTax = taxRates.find((t) =>
                      D(t.rate || "0")
                        .minus(D(entry.gstRate || "0"))
                        .abs()
                        .lt("0.01"),
                    );
                    if (matchedTax) {
                      setDraftLine((prev) =>
                        prev
                          ? {
                              ...prev,
                              taxRateId: matchedTax.id,
                              gstRate: matchedTax.rate,
                            }
                          : prev,
                      );
                    }
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium">GST Rate</Label>
                <Select
                  value={activeDraft.taxRateId ?? ""}
                  onValueChange={(val) => {
                    const matchedTax = taxRates.find((t) => t.id === val);
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            taxRateId: val || null,
                            gstRate: matchedTax?.rate ?? null,
                          }
                        : prev,
                    );
                  }}
                >
                  <SelectTrigger size="sm" className="text-xs">
                    <SelectValue placeholder="Select GST %" />
                  </SelectTrigger>
                  <SelectContent>
                    {taxRates.map((tr) => (
                      <SelectItem key={tr.id} value={tr.id}>
                        {tr.label || `${tr.rate}%`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {showPurchaseStatutory && (
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs font-medium">
                  GST ITC Eligibility
                </Label>
                <Select
                  value={activeDraft.itcEligibility ?? "eligible"}
                  onValueChange={(val) =>
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            itcEligibility: (val as ItcEligibilityKind) || null,
                          }
                        : prev,
                    )
                  }
                >
                  <SelectTrigger size="sm" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ITC_ELIGIBILITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label className="text-xs font-medium">TDS Section</Label>
                <Select
                  value={activeDraft.tdsSection ?? "__none__"}
                  onValueChange={(val) => {
                    if (!val || val === "__none__") {
                      setDraftLine((prev) =>
                        prev
                          ? { ...prev, tdsSection: null, tdsRate: null }
                          : prev,
                      );
                      return;
                    }
                    const rule = tdsRules.find((r) => r.code === val);
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            tdsSection: val,
                            tdsRate: rule?.ratePercent ?? null,
                          }
                        : prev,
                    );
                  }}
                >
                  <SelectTrigger size="sm" className="text-xs">
                    <SelectValue placeholder="No line TDS" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">No line TDS</SelectItem>
                    {tdsRules.map((rule) => (
                      <SelectItem key={rule.code} value={rule.code}>
                        {rule.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium">TDS Rate %</Label>
                <Input
                  size="sm"
                  readOnly
                  aria-label="TDS rate percent"
                  value={activeDraft.tdsRate ?? "0.00"}
                  className="text-right tabular-nums text-muted-foreground"
                />
              </div>
            </div>
          </section>

          <Separator />

          {/* 4. Discount & Line Narration */}
          <section className="flex flex-col gap-3">
            <h3 className="text-xs font-semibold text-muted-foreground">
              Discount &amp; Narration
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium">Discount %</Label>
                <Input
                  size="sm"
                  aria-label="Line discount percentage"
                  value={draftDiscountPct}
                  onChange={(e) => {
                    const nextPct = e.target.value;
                    setDraftDiscountPct(nextPct);
                    setDraftDiscountMode("percent");
                    const res = computeDiscountFromPercent(
                      activeDraft.quantity,
                      activeDraft.rate,
                      nextPct,
                    );
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            discount: res.discount,
                            discountPercent: res.discountPercent,
                          }
                        : prev,
                    );
                  }}
                  placeholder="0"
                  className="text-right tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium">Discount ₹</Label>
                <Input
                  size="sm"
                  aria-label="Line discount amount in rupees"
                  value={activeDraft.discount}
                  onChange={(e) => {
                    const nextAmt = e.target.value;
                    setDraftDiscountMode("amount");
                    const res = computeDiscountPercentFromAmount(
                      activeDraft.quantity,
                      activeDraft.rate,
                      nextAmt,
                    );
                    setDraftDiscountPct(res.discountPercent);
                    setDraftLine((prev) =>
                      prev
                        ? {
                            ...prev,
                            discount: nextAmt,
                            discountPercent: res.discountPercent,
                          }
                        : prev,
                    );
                  }}
                  placeholder="0.00"
                  className="text-right tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-xs font-medium">
                Line Description / Narration
              </Label>
              <Input
                size="sm"
                aria-label="Line description or narration"
                value={activeDraft.description}
                onChange={(e) =>
                  setDraftLine((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev,
                  )
                }
                placeholder="Item description or line narration..."
              />
            </div>
          </section>
        </SheetPanel>

        <SheetFooter className="border-0 bg-transparent px-6 pt-3 pb-6">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-full"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="rounded-full"
            onClick={handleApplyAndClose}
          >
            Apply line details
          </Button>
        </SheetFooter>
      </SheetPopup>
    </Sheet>
  );
}
