"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { D } from "@coridawn/contracts/money";
import { formatNumber } from "@coridawn/i18n";
import type { FlowAccount } from "@coridawn/services/transactions";
import type {
  FlowId,
  FlowLine,
  ItcEligibilityKind,
} from "@coridawn/services/transactions/flows";
import { TDS_TCS_RULES, resolveStatutoryRegimeForDate } from "@coridawn/tax";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { useOptionalShell } from "@/components/shell/shell-context";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  CheckIcon,
  ColumnsIcon,
  CopyIcon,
  FileTextIcon,
  PackageIcon,
  PlusIcon,
  SlidersIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  DocumentDashedAddButton,
  InlineCombobox,
  InlineCurrencyInput,
  InlineNumberInput,
  InlineSelect,
  InlineTextField,
  type InlineSelectOption,
} from "@/components/voucher/inline-fields";
import { formatInr } from "../../../indian-states";
import type { TaxRateOption } from "../../../types";
import type { LineExtraMeta } from "../../../sections/items-section";
import {
  isThermalTemplate,
  normalizeTemplateId,
} from "../../templates/registry";
import { suggestHsnMatches, type HsnDirectoryEntry } from "@coridawn/contracts";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import {
  AllocationEditorPopover,
  EMPTY_COST_ALLOCATIONS,
  type CpcEntryContext,
} from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import {
  getTablePreferenceAction,
  saveTablePreferenceAction,
} from "@/lib/table-preference-actions";
import {
  formatMultiUnitStock,
  resolveItemUnitHierarchy,
  resolveUnitRate,
} from "@coridawn/services/inventory/unit-conversion";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import {
  getStockItemOptionState,
  getStockItemSelection,
} from "./stock-item-options";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { getMessages, isLocale } from "@coridawn/i18n";
import {
  isExpiryBeforeMfg,
  suggestExpiryFromMfg,
} from "@coridawn/services/stock/batch-utils";
import {
  GodownPicker,
  type GodownOption,
} from "@/components/patterns/godown-picker";
import { FefoBatchPicker } from "./FefoBatchPicker";
import {
  LineAccountingDrawer,
  type InternalOrderOption,
} from "./LineAccountingDrawer";
import {
  ITC_ELIGIBILITY_OPTIONS,
  buildCentrePickerSuggestions,
  buildInlineBundleSummary,
  computeDiscountFromPercent,
  decimalToPaise,
  formatAllocationBreakdownLines,
  formatLineDimensionPill,
  isLineCostCentreNotApplicable,
  paiseToRupees,
  type ExtendedSmartLineBundleResult,
} from "./line-dimensions";

export type OptionalLineColumnId =
  | "profitCentre"
  | "costCentre"
  | "godown"
  | "ledger"
  | "itcEligibility"
  | "tds"
  | "discountPct";

const OPTIONAL_LINE_COLUMNS: ReadonlyArray<{
  id: OptionalLineColumnId;
  label: string;
}> = [
  { id: "profitCentre", label: "Profit Centre" },
  { id: "costCentre", label: "Cost Centre" },
  { id: "godown", label: "Warehouse" },
  { id: "ledger", label: "Account / Ledger" },
  { id: "itcEligibility", label: "ITC Eligibility" },
  { id: "tds", label: "TDS" },
  { id: "discountPct", label: "Discount %" },
];

const LINE_COLS_STORAGE_KEY = "coridawn:entry-line-table:cols:v1";
const LINE_COLS_PREF_KEY = "entry_line_items";

export interface LineTableProps {
  lines: FlowLine[];
  allLines?: FlowLine[];
  pageStartIndex?: number;
  onLinesChange: (lines: FlowLine[]) => void;
  lineMeta: Record<string, LineExtraMeta>;
  onLineMetaChange: (meta: Record<string, LineExtraMeta>) => void;
  stockItems: StockItemOption[];
  accounts?: FlowAccount[];
  flowId: FlowId;
  postingDate?: string;
  taxRates: TaxRateOption[];
  defaultLedgerId: string;
  defaultTaxRateId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultCostCentreId?: string | null;
  onOpenCreateItem?: (initialName?: string, lineIndex?: number) => void;
  fieldErrors?: Record<string, string>;
  stockItemsError?: string;
  onRetryStockItems?: () => void;
  templateId?: string;
  aiFilledLines?: boolean;
  cpcContext?: CpcEntryContext | null;
  cpcTier?: "essentials" | "controller" | "enterprise";
  statisticalTrackingEnabled?: boolean;
  internalOrders?: InternalOrderOption[];
  splitByLine?: boolean;
  godowns?: GodownOption[];
  selectedGodownId?: string | null;
  multiGodownEnabled?: boolean;
  onCopyDimensionsToAll?: (sourceLine: FlowLine) => void;
  smartLineBundlesByKey?: Record<string, ExtendedSmartLineBundleResult>;
  dismissedLineSuggestionKeys?: Record<string, boolean>;
  onSmartFillUnassigned?: () => void;
  smartFillLoading?: boolean;
  onAcceptLineSuggestion?: (
    lineKey: string,
    bundle: ExtendedSmartLineBundleResult,
  ) => void;
  onAcceptAndRememberLineRule?: (
    lineKey: string,
    bundle: ExtendedSmartLineBundleResult,
  ) => void;
  onDismissLineSuggestion?: (lineKey: string) => void;
  /** Optional extra controls rendered in the Line items header bar (e.g. Defaults popover). */
  headerActions?: React.ReactNode;
  /** Whether line item rates are tax-inclusive (shown as quiet helper caption). */
  taxInclusive?: boolean;
  className?: string;
}

function shortWarehouseName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 22) return trimmed;
  const withoutParen = trimmed.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return withoutParen || trimmed;
}

interface HsnAiSuggestion {
  hsnSac: string;
  gstPercent: number;
  category: string;
}

function suggestHsnAndGstForDescription(
  desc: string,
  unitHint?: string | null,
): HsnAiSuggestion | null {
  const trimmed = desc.trim();
  if (!trimmed || trimmed.length < 3) return null;
  const top = suggestHsnMatches({
    title: trimmed,
    unitHint: unitHint ?? undefined,
    limit: 1,
  })[0];
  if (!top || top.confidence < 0.55) return null;
  return {
    hsnSac: top.code,
    gstPercent: Number(top.gstRate) || 18,
    category: top.category,
  };
}

function computeLineAmount(qty: string, rate: string, disc: string): string {
  try {
    const q = new Decimal(qty || "0");
    const r = new Decimal(rate || "0");
    const d = new Decimal(disc || "0");
    const net = q.times(r).minus(d);
    return (net.lt(0) ? new Decimal(0) : net).toFixed(2);
  } catch {
    return "0.00";
  }
}

export function LineTable({
  lines,
  allLines,
  pageStartIndex = 0,
  onLinesChange,
  lineMeta,
  onLineMetaChange,
  stockItems,
  accounts = [],
  flowId,
  postingDate,
  taxRates,
  defaultLedgerId,
  defaultTaxRateId,
  defaultProfitCentreId = null,
  defaultCostCentreId = null,
  onOpenCreateItem,
  fieldErrors = {},
  stockItemsError,
  onRetryStockItems,
  templateId = "modern-gst-a4",
  aiFilledLines = false,
  cpcContext,
  cpcTier = "essentials",
  statisticalTrackingEnabled = false,
  internalOrders = [],
  splitByLine: _splitByLine = true,
  godowns = [],
  selectedGodownId = null,
  multiGodownEnabled = false,
  onCopyDimensionsToAll,
  smartLineBundlesByKey = {},
  dismissedLineSuggestionKeys = {},
  onSmartFillUnassigned,
  smartFillLoading = false,
  onAcceptLineSuggestion,
  onAcceptAndRememberLineRule,
  onDismissLineSuggestion,
  headerActions,
  taxInclusive = false,
  className,
}: LineTableProps) {
  const [drawerLineIndex, setDrawerLineIndex] = React.useState<number | null>(
    null,
  );
  const [ccNaOverriddenKeys, setCcNaOverriddenKeys] = React.useState<
    Record<string, boolean>
  >({});
  const [visibleOptionalCols, setVisibleOptionalCols] = React.useState<
    OptionalLineColumnId[]
  >(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(LINE_COLS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((c): c is OptionalLineColumnId =>
            OPTIONAL_LINE_COLUMNS.some((oc) => oc.id === c),
          )
        : [];
    } catch {
      return [];
    }
  });

  React.useEffect(() => {
    let active = true;
    void getTablePreferenceAction(LINE_COLS_PREF_KEY).then((res) => {
      if (!active || !res.ok || !res.data?.visibleColumns) return;
      const valid = res.data.visibleColumns.filter(
        (c): c is OptionalLineColumnId =>
          OPTIONAL_LINE_COLUMNS.some((oc) => oc.id === c),
      );
      setVisibleOptionalCols(valid);
      try {
        window.localStorage.setItem(
          LINE_COLS_STORAGE_KEY,
          JSON.stringify(valid),
        );
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleOptionalColumn = (colId: OptionalLineColumnId) => {
    const next = visibleOptionalCols.includes(colId)
      ? visibleOptionalCols.filter((c) => c !== colId)
      : [...visibleOptionalCols, colId];
    setVisibleOptionalCols(next);
    try {
      window.localStorage.setItem(LINE_COLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    void saveTablePreferenceAction({
      tableKey: LINE_COLS_PREF_KEY,
      config: {
        visibleColumns: next,
        columnOrder: OPTIONAL_LINE_COLUMNS.map((c) => c.id),
        columnWidths: {},
        pinFirstColumn: false,
      },
    });
  };

  const accountsById = React.useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const stockItemsById = React.useMemo(
    () => new Map(stockItems.map((s) => [s.id, s])),
    [stockItems],
  );
  const profitCentresById = React.useMemo(
    () => new Map((cpcContext?.profitCentres ?? []).map((p) => [p.id, p])),
    [cpcContext?.profitCentres],
  );
  const costCentresById = React.useMemo(
    () => new Map((cpcContext?.costCentres ?? []).map((c) => [c.id, c])),
    [cpcContext?.costCentres],
  );
  const godownsById = React.useMemo(
    () => new Map(godowns.map((g) => [g.id, g])),
    [godowns],
  );
  const eligibleLedgers = React.useMemo(
    () =>
      accounts.filter(
        (a) =>
          !a.isParty &&
          a.reservedKey !== "duties_taxes" &&
          a.reservedKey !== "duties_and_taxes",
      ),
    [accounts],
  );
  const tdsRules = React.useMemo(() => {
    const regime = resolveStatutoryRegimeForDate(postingDate);
    return TDS_TCS_RULES.filter(
      (r) => r.kind === "tds" && !r.isRepealed && r.regime === regime,
    );
  }, [postingDate]);

  const showColPc =
    Boolean(cpcContext?.enabled) &&
    visibleOptionalCols.includes("profitCentre");
  const showColCc =
    Boolean(cpcContext?.enabled) && visibleOptionalCols.includes("costCentre");
  const showColGodown =
    godowns.length > 0 && visibleOptionalCols.includes("godown");
  const showColLedger =
    eligibleLedgers.length > 0 && visibleOptionalCols.includes("ledger");
  const showColItc = visibleOptionalCols.includes("itcEligibility");
  const showColTds = visibleOptionalCols.includes("tds");
  const showColDiscountPct = visibleOptionalCols.includes("discountPct");
  const trackProfitCentres = cpcContext?.settings?.trackProfitCentres !== false;
  const trackCostCentres = cpcContext?.settings?.trackCostCentres !== false;
  const allowMultiSplits =
    cpcContext?.settings?.allowMultiCentreSplits !== false;
  const showCpcColumn = false;
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubBatchGodown;
  const [trackingExpandedKeys, setTrackingExpandedKeys] = React.useState<
    Record<string, boolean>
  >({});
  const isOutboundFlow = flowId === "sale" || flowId === "purchase-return";
  const showLineGodown =
    (multiGodownEnabled || godowns.length > 1) && godowns.length > 0;
  const shell = useOptionalShell();
  const isFounderSimple = shell ? shell.workspaceMode === "founder" : false;
  const showAdvancedLineControls =
    !isFounderSimple || Boolean(cpcContext?.enabled);
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = isThermalTemplate(canonicalTemplate);
  const isClassic = canonicalTemplate === "classic-tally-gst";
  const isMinimal = canonicalTemplate === "minimal-service-proforma";

  const taxOptions: InlineSelectOption[] = React.useMemo(
    () =>
      taxRates.map((tr) => {
        const cleanRate = D(tr.rate || "0").toString();
        return {
          value: tr.id,
          label: tr.label || `${cleanRate}%`,
          displayLabel: `${cleanRate}%`,
          hint: Number(tr.rate) === 0 ? "Exempt / Nil" : `GST ${cleanRate}%`,
        };
      }),
    [taxRates],
  );
  const itemOptions: InlineSelectOption[] = React.useMemo(
    () =>
      stockItems.map((item) => {
        const txKind =
          flowId === "sale" || flowId === "sale-return" ? "sale" : "purchase";
        const hierarchy = resolveItemUnitHierarchy({
          unitId: item.unitId,
          baseUnit: item.baseUnit,
          defaultPurchaseUnitId: item.defaultPurchaseUnitId,
          defaultSalesUnitId: item.defaultSalesUnitId,
          buyingPrice: item.standardCost,
          sellingPrice: item.standardSellingPrice,
          unitConversions: item.unitConversions,
        });
        const prefUnitId =
          txKind === "sale"
            ? hierarchy.defaultSalesUnitId
            : hierarchy.defaultPurchaseUnitId;
        const rateInfo = resolveUnitRate({
          targetUnitId: prefUnitId,
          targetUnitSymbol:
            txKind === "sale"
              ? item.defaultSalesUnit
              : item.defaultPurchaseUnit,
          transactionKind: txKind,
          item: {
            unitId: item.unitId,
            baseUnit: item.baseUnit,
            buyingPrice: item.standardCost,
            sellingPrice: item.standardSellingPrice,
            unitConversions: item.unitConversions,
          },
        });
        const stockHint =
          item.itemType === "stock"
            ? (() => {
                const f = formatMultiUnitStock({
                  baseQty: item.currentStock,
                  baseUnitSymbol: hierarchy.baseUnitSymbol,
                  conversions: item.unitConversions,
                });
                return f.compoundDisplay !== f.baseDisplay
                  ? `${f.compoundDisplay} (${f.baseDisplay}) in stock`
                  : `${f.baseDisplay} in stock`;
              })()
            : null;
        const rateHint =
          rateInfo.ratePerEnteredUnit && rateInfo.ratePerEnteredUnit !== "0.00"
            ? `₹${rateInfo.ratePerEnteredUnit} / ${rateInfo.unitSymbol}`
            : null;
        return {
          ...getStockItemOptionState(item, flowId),
          value: item.id,
          label: item.name,
          description:
            item.itemType === "stock" ? "Stock item" : "Service item",
          hint: [
            stockHint,
            rateHint,
            item.hsnSac ? `HSN ${item.hsnSac}` : "",
            item.gstRate ? `GST ${item.gstRate}%` : "",
          ]
            .filter(Boolean)
            .join(" · "),
          keywords: `${item.itemType} ${item.hsnSac ?? ""} ${item.gstRate ?? ""} ${rateInfo.unitSymbol}`,
        };
      }),
    [flowId, stockItems],
  );

  const handleUpdateLine = (index: number, patch: Partial<FlowLine>) => {
    const updated = lines.map((l, i) => (i === index ? { ...l, ...patch } : l));
    onLinesChange(updated);
  };

  const handleUpdateMeta = (key: string, patch: Partial<LineExtraMeta>) => {
    const existing: LineExtraMeta = lineMeta[key] ?? {
      hsnSac: "",
      unit: "Nos",
      discountMode: "amount",
      discountPercent: "0",
    };
    onLineMetaChange({
      ...lineMeta,
      [key]: {
        ...existing,
        ...patch,
      },
    });
  };

  const handleAddLine = () => {
    const newKey = `line-${crypto.randomUUID()}`;
    const defaultAcct = accountsById.get(defaultLedgerId);
    const defaultCcBlocked = isLineCostCentreNotApplicable({
      flowId,
      account: defaultAcct,
      stockItem: null,
    });
    const newLine: FlowLine = {
      key: newKey,
      accountId: defaultLedgerId,
      description: "",
      quantity: "1",
      rate: "0.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: defaultTaxRateId ?? taxRates[0]?.id ?? null,
      godownId: selectedGodownId || null,
      profitCentreId: defaultProfitCentreId ?? null,
      profitCentreSource: defaultProfitCentreId ? "default" : null,
      costCentreAllocations:
        defaultCostCentreId && !defaultCcBlocked
          ? [
              {
                costCentreId: defaultCostCentreId,
                shareBasis: "derived",
                source: "default",
              },
            ]
          : undefined,
    };
    onLinesChange([...lines, newLine]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) {
      onLinesChange([
        {
          key: `line-${crypto.randomUUID()}`,
          accountId: defaultLedgerId,
          description: "",
          quantity: "1",
          rate: "0.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: defaultTaxRateId ?? taxRates[0]?.id ?? null,
        },
      ]);
      return;
    }
    onLinesChange(lines.filter((_, i) => i !== index));
  };

  const handleDuplicateLine = (index: number) => {
    const target = lines[index];
    if (!target) return;
    const newKey = `line-${crypto.randomUUID()}`;
    const updated = [...lines];
    updated.splice(index + 1, 0, { ...target, key: newKey });
    onLinesChange(updated);

    if (lineMeta[target.key]) {
      onLineMetaChange({
        ...lineMeta,
        [newKey]: { ...lineMeta[target.key]! },
      });
    }
  };

  const handleSelectStockItem = (index: number, item: StockItemOption) => {
    const targetLine = lines[index];
    if (!targetLine) return;

    const selection = getStockItemSelection(
      item,
      flowId,
      targetLine,
      defaultLedgerId,
      taxRates,
    );
    handleUpdateLine(index, selection.line);
    handleUpdateMeta(targetLine.key, selection.meta);
  };

  const handleClearStockItem = (index: number) => {
    const targetLine = lines[index];
    if (!targetLine) return;
    handleUpdateLine(index, {
      stockItemId: null,
      description: "",
      rate: "0.00",
    });
    handleUpdateMeta(targetLine.key, {
      hsnSac: "",
      unit: "Nos",
    });
  };

  const handleApplyAiHsnSuggestion = (
    index: number,
    line: FlowLine,
    suggestion: HsnAiSuggestion,
  ) => {
    handleUpdateMeta(line.key, { hsnSac: suggestion.hsnSac });
    const matchedTax = taxRates.find(
      (t) => Math.abs(Number(t.rate) - suggestion.gstPercent) < 0.01,
    );
    if (matchedTax) {
      handleUpdateLine(index, { taxRateId: matchedTax.id });
    }
  };

  const handleSelectHsnEntry = (
    index: number,
    line: FlowLine,
    entry: HsnDirectoryEntry,
  ) => {
    handleUpdateMeta(line.key, { hsnSac: entry.code });
    const entryRate = Number(entry.gstRate);
    const matchedTax = taxRates.find(
      (t) => Math.abs(Number(t.rate) - entryRate) < 0.01,
    );
    if (matchedTax) {
      handleUpdateLine(index, { taxRateId: matchedTax.id });
    }
  };

  const totalQty = lines.reduce(
    (acc, line) => acc.plus(new Decimal(line.quantity || "0")),
    new Decimal(0),
  );

  // 1. 80mm Thermal POS Condensed 2-Line Rows
  if (isThermal) {
    return (
      <section
        data-testid="line-items-table"
        data-template-lines="thermal-pos-80mm"
        className={cn(
          "flex flex-col gap-2 tabular-nums text-caption",
          className,
        )}
      >
        <div className="flex items-center justify-between border-b border-solid border-paper-border pb-1 text-caption font-semibold text-paper-muted">
          <span>Item (Qty × Rate)</span>
          <span>Amt</span>
        </div>

        <div className="divide-y divide-dashed divide-paper-border">
          {lines.map((line, idx) => {
            const meta = lineMeta[line.key] ?? { hsnSac: "", unit: "Nos" };
            const selectedTax = taxRates.find((t) => t.id === line.taxRateId);
            const lineTotal = computeLineAmount(
              line.quantity,
              line.rate,
              line.discount,
            );

            return (
              <div
                key={line.key}
                data-testid="line-row"
                className="group py-2 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <InlineTextField
                    id={`line-${idx}-desc`}
                    ariaLabel={`Line ${idx + 1} item description`}
                    value={line.description}
                    placeholder="Item name..."
                    onChange={(val) =>
                      handleUpdateLine(idx, { description: val })
                    }
                    valueClassName="font-semibold text-paper-foreground"
                  />
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    onClick={() => handleRemoveLine(idx)}
                    aria-label="Remove line"
                    className="opacity-0 group-hover:opacity-100 text-paper-muted hover:text-destructive voucher-no-print"
                  >
                    <TrashIcon className="size-3" />
                  </Button>
                </div>

                <div className="flex flex-col gap-1 tabular-nums text-paper-muted">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                      <InlineNumberInput
                        ariaLabel={`Line ${idx + 1} quantity`}
                        value={line.quantity}
                        onChange={(val) =>
                          handleUpdateLine(idx, { quantity: val })
                        }
                        align="left"
                        valueClassName="tabular-nums text-caption"
                      />
                      <ItemUnitSelect
                        item={
                          line.stockItemId
                            ? stockItems.find((s) => s.id === line.stockItemId)
                            : null
                        }
                        transactionKind={
                          flowId === "sale" || flowId === "sale-return"
                            ? "sale"
                            : "purchase"
                        }
                        valueUnitId={
                          line.uomId ??
                          ("unitId" in meta ? meta.unitId : undefined)
                        }
                        valueUnitSymbol={line.unitSymbol ?? meta.unit}
                        onUnitChange={(uSel) => {
                          handleUpdateLine(idx, {
                            uomId: uSel.unitId,
                            unitSymbol: uSel.unitSymbol,
                            conversionFactor: uSel.conversionFactorToBase,
                            rate: uSel.resolvedRate,
                          });
                          handleUpdateMeta(line.key, {
                            unit: uSel.unitSymbol,
                            unitId: uSel.unitId,
                            conversionFactor: uSel.conversionFactorToBase,
                          });
                        }}
                      />
                      <span className="text-caption text-paper-muted">×</span>
                      <InlineCurrencyInput
                        ariaLabel={`Line ${idx + 1} rate`}
                        value={line.rate}
                        onChange={(val) => handleUpdateLine(idx, { rate: val })}
                        align="left"
                        valueClassName="tabular-nums text-caption"
                      />
                    </div>
                    <span className="shrink-0 whitespace-nowrap font-bold text-paper-foreground">
                      {formatInr(lineTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-caption text-paper-muted">
                    <span>
                      GST{" "}
                      {selectedTax
                        ? `${Number(selectedTax.rate).toString()}%`
                        : "0%"}
                    </span>
                    {cpcContext?.enabled && (
                      <AllocationEditorPopover
                        lineAmountPaise={decimalToPaise(lineTotal)}
                        postingDate={cpcContext.postingDate}
                        costCategories={cpcContext.costCategories}
                        costCentres={cpcContext.costCentres}
                        profitCentres={cpcContext.profitCentres}
                        allowMultiCentreSplits={
                          cpcContext.settings?.allowMultiCentreSplits ?? true
                        }
                        trackCostCentres={
                          cpcContext.settings?.trackCostCentres ?? true
                        }
                        trackProfitCentres={
                          cpcContext.settings?.trackProfitCentres ?? true
                        }
                        profitCentreId={line.profitCentreId ?? null}
                        allocations={line.costCentreAllocations ?? []}
                        suggestedCostCentreId={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedCostCentreId
                        }
                        suggestedCostCentreName={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedCostCentreName
                        }
                        suggestedProfitCentreId={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedProfitCentreId
                        }
                        suggestedProfitCentreName={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedProfitCentreName
                        }
                        suggestionLabel={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestionLabel
                        }
                        onApply={({ profitCentreId, allocations }) =>
                          handleUpdateLine(idx, {
                            profitCentreId,
                            costCentreAllocations: allocations,
                          })
                        }
                        onCreateCostCentre={cpcContext.onCreateCostCentre}
                        onCreateProfitCentre={cpcContext.onCreateProfitCentre}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <DocumentDashedAddButton
          label="Add Line"
          onClick={handleAddLine}
          className="h-9 text-caption"
        />
      </section>
    );
  }

  // 2. Modern FreshBooks A4 / Classic Statutory GST / Minimal Service Proforma
  const drawerTargetLines = allLines ?? lines;
  const drawerGlobalIndex =
    drawerLineIndex !== null ? pageStartIndex + drawerLineIndex : 0;

  return (
    <section
      data-testid="line-items-table"
      data-template-lines={canonicalTemplate}
      className={cn("flex flex-col gap-3 w-full", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 voucher-no-print">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">Line items</h2>
          <Badge variant="secondary" className="tabular-nums">
            {lines.length}
          </Badge>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {taxInclusive
              ? "Rates are tax-inclusive"
              : "Rates are tax-exclusive"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {headerActions}
          {cpcContext?.enabled && onSmartFillUnassigned && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    shape="control"
                    loading={smartFillLoading}
                    disabled={smartFillLoading}
                    onClick={onSmartFillUnassigned}
                    data-testid="smart-fill-unassigned-btn"
                  >
                    <SparklesIcon className="size-3.5" aria-hidden="true" />
                    <span>{smartFillLoading ? "Filling…" : "Auto-fill"}</span>
                  </Button>
                }
              />
              <TooltipPopup>
                Auto-assign unassigned batches, godowns, and cost centres
              </TooltipPopup>
            </Tooltip>
          )}
          {showAdvancedLineControls && (
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    shape="control"
                    aria-label="Customize line columns"
                  >
                    <ColumnsIcon className="size-3.5" aria-hidden="true" />
                    <span>Columns</span>
                    {visibleOptionalCols.length > 0 && (
                      <Badge variant="secondary" className="tabular-nums">
                        {visibleOptionalCols.length}
                      </Badge>
                    )}
                  </Button>
                }
              />
              <PopoverPopup align="end" className="w-60 p-3">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Optional Line Columns
                    </span>
                    {visibleOptionalCols.length > 0 && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        onClick={() => {
                          setVisibleOptionalCols([]);
                          try {
                            window.localStorage.removeItem(
                              LINE_COLS_STORAGE_KEY,
                            );
                          } catch {
                            // ignore storage errors
                          }
                          void saveTablePreferenceAction({
                            tableKey: LINE_COLS_PREF_KEY,
                            config: {
                              visibleColumns: [],
                              columnOrder: OPTIONAL_LINE_COLUMNS.map(
                                (c) => c.id,
                              ),
                              columnWidths: {},
                              pinFirstColumn: false,
                            },
                          });
                        }}
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {OPTIONAL_LINE_COLUMNS.map((col) => {
                      const checked = visibleOptionalCols.includes(col.id);
                      return (
                        <label
                          key={col.id}
                          className="flex items-center gap-2 text-xs text-foreground cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleOptionalColumn(col.id)}
                          />
                          <span>{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </PopoverPopup>
            </Popover>
          )}
        </div>
      </div>

      <div
        className={cn(
          "overflow-x-auto",
          isClassic
            ? "border border-paper-foreground"
            : "border-t border-border/80",
        )}
      >
        <Table
          borderless
          fixedLayout
          data-testid="line-items-table-element"
          data-print-table="lines"
          className="w-full min-w-4xl border-collapse"
        >
          <colgroup>
            <col className="w-9" />
            <col className="min-w-60" />
            {!isMinimal && <col className="w-28" />}
            <col className="w-32" />
            <col className="w-36" />
            {showColDiscountPct && <col className="w-20 voucher-no-print" />}
            <col className="w-24 print:w-20" />
            <col className="w-32" />
            {showColLedger && <col className="min-w-44 voucher-no-print" />}
            {showColGodown && <col className="min-w-40 voucher-no-print" />}
            {showColPc && <col className="min-w-40 voucher-no-print" />}
            {showColCc && <col className="min-w-40 voucher-no-print" />}
            {showColItc && <col className="min-w-36 voucher-no-print" />}
            {showColTds && <col className="min-w-36 voucher-no-print" />}
            {showCpcColumn && <col className="min-w-36 voucher-no-print" />}
            <col className="w-20 voucher-no-print" />
          </colgroup>
          <TableHeader>
            <TableRow
              className={cn(
                "hover:bg-transparent",
                isClassic
                  ? "border-b border-paper-foreground bg-paper-accent/70 divide-x divide-paper-foreground"
                  : "border-b border-border/80 bg-surface-subdued/60",
              )}
            >
              <TableHead className="w-9 whitespace-nowrap px-2 text-left text-th text-paper-label">
                #
              </TableHead>
              <TableHead className="min-w-60 whitespace-nowrap px-2 text-left text-th text-paper-label">
                {isMinimal ? "Deliverable & Scope" : "Item & Description"}
              </TableHead>
              {!isMinimal && (
                <TableHead className="w-28 whitespace-nowrap px-2 text-left text-th text-paper-label">
                  HSN / SAC
                </TableHead>
              )}
              <TableHead className="w-32 whitespace-nowrap px-2 text-right text-th text-paper-label">
                {isMinimal ? "Qty / Hrs" : "Qty"}
              </TableHead>
              <TableHead className="w-36 whitespace-nowrap px-2 text-right text-th text-paper-label">
                Rate
              </TableHead>
              {showColDiscountPct && (
                <TableHead className="w-20 whitespace-nowrap px-2 text-right text-th text-paper-label voucher-no-print">
                  Disc %
                </TableHead>
              )}
              <TableHead className="w-24 whitespace-nowrap px-2 text-right text-th text-paper-label">
                GST %
              </TableHead>
              <TableHead className="w-32 whitespace-nowrap px-2 text-right text-th text-paper-label">
                Amount
              </TableHead>
              {showColLedger && (
                <TableHead className="min-w-44 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  Ledger
                </TableHead>
              )}
              {showColGodown && (
                <TableHead className="min-w-40 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  Warehouse
                </TableHead>
              )}
              {showColPc && (
                <TableHead className="min-w-40 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  Profit Centre
                </TableHead>
              )}
              {showColCc && (
                <TableHead className="min-w-40 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  Cost Centre
                </TableHead>
              )}
              {showColItc && (
                <TableHead className="min-w-36 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  ITC
                </TableHead>
              )}
              {showColTds && (
                <TableHead className="min-w-36 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  TDS
                </TableHead>
              )}
              {showCpcColumn && (
                <TableHead className="min-w-36 whitespace-nowrap text-left text-th text-paper-label voucher-no-print">
                  Cost / Profit
                </TableHead>
              )}
              <TableHead className="w-10 whitespace-nowrap text-right text-th text-paper-label voucher-no-print" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {lines.map((line, idx) => {
              const meta: LineExtraMeta = lineMeta[line.key] ?? {
                hsnSac: "",
                unit: isMinimal ? "Hrs" : "Nos",
                discountMode: "amount",
                discountPercent: "0",
              };

              const selectedItem = stockItems.find(
                (s) => s.id === line.stockItemId,
              );
              const lineTotal = computeLineAmount(
                line.quantity,
                line.rate,
                line.discount,
              );

              const hasRowError = Boolean(
                fieldErrors[`lines.${idx}.stockItemId`] ||
                fieldErrors[`lines.${idx}.accountId`] ||
                fieldErrors[`lines.${idx}.description`],
              );

              const hsnSuggestion =
                !meta.hsnSac && line.description
                  ? suggestHsnAndGstForDescription(
                      line.description,
                      meta.unit || selectedItem?.baseUnit,
                    )
                  : null;

              const lineBundle = smartLineBundlesByKey[line.key];
              const isResaleNa = isLineCostCentreNotApplicable({
                flowId,
                account: accountsById.get(line.accountId),
                stockItem: selectedItem,
              });
              const lineAllocs =
                line.costCentreAllocations ?? EMPTY_COST_ALLOCATIONS;
              const effectiveCcNa =
                (isResaleNa || Boolean(lineBundle?.recommendedCostCentreNa)) &&
                !ccNaOverriddenKeys[line.key] &&
                lineAllocs.length === 0;
              const isMultiSplit = lineAllocs.length > 1 && !effectiveCcNa;

              const pcSuggestions = buildCentrePickerSuggestions(
                lineBundle,
                "profit_centre",
                {
                  id: cpcContext?.lineSuggestions?.[line.key]
                    ?.suggestedProfitCentreId,
                  reason:
                    cpcContext?.lineSuggestions?.[line.key]?.suggestionLabel,
                },
              );
              const ccSuggestions = buildCentrePickerSuggestions(
                lineBundle,
                "cost_centre",
                {
                  id: cpcContext?.lineSuggestions?.[line.key]
                    ?.suggestedCostCentreId,
                  reason:
                    cpcContext?.lineSuggestions?.[line.key]?.suggestionLabel,
                },
              );
              const defaultPcLabel = defaultProfitCentreId
                ? (profitCentresById.get(defaultProfitCentreId)?.name ?? null)
                : null;
              const defaultCcLabel = defaultCostCentreId
                ? (costCentresById.get(defaultCostCentreId)?.name ?? null)
                : null;

              const ccNaState = effectiveCcNa
                ? {
                    isNa: true,
                    label: "N/A (Resale Stock)",
                    reason:
                      lineBundle?.naReason ??
                      "Resale inventory posts to Balance Sheet stock; Cost Centres apply to P&L lines.",
                    onAllowOverride: () =>
                      setCcNaOverriddenKeys((prev) => ({
                        ...prev,
                        [line.key]: true,
                      })),
                  }
                : null;

              const inlinePcControl =
                cpcContext?.enabled && trackProfitCentres ? (
                  <ProfitCentrePicker
                    size="xs"
                    profitCentres={cpcContext.profitCentres}
                    value={line.profitCentreId ?? null}
                    suggestions={pcSuggestions}
                    suggested={pcSuggestions[0] ?? null}
                    aiSuggested={line.profitCentreSource === "suggestion"}
                    onChange={(pcId) =>
                      handleUpdateLine(idx, {
                        profitCentreId: pcId,
                        profitCentreSource: pcId ? "user" : null,
                      })
                    }
                    postingDate={cpcContext.postingDate}
                    allowClear
                    ariaLabel={`Line ${idx + 1} profit centre`}
                    placeholder={
                      defaultPcLabel
                        ? `PC: ${defaultPcLabel}`
                        : "Profit centre…"
                    }
                    onCreated={cpcContext.onCreateProfitCentre}
                  />
                ) : null;

              const splitBreakdownLines = isMultiSplit
                ? formatAllocationBreakdownLines(lineAllocs, costCentresById)
                : [];

              const inlineCcControl =
                cpcContext?.enabled && trackCostCentres ? (
                  isMultiSplit ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setDrawerLineIndex(idx)}
                            data-testid={`line-${idx}-cc-split-pill`}
                            aria-label={`Edit ${lineAllocs.length} cost centre splits for line ${idx + 1}`}
                            className="rounded-full"
                          >
                            <SlidersIcon
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">
                              Split ({lineAllocs.length} CCs)
                            </span>
                          </Button>
                        }
                      />
                      <TooltipPopup>
                        <div className="flex flex-col gap-0.5">
                          {splitBreakdownLines.map((tip, sIdx) => (
                            <span key={sIdx}>{tip}</span>
                          ))}
                        </div>
                      </TooltipPopup>
                    </Tooltip>
                  ) : (
                    <div className="flex min-w-0 items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <CostCentrePicker
                          size="xs"
                          costCentres={cpcContext.costCentres}
                          value={
                            effectiveCcNa
                              ? null
                              : (lineAllocs[0]?.costCentreId ?? null)
                          }
                          suggestions={ccSuggestions}
                          suggested={ccSuggestions[0] ?? null}
                          naState={ccNaState}
                          aiSuggested={Boolean(
                            lineAllocs.length === 1 &&
                            lineAllocs[0]?.shareBasis === "derived" &&
                            lineBundle?.costCentreCandidates?.some(
                              (c) =>
                                c.id === lineAllocs[0]?.costCentreId &&
                                c.tier >= 1,
                            ),
                          )}
                          onChange={(ccId, picked) => {
                            if (ccId) {
                              setCcNaOverriddenKeys((prev) => ({
                                ...prev,
                                [line.key]: true,
                              }));
                            }
                            const linePaise = decimalToPaise(lineTotal);
                            handleUpdateLine(idx, {
                              costCentreAllocations: ccId
                                ? [
                                    {
                                      costCentreId: ccId,
                                      costCentreName: picked?.name ?? null,
                                      amountPaise: linePaise,
                                      amount: paiseToRupees(linePaise),
                                      percent: "100.00",
                                      shareBasis: "derived",
                                      source: "user",
                                    },
                                  ]
                                : undefined,
                            });
                          }}
                          postingDate={cpcContext.postingDate}
                          allowClear
                          ariaLabel={`Line ${idx + 1} cost centre`}
                          placeholder={
                            defaultCcLabel
                              ? `CC: ${defaultCcLabel}`
                              : "Cost centre…"
                          }
                          onCreated={cpcContext.onCreateCostCentre}
                        />
                      </div>
                      {!effectiveCcNa && allowMultiSplits && (
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() => setDrawerLineIndex(idx)}
                          aria-label={`Split cost centre for line ${idx + 1}`}
                          data-testid={`line-${idx}-split-btn`}
                        >
                          Split
                        </Button>
                      )}
                    </div>
                  )
                ) : null;

              const showSubStrip =
                Boolean(cpcContext?.enabled) &&
                ((!showColPc && trackProfitCentres) ||
                  (!showColCc && trackCostCentres));

              const isDismissedSuggestion = Boolean(
                dismissedLineSuggestionKeys[line.key],
              );
              const needsPc = trackProfitCentres && !line.profitCentreId;
              const needsCc =
                trackCostCentres && !effectiveCcNa && lineAllocs.length === 0;
              const needsLedger =
                !line.accountId || line.accountId === defaultLedgerId;
              const needsGodown =
                showLineGodown &&
                selectedItem?.itemType !== "service" &&
                !line.godownId;
              const inlineSummary =
                lineBundle && !isDismissedSuggestion
                  ? buildInlineBundleSummary({
                      bundle: lineBundle,
                      needsPc,
                      needsCc,
                      needsLedger,
                      needsGodown,
                      profitCentresById,
                      costCentresById,
                      accountsById,
                      godownsById,
                    })
                  : null;

              return (
                <TableRow
                  key={line.key}
                  data-testid="line-row"
                  className={cn(
                    "group hover:bg-transparent",
                    isClassic
                      ? "border-b border-paper-foreground divide-x divide-paper-foreground"
                      : "border-b border-paper-border/70",
                    hasRowError && "bg-destructive/5",
                    aiFilledLines && idx === 0 && "bg-badge-ai/20",
                  )}
                >
                  {/* 1. Row Index */}
                  <TableCell className="align-top py-3.5 px-2 text-left text-table tabular-nums text-paper-muted">
                    {idx + 1}
                  </TableCell>

                  {/* 2. Item & Description */}
                  <TableCell className="align-top py-2.5 px-2 min-w-60">
                    <div className="flex flex-col gap-1.5">
                      <div
                        className={cn(
                          "flex h-9 items-center gap-1 min-w-0 rounded-lg bg-card px-2 shadow-input focus-within:shadow-input-focus",
                          !line.stockItemId &&
                            !line.description?.trim() &&
                            "print:hidden",
                        )}
                      >
                        <InlineCombobox
                          id={`line-${idx}-desc`}
                          ariaLabel={`Line ${idx + 1} item or description`}
                          value={line.stockItemId ?? ""}
                          displayValue={line.description}
                          invalid={hasRowError}
                          placeholder="Select item"
                          options={itemOptions}
                          searchable
                          searchPlaceholder="Search items by name or HSN"
                          onChange={(itemId) => {
                            const item = stockItems.find(
                              (stockItem) => stockItem.id === itemId,
                            );
                            if (item) handleSelectStockItem(idx, item);
                          }}
                          errorMessage={stockItemsError}
                          onRetry={onRetryStockItems}
                          onCreate={
                            onOpenCreateItem
                              ? (initialName) =>
                                  onOpenCreateItem(initialName, idx)
                              : undefined
                          }
                          aiFilled={aiFilledLines && Boolean(line.description)}
                          className="w-full min-w-0 justify-start"
                        />
                        {selectedItem && (
                          <Button
                            type="button"
                            variant="tertiary"
                            size="icon"
                            onClick={() => handleClearStockItem(idx)}
                            aria-label="Clear selected catalog item"
                            className="shrink-0 opacity-0 group-hover:opacity-100 text-paper-muted hover:text-paper-foreground voucher-no-print"
                          >
                            <XIcon className="size-3" />
                          </Button>
                        )}
                      </div>
                      {/* Compact 1-line metadata pill strip (replaces stacked vertical batch/godown/CPC inputs) */}
                      {(selectedItem ||
                        showSubStrip ||
                        Boolean(trackingExpandedKeys[line.key])) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs voucher-no-print">
                          {/* Stock & Godown Popover Pill */}
                          {selectedItem &&
                            (selectedItem.itemType === "stock" ||
                              !selectedItem.itemType) &&
                            (() => {
                              const f = formatMultiUnitStock({
                                baseQty: selectedItem.currentStock,
                                baseUnitSymbol: selectedItem.baseUnit || "Nos",
                                conversions: selectedItem.unitConversions,
                              });
                              const stockText =
                                f.compoundDisplay !== f.baseDisplay
                                  ? `${f.compoundDisplay} (${f.baseDisplay})`
                                  : f.baseDisplay;
                              const effectiveGodownId =
                                line.godownId ?? selectedGodownId ?? "";
                              const activeGodownName = effectiveGodownId
                                ? godownsById.get(effectiveGodownId)?.name
                                : null;
                              const fullTitle = activeGodownName
                                ? `${activeGodownName} · ${stockText}`
                                : `${stockText} in stock`;
                              const displayGodownName = activeGodownName
                                ? shortWarehouseName(activeGodownName)
                                : null;
                              const pillContent = (
                                <>
                                  <PackageIcon
                                    className="size-3 shrink-0 text-success-foreground"
                                    aria-hidden="true"
                                  />
                                  <span
                                    title={fullTitle}
                                    className="truncate max-w-52 tabular-nums"
                                  >
                                    {displayGodownName
                                      ? `${displayGodownName} · ${stockText}`
                                      : `${stockText} in stock`}
                                  </span>
                                </>
                              );
                              if (!showLineGodown) {
                                return (
                                  <span className="inline-flex h-6 items-center gap-1 rounded-md bg-surface-secondary px-2 text-xs text-muted-foreground">
                                    {pillContent}
                                  </span>
                                );
                              }
                              return (
                                <Popover>
                                  <PopoverTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="tertiary"
                                        size="sm"
                                        id={`line-${idx}-godown`}
                                        aria-label={`Change godown for line ${idx + 1}`}
                                        className="h-6 gap-1 rounded-md bg-surface-secondary px-2 text-xs font-normal text-foreground hover:bg-surface-hover"
                                      >
                                        {pillContent}
                                      </Button>
                                    }
                                  />
                                  <PopoverPopup
                                    align="start"
                                    className="w-72 p-3"
                                  >
                                    <div className="flex flex-col gap-2">
                                      <span className="text-xs font-semibold text-foreground">
                                        Godown / Warehouse
                                      </span>
                                      <GodownPicker
                                        godowns={godowns}
                                        value={effectiveGodownId}
                                        onValueChange={(nextGodownId) =>
                                          handleUpdateLine(idx, {
                                            godownId: nextGodownId || null,
                                            godownOverridden: Boolean(
                                              nextGodownId &&
                                              nextGodownId !== selectedGodownId,
                                            ),
                                          })
                                        }
                                        placeholder={m.selectGodown}
                                        size="xs"
                                      />
                                      <p className="text-xs tabular-nums text-muted-foreground">
                                        {stockText} in stock
                                      </p>
                                    </div>
                                  </PopoverPopup>
                                </Popover>
                              );
                            })()}

                          {selectedItem &&
                            selectedItem.itemType === "service" && (
                              <span className="inline-flex h-6 items-center gap-1 rounded-md bg-info-soft px-2 text-xs text-info-foreground">
                                <FileTextIcon
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Service</span>
                              </span>
                            )}

                          {/* Batch / FEFO / Mfg / Exp Popover Pill */}
                          {selectedItem &&
                            (selectedItem.isBatchWise ||
                              selectedItem.trackExpiry ||
                              Boolean(line.batchName) ||
                              Boolean(line.manufacturingDate) ||
                              Boolean(line.expiryDate) ||
                              Boolean(trackingExpandedKeys[line.key])) && (
                              <Popover>
                                <PopoverTrigger
                                  render={
                                    <Button
                                      type="button"
                                      variant="tertiary"
                                      size="sm"
                                      aria-label={`Edit batch and expiry for line ${idx + 1}`}
                                      className={cn(
                                        "h-6 gap-1 rounded-md px-2 text-xs font-normal",
                                        isExpiryBeforeMfg(
                                          line.manufacturingDate,
                                          line.expiryDate,
                                        )
                                          ? "bg-destructive/10 text-destructive hover:bg-destructive/15"
                                          : "bg-surface-secondary text-foreground hover:bg-surface-hover",
                                      )}
                                    >
                                      <span className="truncate tabular-nums">
                                        Batch: {line.batchName || "Auto (FEFO)"}
                                        {line.expiryDate
                                          ? ` · Exp ${line.expiryDate}`
                                          : ""}
                                      </span>
                                    </Button>
                                  }
                                />
                                <PopoverPopup
                                  align="start"
                                  className="w-80 p-3"
                                >
                                  <div className="flex flex-col gap-2.5">
                                    <span className="text-xs font-semibold text-foreground">
                                      Batch &amp; Expiry
                                    </span>
                                    {isOutboundFlow && selectedItem?.id && (
                                      <FefoBatchPicker
                                        stockItemId={selectedItem.id}
                                        godownId={
                                          line.godownId ?? selectedGodownId
                                        }
                                        selectedBatchName={line.batchName}
                                        onSelectBatch={(batch) => {
                                          const pickedGodownId =
                                            batch.godownId ?? null;
                                          handleUpdateLine(idx, {
                                            batchName: batch.batchName ?? null,
                                            manufacturingDate:
                                              batch.manufacturingDate ?? null,
                                            expiryDate:
                                              batch.expiryDate ?? null,
                                            ...(pickedGodownId
                                              ? {
                                                  godownId: pickedGodownId,
                                                  godownOverridden: Boolean(
                                                    selectedGodownId &&
                                                    pickedGodownId !==
                                                      selectedGodownId,
                                                  ),
                                                }
                                              : {}),
                                          });
                                        }}
                                      />
                                    )}
                                    <div className="flex flex-col gap-1">
                                      <span className="text-xs text-muted-foreground">
                                        {m.batchNoLabel}
                                      </span>
                                      <Input
                                        size="sm"
                                        aria-label={`Line ${idx + 1} batch number`}
                                        placeholder={m.batchNoLabel}
                                        value={line.batchName ?? ""}
                                        onChange={(e) =>
                                          handleUpdateLine(idx, {
                                            batchName: e.target.value || null,
                                          })
                                        }
                                        className="h-8 text-xs tabular-nums"
                                      />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                      <div className="flex flex-col gap-1">
                                        <span className="text-xs text-muted-foreground">
                                          Mfg date
                                        </span>
                                        <DateField
                                          ariaLabel={`Line ${idx + 1} manufacturing date`}
                                          placeholder={m.mfgDateLabel}
                                          value={line.manufacturingDate ?? ""}
                                          onChange={(val) => {
                                            const nextMfg = val || null;
                                            const suggestedExp =
                                              !line.expiryDate &&
                                              selectedItem?.shelfLifeDays
                                                ? suggestExpiryFromMfg(
                                                    nextMfg,
                                                    selectedItem.shelfLifeDays,
                                                  )
                                                : undefined;
                                            handleUpdateLine(idx, {
                                              manufacturingDate: nextMfg,
                                              ...(suggestedExp !== undefined
                                                ? { expiryDate: suggestedExp }
                                                : {}),
                                            });
                                          }}
                                          className="h-8 text-xs tabular-nums"
                                        />
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        <span className="text-xs text-muted-foreground">
                                          Exp date
                                        </span>
                                        <DateField
                                          ariaLabel={`Line ${idx + 1} expiry date`}
                                          placeholder={m.expiryDateLabel}
                                          value={line.expiryDate ?? ""}
                                          onChange={(val) =>
                                            handleUpdateLine(idx, {
                                              expiryDate: val || null,
                                            })
                                          }
                                          className="h-8 text-xs tabular-nums"
                                        />
                                      </div>
                                    </div>
                                    {isExpiryBeforeMfg(
                                      line.manufacturingDate,
                                      line.expiryDate,
                                    ) && (
                                      <p
                                        role="alert"
                                        className="text-xs font-medium text-destructive"
                                      >
                                        {m.expiryBeforeMfgError}
                                      </p>
                                    )}
                                  </div>
                                </PopoverPopup>
                              </Popover>
                            )}

                          {/* Optional + Batch trigger for non-batch-tracked stock items */}
                          {selectedItem &&
                            (!selectedItem.itemType ||
                              selectedItem.itemType === "stock") &&
                            !selectedItem.isBatchWise &&
                            !selectedItem.trackExpiry &&
                            !line.batchName &&
                            !line.manufacturingDate &&
                            !line.expiryDate &&
                            !trackingExpandedKeys[line.key] && (
                              <Button
                                type="button"
                                variant="tertiary"
                                size="sm"
                                onClick={() =>
                                  setTrackingExpandedKeys((prev) => ({
                                    ...prev,
                                    [line.key]: true,
                                  }))
                                }
                                className="h-6 rounded-md px-2 text-xs text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                              >
                                {m.addBatchTracking}
                              </Button>
                            )}

                          {/* Profit Centre & Cost Centre Popover Pill (replaces stacked pickers + duplicate summary chip) */}
                          {showSubStrip &&
                            (() => {
                              const pcName = line.profitCentreId
                                ? profitCentresById.get(line.profitCentreId)
                                    ?.name
                                : defaultPcLabel;
                              const ccLabel = isMultiSplit
                                ? `Split (${lineAllocs.length} CCs)`
                                : lineAllocs[0]?.costCentreId
                                  ? costCentresById.get(
                                      lineAllocs[0].costCentreId,
                                    )?.name
                                  : effectiveCcNa
                                    ? "N/A"
                                    : defaultCcLabel;
                              const parts = [
                                !showColPc && trackProfitCentres && pcName
                                  ? `PC: ${pcName}`
                                  : null,
                                !showColCc && trackCostCentres && ccLabel
                                  ? `CC: ${ccLabel}`
                                  : null,
                              ].filter(Boolean);
                              const chipText =
                                parts.length > 0
                                  ? parts.join(" · ")
                                  : "Cost / Profit centre";
                              return (
                                <Popover>
                                  <PopoverTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="tertiary"
                                        size="sm"
                                        data-testid={`line-${idx}-dimension-pill`}
                                        aria-label={`Edit profit and cost centre for line ${idx + 1}`}
                                        className="h-6 gap-1 rounded-md bg-surface-secondary px-2 text-xs font-normal text-foreground hover:bg-surface-hover"
                                      >
                                        <SlidersIcon
                                          className="size-3 shrink-0 text-muted-foreground"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate max-w-44">
                                          {chipText}
                                        </span>
                                      </Button>
                                    }
                                  />
                                  <PopoverPopup
                                    align="start"
                                    className="w-80 p-3"
                                  >
                                    <div className="flex flex-col gap-2.5">
                                      <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-foreground">
                                          Allocation &amp; Dimensions
                                        </span>
                                        <Button
                                          type="button"
                                          variant="tertiary"
                                          size="sm"
                                          onClick={() =>
                                            setDrawerLineIndex(idx)
                                          }
                                          className="h-6 px-2 text-xs text-primary"
                                        >
                                          Full details
                                        </Button>
                                      </div>
                                      {!showColPc && inlinePcControl && (
                                        <div className="flex flex-col gap-1">
                                          <span className="text-xs text-muted-foreground">
                                            Profit centre
                                          </span>
                                          {inlinePcControl}
                                        </div>
                                      )}
                                      {!showColCc && inlineCcControl && (
                                        <div className="flex flex-col gap-1">
                                          <span className="text-xs text-muted-foreground">
                                            Cost centre
                                          </span>
                                          {inlineCcControl}
                                        </div>
                                      )}
                                    </div>
                                  </PopoverPopup>
                                </Popover>
                              );
                            })()}

                          <LineMultiUnitHint
                            item={selectedItem}
                            enteredQty={line.quantity}
                            enteredUnitId={line.uomId ?? meta.unitId}
                            enteredUnitSymbol={line.unitSymbol ?? meta.unit}
                            conversionFactor={
                              line.conversionFactor ?? meta.conversionFactor
                            }
                          />
                        </div>
                      )}

                      {/* Subtle, non-layout-shifting AI / Rule Suggestion Chips */}
                      {cpcContext?.enabled &&
                        lineBundle &&
                        !isDismissedSuggestion &&
                        (inlineSummary?.hasActionable ||
                          lineBundle.warnings.length > 0 ||
                          Boolean(lineBundle.sharedOverheadNote)) && (
                          <div
                            data-testid={`line-${idx}-suggestion-chip`}
                            className="mt-1 flex flex-col gap-1 voucher-no-print"
                          >
                            {inlineSummary?.hasActionable && (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                <Badge variant="ai-light">Suggest</Badge>
                                <span className="truncate font-medium text-foreground">
                                  {inlineSummary.parts.join(" · ")}
                                </span>
                                {onAcceptLineSuggestion && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                      onAcceptLineSuggestion(
                                        line.key,
                                        lineBundle,
                                      )
                                    }
                                  >
                                    <CheckIcon
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                    <span>Accept</span>
                                  </Button>
                                )}
                                {inlineSummary.canRemember &&
                                  onAcceptAndRememberLineRule && (
                                    <Button
                                      type="button"
                                      variant="tertiary"
                                      size="sm"
                                      onClick={() =>
                                        onAcceptAndRememberLineRule(
                                          line.key,
                                          lineBundle,
                                        )
                                      }
                                    >
                                      Remember
                                    </Button>
                                  )}
                                {onDismissLineSuggestion && (
                                  <Button
                                    type="button"
                                    variant="tertiary"
                                    size="sm"
                                    aria-label={`Dismiss suggestion for line ${idx + 1}`}
                                    onClick={() =>
                                      onDismissLineSuggestion(line.key)
                                    }
                                  >
                                    Dismiss
                                  </Button>
                                )}
                              </div>
                            )}
                            {lineBundle.warnings.map((w) => (
                              <div
                                key={`${w.dimension}:${w.code}:${w.suggestedId}`}
                                className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                              >
                                <Badge variant="warning-light">Check</Badge>
                                <span>{w.message}</span>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    if (w.dimension === "profit_centre") {
                                      handleUpdateLine(idx, {
                                        profitCentreId: w.suggestedId,
                                        profitCentreSource: "user",
                                      });
                                    } else {
                                      setCcNaOverriddenKeys((prev) => ({
                                        ...prev,
                                        [line.key]: true,
                                      }));
                                      const linePaise =
                                        decimalToPaise(lineTotal);
                                      handleUpdateLine(idx, {
                                        costCentreAllocations: [
                                          {
                                            costCentreId: w.suggestedId,
                                            costCentreName: w.suggestedName,
                                            amountPaise: linePaise,
                                            amount: paiseToRupees(linePaise),
                                            percent: "100.00",
                                            shareBasis: "derived",
                                            source: "user",
                                          },
                                        ],
                                      });
                                    }
                                  }}
                                >
                                  Switch to {w.suggestedName}
                                </Button>
                                {onDismissLineSuggestion && (
                                  <Button
                                    type="button"
                                    variant="tertiary"
                                    size="sm"
                                    onClick={() =>
                                      onDismissLineSuggestion(line.key)
                                    }
                                  >
                                    Dismiss
                                  </Button>
                                )}
                              </div>
                            ))}
                            {lineBundle.sharedOverheadNote && (
                              <span className="text-xs text-muted-foreground">
                                {lineBundle.sharedOverheadNote}
                              </span>
                            )}
                          </div>
                        )}

                      {/* Compact Inline Dimension Summary Pill (skipped when already rendered in the 1-line metadata strip) */}
                      {showAdvancedLineControls &&
                        !showSubStrip &&
                        (() => {
                          const pill = formatLineDimensionPill({
                            line,
                            flowId,
                            cpcContext,
                            godowns,
                            accountsById,
                            stockItemsById,
                            defaultProfitCentreId,
                            defaultCostCentreId,
                            selectedGodownId,
                          });
                          return (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 voucher-no-print">
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      data-testid={`line-${idx}-dimension-pill`}
                                      onClick={() => setDrawerLineIndex(idx)}
                                      aria-label={`Edit dimensions and accounting details for line ${idx + 1}`}
                                      className="max-w-full rounded-full"
                                    >
                                      <SlidersIcon
                                        className="size-3 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">
                                        {pill.summary}
                                      </span>
                                    </Button>
                                  }
                                />
                                <TooltipPopup>
                                  {pill.tooltipLines.length > 0 ? (
                                    <div className="flex flex-col gap-0.5">
                                      {pill.tooltipLines.map((tip, tIdx) => (
                                        <span key={tIdx}>{tip}</span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span>
                                      Click to edit Profit Centre, Cost Centre,
                                      Warehouse, ITC, TDS &amp; Discounts
                                    </span>
                                  )}
                                </TooltipPopup>
                              </Tooltip>
                              {pill.isStatistical && (
                                <Badge variant="info-light">Statistical</Badge>
                              )}
                            </div>
                          );
                        })()}

                      {/* Inline Polaris AI HSN + GST Suggestion Pill */}
                      {hsnSuggestion && (
                        <div className="mt-1 voucher-no-print">
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onClick={() =>
                              handleApplyAiHsnSuggestion(
                                idx,
                                line,
                                hsnSuggestion,
                              )
                            }
                            className="h-6 gap-1 rounded-full border border-badge-ai-border bg-badge-ai px-2.5 text-badge font-medium text-badge-ai-foreground hover:bg-badge-ai/80"
                          >
                            <SparklesIcon className="size-3" />
                            <span>
                              AI Suggest: HSN {hsnSuggestion.hsnSac} ·{" "}
                              {hsnSuggestion.gstPercent}% GST
                            </span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </TableCell>

                  {/* 3. HSN / SAC (single clean bordered input, no double border or crowding ×) */}
                  {!isMinimal && (
                    <TableCell className="align-top py-2.5 px-2">
                      <div className="voucher-no-print">
                        <HsnSacCombobox
                          aria-label={`Line ${idx + 1} HSN or SAC code`}
                          value={meta.hsnSac || ""}
                          placeholder="HSN"
                          size="sm"
                          showClear={false}
                          contextHint={{
                            title: line.description,
                            unitHint: meta.unit || selectedItem?.baseUnit,
                            supplyTypeHint:
                              selectedItem?.itemType === "service"
                                ? "services"
                                : undefined,
                          }}
                          onChange={(val) =>
                            handleUpdateMeta(line.key, { hsnSac: val })
                          }
                          onSelectEntry={(entry) =>
                            handleSelectHsnEntry(idx, line, entry)
                          }
                          className="h-9 w-full min-w-0 text-sm tabular-nums text-foreground"
                        />
                      </div>
                      <span className="hidden print:inline text-caption tabular-nums text-paper-foreground">
                        {meta.hsnSac || "—"}
                      </span>
                    </TableCell>
                  )}

                  {/* 4. Quantity + Unit (unified compound box) */}
                  <TableCell className="align-top py-2.5 px-2 text-right">
                    <div className="flex h-9 w-full items-center rounded-lg bg-card shadow-input focus-within:shadow-input-focus">
                      <InlineNumberInput
                        id={`line-${idx}-qty`}
                        ariaLabel={`Line ${idx + 1} quantity`}
                        value={line.quantity}
                        onChange={(val) =>
                          handleUpdateLine(idx, { quantity: val })
                        }
                        align="right"
                        fullWidth
                        className="min-w-0 flex-1"
                        valueClassName="text-table font-medium tabular-nums"
                        aiFilled={aiFilledLines}
                      />
                      <span
                        aria-hidden="true"
                        className="h-4 w-px shrink-0 bg-border voucher-no-print"
                      />
                      <ItemUnitSelect
                        item={selectedItem}
                        transactionKind={
                          flowId === "sale" || flowId === "sale-return"
                            ? "sale"
                            : "purchase"
                        }
                        valueUnitId={
                          line.uomId ??
                          ("unitId" in meta ? meta.unitId : undefined)
                        }
                        valueUnitSymbol={line.unitSymbol ?? meta.unit}
                        onUnitChange={(uSel) => {
                          const nextPct =
                            line.discountPercent ?? meta.discountPercent;
                          if (
                            nextPct &&
                            D(nextPct || "0").gt(0) &&
                            (meta.discountMode === "percent" ||
                              Boolean(line.discountPercent))
                          ) {
                            const disc = computeDiscountFromPercent(
                              line.quantity,
                              uSel.resolvedRate,
                              nextPct,
                            );
                            handleUpdateLine(idx, {
                              uomId: uSel.unitId,
                              unitSymbol: uSel.unitSymbol,
                              conversionFactor: uSel.conversionFactorToBase,
                              rate: uSel.resolvedRate,
                              discount: disc.discount,
                              discountPercent: disc.discountPercent,
                            });
                          } else {
                            handleUpdateLine(idx, {
                              uomId: uSel.unitId,
                              unitSymbol: uSel.unitSymbol,
                              conversionFactor: uSel.conversionFactorToBase,
                              rate: uSel.resolvedRate,
                            });
                          }
                          handleUpdateMeta(line.key, {
                            unit: uSel.unitSymbol,
                            unitId: uSel.unitId,
                            conversionFactor: uSel.conversionFactorToBase,
                          });
                        }}
                        ariaLabel={`Line ${idx + 1} unit`}
                        className="h-full min-w-0 shrink-0 rounded-none rounded-e-lg border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 voucher-no-print"
                      />
                      <span className="hidden print:inline pr-2 text-caption text-paper-muted">
                        {meta.unit || (isMinimal ? "Hrs" : "Nos")}
                      </span>
                    </div>
                  </TableCell>

                  {/* 5. Rate (generous width, zero clipping) */}
                  <TableCell className="align-top py-2.5 px-2 text-right">
                    <div className="flex h-9 w-full items-center justify-end rounded-lg bg-card shadow-input focus-within:shadow-input-focus">
                      <InlineCurrencyInput
                        id={`line-${idx}-rate`}
                        ariaLabel={`Line ${idx + 1} unit rate`}
                        value={line.rate}
                        onChange={(val) => {
                          const nextPct =
                            line.discountPercent ?? meta.discountPercent;
                          if (
                            nextPct &&
                            D(nextPct || "0").gt(0) &&
                            (meta.discountMode === "percent" ||
                              Boolean(line.discountPercent))
                          ) {
                            const disc = computeDiscountFromPercent(
                              line.quantity,
                              val,
                              nextPct,
                            );
                            handleUpdateLine(idx, {
                              rate: val,
                              discount: disc.discount,
                              discountPercent: disc.discountPercent,
                            });
                          } else {
                            handleUpdateLine(idx, { rate: val });
                          }
                        }}
                        align="right"
                        fullWidth
                        valueClassName="text-table font-medium tabular-nums"
                        aiFilled={aiFilledLines}
                      />
                    </div>
                  </TableCell>

                  {showColDiscountPct && (
                    <TableCell className="align-top py-2.5 px-2 text-right voucher-no-print">
                      <Input
                        size="sm"
                        aria-label={`Line ${idx + 1} discount percent`}
                        value={
                          line.discountPercent ??
                          (meta.discountMode === "percent"
                            ? meta.discountPercent
                            : "0")
                        }
                        onChange={(e) => {
                          const disc = computeDiscountFromPercent(
                            line.quantity,
                            line.rate,
                            e.target.value,
                          );
                          handleUpdateLine(idx, {
                            discount: disc.discount,
                            discountPercent: disc.discountPercent,
                          });
                          handleUpdateMeta(line.key, {
                            discountMode: "percent",
                            discountPercent: disc.discountPercent,
                          });
                        }}
                        className="h-9 w-full min-w-0 text-right text-sm tabular-nums"
                      />
                    </TableCell>
                  )}

                  {/* 6. Tax % */}
                  <TableCell className="align-top py-2.5 px-2 text-right">
                    <div
                      className={cn(
                        "flex h-9 w-full items-center justify-end rounded-lg bg-card px-1 shadow-input focus-within:shadow-input-focus",
                        !line.taxRateId && "print:hidden",
                      )}
                    >
                      <InlineSelect
                        id={`line-${idx}-tax`}
                        ariaLabel={`Line ${idx + 1} GST rate`}
                        value={line.taxRateId || ""}
                        placeholder="Select"
                        options={taxOptions}
                        align="end"
                        popoverAlign="end"
                        onChange={(val: string) =>
                          handleUpdateLine(idx, { taxRateId: val || null })
                        }
                        valueClassName="text-table font-medium tabular-nums justify-end print:translate-x-0"
                        popoverWidthClass="w-64"
                      />
                    </div>
                    {!line.taxRateId && (
                      <span className="hidden print:inline text-table tabular-nums text-paper-muted">
                        —
                      </span>
                    )}
                  </TableCell>

                  {/* 7. Computed Line Total */}
                  <TableCell className="align-top py-3.5 px-2 text-right">
                    <span
                      data-testid={`line-${idx}-amount`}
                      className="text-table font-semibold tabular-nums text-paper-foreground"
                    >
                      {formatInr(lineTotal)}
                    </span>
                  </TableCell>

                  {showColLedger && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      <Select
                        value={line.accountId || ""}
                        onValueChange={(nextAccId) => {
                          if (!nextAccId) return;
                          const nextNa = isLineCostCentreNotApplicable({
                            flowId,
                            account: accountsById.get(nextAccId),
                            stockItem: selectedItem,
                          });
                          handleUpdateLine(idx, {
                            accountId: nextAccId,
                            ...(nextNa
                              ? { costCentreAllocations: undefined }
                              : {}),
                          });
                        }}
                      >
                        <SelectTrigger size="sm" className="w-36 text-xs">
                          <SelectValue placeholder="Ledger" />
                        </SelectTrigger>
                        <SelectContent>
                          {eligibleLedgers.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  )}

                  {showColGodown && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      {!selectedItem ||
                      !selectedItem.itemType ||
                      selectedItem.itemType === "stock" ? (
                        <GodownPicker
                          godowns={godowns}
                          value={line.godownId ?? selectedGodownId ?? ""}
                          allowClear
                          onValueChange={(nextWh) =>
                            handleUpdateLine(idx, {
                              godownId: nextWh || null,
                              godownOverridden: Boolean(
                                nextWh && nextWh !== selectedGodownId,
                              ),
                            })
                          }
                          placeholder="Warehouse"
                          size="xs"
                        />
                      ) : (
                        <span className="inline-flex h-7 items-center px-2 text-xs text-muted-foreground">
                          —
                        </span>
                      )}
                    </TableCell>
                  )}

                  {showColPc && cpcContext && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      {inlinePcControl}
                    </TableCell>
                  )}

                  {showColCc && cpcContext && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      {inlineCcControl}
                    </TableCell>
                  )}

                  {showColItc && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      <Select
                        value={line.itcEligibility ?? "eligible"}
                        onValueChange={(val) =>
                          handleUpdateLine(idx, {
                            itcEligibility: (val as ItcEligibilityKind) || null,
                          })
                        }
                      >
                        <SelectTrigger size="sm" className="w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ITC_ELIGIBILITY_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  )}

                  {showColTds && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      <Select
                        value={line.tdsSection ?? "__none__"}
                        onValueChange={(val) => {
                          if (!val || val === "__none__") {
                            handleUpdateLine(idx, {
                              tdsSection: null,
                              tdsRate: null,
                            });
                            return;
                          }
                          const rule = tdsRules.find((r) => r.code === val);
                          handleUpdateLine(idx, {
                            tdsSection: val,
                            tdsRate: rule?.ratePercent ?? null,
                          });
                        }}
                      >
                        <SelectTrigger size="sm" className="w-32 text-xs">
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">None</SelectItem>
                          {tdsRules.map((rule) => (
                            <SelectItem key={rule.code} value={rule.code}>
                              {rule.legacySection} ({rule.ratePercent}%)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  )}

                  {showCpcColumn && cpcContext && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      <AllocationEditorPopover
                        lineAmountPaise={decimalToPaise(lineTotal)}
                        postingDate={cpcContext.postingDate}
                        costCategories={cpcContext.costCategories}
                        costCentres={cpcContext.costCentres}
                        profitCentres={cpcContext.profitCentres}
                        allowMultiCentreSplits={
                          cpcContext.settings?.allowMultiCentreSplits ?? true
                        }
                        trackCostCentres={
                          cpcContext.settings?.trackCostCentres ?? true
                        }
                        trackProfitCentres={
                          cpcContext.settings?.trackProfitCentres ?? true
                        }
                        profitCentreId={line.profitCentreId ?? null}
                        allocations={
                          line.costCentreAllocations ?? EMPTY_COST_ALLOCATIONS
                        }
                        suggestedCostCentreId={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedCostCentreId
                        }
                        suggestedCostCentreName={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedCostCentreName
                        }
                        suggestedProfitCentreId={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedProfitCentreId
                        }
                        suggestedProfitCentreName={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestedProfitCentreName
                        }
                        suggestionLabel={
                          cpcContext.lineSuggestions?.[line.key]
                            ?.suggestionLabel
                        }
                        onApply={({ profitCentreId, allocations }) =>
                          handleUpdateLine(idx, {
                            profitCentreId,
                            costCentreAllocations: allocations,
                          })
                        }
                        onCreateCostCentre={cpcContext.onCreateCostCentre}
                        onCreateProfitCentre={cpcContext.onCreateProfitCentre}
                      />
                    </TableCell>
                  )}

                  {/* 8. Hover-Revealed Row Actions (always visible on touch devices) */}
                  <TableCell className="align-top py-2.5 px-1 text-right voucher-no-print">
                    <div className="flex items-center justify-end gap-0.5 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        className="size-6"
                        onClick={() => setDrawerLineIndex(idx)}
                        aria-label={`Dimensions and edit details for line ${idx + 1}`}
                      >
                        <SlidersIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        className="size-6"
                        onClick={() => handleDuplicateLine(idx)}
                        aria-label={`Duplicate line ${idx + 1}`}
                      >
                        <CopyIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="tertiary"
                        tone="critical"
                        size="icon"
                        className="size-6"
                        onClick={() => handleRemoveLine(idx)}
                        aria-label={`Delete line ${idx + 1}`}
                      >
                        <TrashIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}

            {/* Classic Total Quantity Summary Row */}
            {isClassic && (
              <TableRow className="border-b border-paper-foreground bg-paper-accent/50 divide-x divide-paper-foreground">
                <TableCell />
                <TableCell className="py-2 text-caption font-bold text-paper-foreground">
                  Total Quantity
                </TableCell>
                {!isMinimal && <TableCell />}
                <TableCell className="py-2 text-right text-table font-bold tabular-nums text-paper-foreground">
                  {formatNumber(totalQty.toString())}
                </TableCell>
                <TableCell />
                {showColDiscountPct && (
                  <TableCell className="voucher-no-print" />
                )}
                <TableCell />
                <TableCell />
                {showColLedger && <TableCell className="voucher-no-print" />}
                {showColGodown && <TableCell className="voucher-no-print" />}
                {showColPc && <TableCell className="voucher-no-print" />}
                {showColCc && <TableCell className="voucher-no-print" />}
                {showColItc && <TableCell className="voucher-no-print" />}
                {showColTds && <TableCell className="voucher-no-print" />}
                {showCpcColumn && <TableCell className="voucher-no-print" />}
                <TableCell className="voucher-no-print" />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Add Line Bar */}
      {isClassic || isThermal ? (
        <DocumentDashedAddButton
          id="add-line-button"
          label="Add a Line"
          onClick={handleAddLine}
        />
      ) : (
        <div className="flex h-10 items-center justify-between gap-3 rounded-b-xl border-t border-border bg-surface-subdued/50 px-3 voucher-no-print">
          <Button
            type="button"
            id="add-line-button"
            variant="tertiary"
            size="sm"
            onClick={handleAddLine}
            className="h-7 gap-1.5 rounded-lg px-2 text-xs font-medium text-foreground hover:bg-surface-hover"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Add a Line</span>
          </Button>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Tab from last cell
          </span>
        </div>
      )}

      <LineAccountingDrawer
        open={drawerLineIndex !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDrawerLineIndex(null);
        }}
        lineIndex={drawerGlobalIndex}
        lines={drawerTargetLines}
        lineMeta={lineMeta}
        flowId={flowId}
        postingDate={postingDate ?? cpcContext?.postingDate}
        accounts={accounts}
        stockItems={stockItems}
        taxRates={taxRates}
        godowns={godowns}
        selectedGodownId={selectedGodownId}
        cpcContext={cpcContext}
        cpcTier={cpcTier}
        statisticalTrackingEnabled={statisticalTrackingEnabled}
        internalOrders={internalOrders}
        defaultProfitCentreId={defaultProfitCentreId}
        defaultCostCentreId={defaultCostCentreId}
        lineBundle={
          drawerTargetLines[drawerGlobalIndex]
            ? (smartLineBundlesByKey[
                drawerTargetLines[drawerGlobalIndex]!.key
              ] ?? null)
            : null
        }
        onAcceptAndRememberRule={onAcceptAndRememberLineRule}
        onSaveLine={(globalIdx, nextLine, nextMetaPatch) => {
          const localIdx = globalIdx - pageStartIndex;
          if (localIdx >= 0 && localIdx < lines.length) {
            handleUpdateLine(localIdx, nextLine);
          }
          handleUpdateMeta(nextLine.key, nextMetaPatch);
        }}
        onCopyDimensionsToAll={onCopyDimensionsToAll}
      />
    </section>
  );
}
