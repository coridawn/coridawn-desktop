"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { formatNumber } from "@indisoftpro/i18n";
import type {
  FlowId,
  FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  CopyIcon,
  FileTextIcon,
  PackageIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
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
import {
  suggestHsnMatches,
  type HsnDirectoryEntry,
} from "@indisoftpro/contracts";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import {
  AllocationEditorPopover,
  EMPTY_COST_ALLOCATIONS,
  type CpcEntryContext,
} from "@/components/patterns/allocation-editor-popover";
import {
  getStockItemOptionState,
  getStockItemSelection,
} from "./stock-item-options";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import {
  isExpiryBeforeMfg,
  suggestExpiryFromMfg,
} from "@indisoftpro/services/stock/batch-utils";
import {
  GodownPicker,
  type GodownOption,
} from "@/components/patterns/godown-picker";
import { FefoBatchPicker } from "./FefoBatchPicker";

export interface LineTableProps {
  lines: FlowLine[];
  onLinesChange: (lines: FlowLine[]) => void;
  lineMeta: Record<string, LineExtraMeta>;
  onLineMetaChange: (meta: Record<string, LineExtraMeta>) => void;
  stockItems: StockItemOption[];
  flowId: FlowId;
  taxRates: TaxRateOption[];
  defaultLedgerId: string;
  defaultTaxRateId?: string | null;
  onOpenCreateItem?: (initialName?: string, lineIndex?: number) => void;
  fieldErrors?: Record<string, string>;
  stockItemsError?: string;
  onRetryStockItems?: () => void;
  templateId?: string;
  aiFilledLines?: boolean;
  cpcContext?: CpcEntryContext | null;
  splitByLine?: boolean;
  godowns?: GodownOption[];
  selectedGodownId?: string | null;
  multiGodownEnabled?: boolean;
  className?: string;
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
  onLinesChange,
  lineMeta,
  onLineMetaChange,
  stockItems,
  flowId,
  taxRates,
  defaultLedgerId,
  defaultTaxRateId,
  onOpenCreateItem,
  fieldErrors = {},
  stockItemsError,
  onRetryStockItems,
  templateId = "modern-gst-a4",
  aiFilledLines = false,
  cpcContext,
  splitByLine = true,
  godowns = [],
  selectedGodownId = null,
  multiGodownEnabled = false,
  className,
}: LineTableProps) {
  const showCpcColumn = Boolean(cpcContext?.enabled && splitByLine);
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
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = isThermalTemplate(canonicalTemplate);
  const isClassic = canonicalTemplate === "classic-tally-gst";
  const isMinimal = canonicalTemplate === "minimal-service-proforma";

  const taxOptions: InlineSelectOption[] = React.useMemo(
    () =>
      taxRates.map((tr) => ({
        value: tr.id,
        label: tr.label || `${tr.rate}%`,
        displayLabel: `${tr.rate}%`,
        hint: Number(tr.rate) === 0 ? "Exempt / Nil" : `GST ${tr.rate}%`,
      })),
    [taxRates],
  );
  const itemOptions: InlineSelectOption[] = React.useMemo(
    () =>
      stockItems.map((item) => ({
        ...getStockItemOptionState(item, flowId),
        value: item.id,
        label: item.name,
        description: item.itemType === "stock" ? "Stock item" : "Service item",
        hint: [
          item.hsnSac ? `HSN ${item.hsnSac}` : "",
          item.gstRate ? `GST ${item.gstRate}%` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        keywords: `${item.itemType} ${item.hsnSac ?? ""} ${item.gstRate ?? ""}`,
      })),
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
    const newLine: FlowLine = {
      key: newKey,
      accountId: defaultLedgerId,
      description: "",
      quantity: "1",
      rate: "0.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: defaultTaxRateId ?? taxRates[0]?.id ?? null,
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
                    <div className="flex items-center gap-1 whitespace-nowrap">
                      <InlineNumberInput
                        ariaLabel={`Line ${idx + 1} quantity`}
                        value={line.quantity}
                        onChange={(val) =>
                          handleUpdateLine(idx, { quantity: val })
                        }
                        align="left"
                        valueClassName="tabular-nums text-caption"
                      />
                      <span className="whitespace-nowrap">
                        {meta.unit || "Nos"} ×
                      </span>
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
                        lineAmountPaise={Math.max(
                          0,
                          Math.round(Number(lineTotal || "0") * 100),
                        )}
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
  return (
    <section
      data-testid="line-items-table"
      data-template-lines={canonicalTemplate}
      className={cn("flex flex-col gap-3 w-full", className)}
    >
      <div
        className={cn(
          isClassic
            ? "border border-paper-foreground"
            : "border-t-2 border-paper-label/30",
        )}
      >
        <Table
          data-testid="line-items-table-element"
          data-print-table="lines"
          className="w-full border-collapse"
        >
          <colgroup>
            <col className="w-8" />
            <col />
            {!isMinimal && <col className="w-20" />}
            <col className="w-16" />
            <col className="w-24" />
            <col className="w-16" />
            <col className="w-24" />
            {showCpcColumn && <col className="w-36 voucher-no-print" />}
            <col className="w-12 voucher-no-print" />
          </colgroup>
          <TableHeader>
            <TableRow
              className={cn(
                "hover:bg-transparent",
                isClassic
                  ? "border-b border-paper-foreground bg-paper-accent/70 divide-x divide-paper-foreground"
                  : "border-b border-paper-border",
              )}
            >
              <TableHead className="w-10 text-center text-th text-paper-label">
                #
              </TableHead>
              <TableHead className="text-left text-th text-paper-label">
                {isMinimal ? "Deliverable & Scope" : "Item & Description"}
              </TableHead>
              {!isMinimal && (
                <TableHead className="w-20 whitespace-nowrap text-left text-th text-paper-label">
                  HSN / SAC
                </TableHead>
              )}
              <TableHead className="w-16 text-right text-th text-paper-label">
                {isMinimal ? "Qty / Hrs" : "Qty"}
              </TableHead>
              <TableHead className="w-24 text-right text-th text-paper-label">
                Rate
              </TableHead>
              <TableHead className="w-20 text-center text-th text-paper-label">
                GST %
              </TableHead>
              <TableHead className="w-24 text-right text-th text-paper-label">
                Amount
              </TableHead>
              {showCpcColumn && (
                <TableHead className="w-36 text-left text-th text-paper-label voucher-no-print">
                  Cost / Profit
                </TableHead>
              )}
              <TableHead className="w-12 text-right text-th text-paper-label voucher-no-print" />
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
                  <TableCell className="align-top py-3 text-center text-table tabular-nums text-paper-muted">
                    {idx + 1}
                  </TableCell>

                  {/* 2. Item & Description */}
                  <TableCell className="align-top py-2.5 min-w-44">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start gap-1 min-w-0">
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
                          className="w-full min-w-0 -translate-x-2 justify-start"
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
                      {selectedItem && (
                        <div className="flex items-center gap-1.5 text-caption text-paper-muted">
                          {selectedItem.itemType === "stock" ? (
                            <>
                              <PackageIcon className="size-4 shrink-0 text-success-foreground" />
                              <span>
                                {(() => {
                                  try {
                                    const d = new Decimal(
                                      selectedItem.currentStock ?? 0,
                                    );
                                    return d.isInteger()
                                      ? formatNumber(d.toString())
                                      : formatNumber(
                                          d.toDecimalPlaces(2).toString(),
                                        );
                                  } catch {
                                    return "0";
                                  }
                                })()}{" "}
                                {selectedItem.baseUnit || "Nos"} in stock
                              </span>
                            </>
                          ) : (
                            <>
                              <FileTextIcon className="size-4 shrink-0 text-info-foreground" />
                              <span>Service Item</span>
                            </>
                          )}
                        </div>
                      )}

                      {(selectedItem?.isBatchWise ||
                        selectedItem?.trackExpiry ||
                        Boolean(line.batchName) ||
                        Boolean(line.manufacturingDate) ||
                        Boolean(line.expiryDate) ||
                        Boolean(trackingExpandedKeys[line.key])) && (
                        <div className="mt-1 flex flex-col gap-1.5 voucher-no-print">
                          {isOutboundFlow && selectedItem?.id && (
                            <FefoBatchPicker
                              stockItemId={selectedItem.id}
                              godownId={line.godownId ?? selectedGodownId}
                              selectedBatchName={line.batchName}
                              onSelectBatch={(batch) => {
                                const pickedGodownId = batch.godownId ?? null;
                                handleUpdateLine(idx, {
                                  batchName: batch.batchName ?? null,
                                  manufacturingDate:
                                    batch.manufacturingDate ?? null,
                                  expiryDate: batch.expiryDate ?? null,
                                  ...(pickedGodownId
                                    ? {
                                        godownId: pickedGodownId,
                                        godownOverridden: Boolean(
                                          selectedGodownId &&
                                          pickedGodownId !== selectedGodownId,
                                        ),
                                      }
                                    : {}),
                                });
                              }}
                            />
                          )}
                          <div className="flex flex-col gap-1.5">
                            <div className="grid grid-cols-1 gap-1.5">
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
                                className="h-7 text-xs tabular-nums"
                              />
                              <div className="flex items-center gap-1.5">
                                <span className="w-7 shrink-0 text-xs text-muted-foreground">
                                  Mfg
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
                                  className="h-7 flex-1 text-xs tabular-nums"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="w-7 shrink-0 text-xs text-muted-foreground">
                                  Exp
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
                                  className="h-7 flex-1 text-xs tabular-nums"
                                />
                              </div>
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
                      )}

                      {selectedItem &&
                        selectedItem.itemType !== "service" &&
                        (showLineGodown ||
                          (!selectedItem.isBatchWise &&
                            !selectedItem.trackExpiry &&
                            !line.batchName &&
                            !line.manufacturingDate &&
                            !line.expiryDate &&
                            !trackingExpandedKeys[line.key])) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 voucher-no-print">
                            {showLineGodown && (
                              <div className="min-w-36 max-w-52">
                                <GodownPicker
                                  id={`line-${idx}-godown`}
                                  godowns={godowns}
                                  value={
                                    line.godownId ?? selectedGodownId ?? ""
                                  }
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
                              </div>
                            )}
                            {!selectedItem.isBatchWise &&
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
                                  className="text-xs text-muted-foreground"
                                >
                                  {m.addBatchTracking}
                                </Button>
                              )}
                          </div>
                        )}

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

                  {/* 3. HSN / SAC */}
                  {!isMinimal && (
                    <TableCell className="align-top py-2.5">
                      <HsnSacCombobox
                        aria-label={`Line ${idx + 1} HSN or SAC code`}
                        value={meta.hsnSac || ""}
                        placeholder="HSN"
                        size="xs"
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
                        className="w-20 text-caption text-paper-muted"
                      />
                    </TableCell>
                  )}

                  {/* 4. Quantity + Unit */}
                  <TableCell className="align-top py-2.5 text-right">
                    <div className="flex flex-col items-end gap-0.5">
                      <InlineNumberInput
                        id={`line-${idx}-qty`}
                        ariaLabel={`Line ${idx + 1} quantity`}
                        value={line.quantity}
                        onChange={(val) =>
                          handleUpdateLine(idx, { quantity: val })
                        }
                        align="right"
                        fullWidth
                        valueClassName="text-table w-auto font-medium tabular-nums translate-x-2 print:translate-x-0"
                        aiFilled={aiFilledLines}
                      />
                      <span className="text-caption text-paper-muted">
                        {meta.unit || (isMinimal ? "Hrs" : "Nos")}
                      </span>
                    </div>
                  </TableCell>

                  {/* 5. Rate */}
                  <TableCell className="align-top py-2.5 text-right">
                    <InlineCurrencyInput
                      id={`line-${idx}-rate`}
                      ariaLabel={`Line ${idx + 1} unit rate`}
                      value={line.rate}
                      onChange={(val) => handleUpdateLine(idx, { rate: val })}
                      align="right"
                      fullWidth
                      valueClassName="text-table font-medium tabular-nums translate-x-2 print:translate-x-0"
                      aiFilled={aiFilledLines}
                    />
                  </TableCell>

                  {/* 6. Tax % */}
                  <TableCell className="align-top py-2.5 text-center">
                    <InlineSelect
                      id={`line-${idx}-tax`}
                      ariaLabel={`Line ${idx + 1} GST rate`}
                      value={line.taxRateId || ""}
                      placeholder="GST %"
                      options={taxOptions}
                      align="end"
                      popoverAlign="end"
                      onChange={(val: string) =>
                        handleUpdateLine(idx, { taxRateId: val || null })
                      }
                      valueClassName="text-table font-medium tabular-nums justify-center translate-x-2 print:translate-x-0"
                      popoverWidthClass="w-64"
                    />
                  </TableCell>

                  {/* 7. Computed Line Total */}
                  <TableCell className="align-top py-3 text-right">
                    <span
                      data-testid={`line-${idx}-amount`}
                      className="text-table font-semibold tabular-nums text-paper-foreground"
                    >
                      {formatInr(lineTotal)}
                    </span>
                  </TableCell>

                  {showCpcColumn && cpcContext && (
                    <TableCell className="align-top py-2.5 voucher-no-print">
                      <AllocationEditorPopover
                        lineAmountPaise={Math.max(
                          0,
                          Math.round(Number(lineTotal || "0") * 100),
                        )}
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

                  {/* 8. Hover-Revealed Row Actions */}
                  <TableCell className="align-top py-2.5 text-right voucher-no-print">
                    <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        onClick={() => handleDuplicateLine(idx)}
                        aria-label={`Duplicate line ${idx + 1}`}
                      >
                        <CopyIcon className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="tertiary"
                        tone="critical"
                        size="icon"
                        onClick={() => handleRemoveLine(idx)}
                        aria-label={`Delete line ${idx + 1}`}
                      >
                        <TrashIcon className="size-4" />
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
                <TableCell />
                <TableCell />
                {showCpcColumn && (
                  <TableCell className="voucher-no-print" />
                )}
                <TableCell className="voucher-no-print" />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* FreshBooks Dashed Full-Width Add Line Button */}
      <DocumentDashedAddButton
        id="add-line-button"
        label="Add a Line"
        onClick={handleAddLine}
      />
    </section>
  );
}
