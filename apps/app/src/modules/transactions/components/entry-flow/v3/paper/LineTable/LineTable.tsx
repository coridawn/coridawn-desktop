"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { Input } from "@indisoftpro/ui/components/ui/input";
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
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  DocumentDashedAddButton,
  InlineCurrencyInput,
  InlineNumberInput,
  InlineSelect,
  InlineTextField,
  type InlineSelectOption,
} from "@/components/voucher/inline-fields";
import { formatInr } from "../../../indian-states";
import type { TaxRateOption } from "../../../types";
import type { LineExtraMeta } from "../../../sections/items-section";
import { normalizeTemplateId } from "../../templates/registry";

export interface LineTableProps {
  lines: FlowLine[];
  onLinesChange: (lines: FlowLine[]) => void;
  lineMeta: Record<string, LineExtraMeta>;
  onLineMetaChange: (meta: Record<string, LineExtraMeta>) => void;
  stockItems: StockItemOption[];
  taxRates: TaxRateOption[];
  defaultLedgerId: string;
  defaultTaxRateId?: string | null;
  onOpenCreateItem?: (initialName?: string, lineIndex?: number) => void;
  fieldErrors?: Record<string, string>;
  templateId?: string;
  aiFilledLines?: boolean;
  className?: string;
}

interface HsnAiSuggestion {
  hsnSac: string;
  gstPercent: number;
  category: string;
}

function suggestHsnAndGstForDescription(desc: string): HsnAiSuggestion | null {
  const lower = desc.trim().toLowerCase();
  if (!lower || lower.length < 3) return null;

  if (/monitor|display|screen|tv|led\b|lcd\b/.test(lower)) {
    return { hsnSac: "8528", gstPercent: 18, category: "Monitors & Displays" };
  }
  if (/laptop|notebook|desktop|computer|macbook|pc\b|server|workstation/.test(lower)) {
    return { hsnSac: "8471", gstPercent: 18, category: "Computing Hardware" };
  }
  if (/printer|scanner|toner|cartridge/.test(lower)) {
    return { hsnSac: "8443", gstPercent: 18, category: "Printers & Peripherals" };
  }
  if (/keyboard|mouse|usb|cable|charger|adapter|dock|router|switch/.test(lower)) {
    return { hsnSac: "8517", gstPercent: 18, category: "IT Accessories" };
  }
  if (/consult|software|design|develop|retainer|audit|advisory|service|saas|support|maintenance|seo|marketing/.test(lower)) {
    return { hsnSac: "998314", gstPercent: 18, category: "IT & Business Services" };
  }
  if (/freight|shipping|delivery|courier|transport|logistics/.test(lower)) {
    return { hsnSac: "9965", gstPercent: 18, category: "Transport & Logistics" };
  }
  if (/furniture|chair|desk|table|cabinet/.test(lower)) {
    return { hsnSac: "9403", gstPercent: 18, category: "Office Furniture" };
  }
  if (/stationery|paper|register|notebook paper|book|envelope/.test(lower)) {
    return { hsnSac: "4820", gstPercent: 12, category: "Paper & Stationery" };
  }
  if (/garment|shirt|apparel|textile|fabric|cloth/.test(lower)) {
    return { hsnSac: "6205", gstPercent: 12, category: "Apparel & Textiles" };
  }
  return null;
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
  taxRates,
  defaultLedgerId,
  defaultTaxRateId,
  onOpenCreateItem,
  fieldErrors = {},
  templateId = "modern-gst-a4",
  aiFilledLines = false,
  className,
}: LineTableProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = canonicalTemplate === "thermal-pos-80mm";
  const isClassic = canonicalTemplate === "classic-tally-gst";
  const isMinimal = canonicalTemplate === "minimal-service-proforma";

  const [openCatalogIdx, setOpenCatalogIdx] = React.useState<number | null>(null);
  const [catalogSearch, setCatalogSearch] = React.useState("");

  const taxOptions: InlineSelectOption[] = React.useMemo(
    () =>
      taxRates.map((tr) => ({
        value: tr.id,
        label: tr.label || `${tr.rate}%`,
        hint: Number(tr.rate) === 0 ? "Exempt / Nil" : `GST ${tr.rate}%`,
      })),
    [taxRates],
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
      taxRateId: defaultTaxRateId ?? (taxRates[0]?.id ?? null),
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
          taxRateId: defaultTaxRateId ?? (taxRates[0]?.id ?? null),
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

    let matchedTaxRateId = targetLine.taxRateId;
    if (item.gstRate && taxRates.length > 0) {
      const parsedGst = Number(item.gstRate);
      const found = taxRates.find((t) => Number(t.rate) === parsedGst);
      if (found) matchedTaxRateId = found.id;
    }

    handleUpdateLine(index, {
      stockItemId: item.id,
      description: item.name,
      rate: item.standardSellingPrice || targetLine.rate || "0.00",
      accountId: item.incomeAccountId || defaultLedgerId,
      taxRateId: matchedTaxRateId,
    });

    handleUpdateMeta(targetLine.key, {
      hsnSac: item.hsnSac ?? "",
      unit: item.baseUnit ?? (item.itemType === "service" ? "Hrs" : "Nos"),
    });

    setOpenCatalogIdx(null);
    setCatalogSearch("");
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

  const totalQty = lines.reduce((acc, l) => acc + (Number(l.quantity) || 0), 0);

  // 1. 80mm Thermal POS Condensed 2-Line Rows
  if (isThermal) {
    return (
      <section
        data-testid="line-items-table"
        data-template-lines="thermal-pos-80mm"
        className={cn("flex flex-col gap-2 tabular-nums text-caption", className)}
      >
        <div className="flex items-center justify-between border-b border-solid border-paper-border pb-1 text-caption font-bold uppercase text-paper-muted">
          <span>Item (Qty × Rate)</span>
          <span>Amt</span>
        </div>

        <div className="divide-y divide-dashed divide-paper-border">
          {lines.map((line, idx) => {
            const meta = lineMeta[line.key] ?? { hsnSac: "", unit: "Nos" };
            const selectedTax = taxRates.find((t) => t.id === line.taxRateId);
            const lineTotal = computeLineAmount(line.quantity, line.rate, line.discount);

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
                    onChange={(val) => handleUpdateLine(idx, { description: val })}
                    valueClassName="font-semibold text-paper-foreground"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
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
                        onChange={(val) => handleUpdateLine(idx, { quantity: val })}
                        align="left"
                        valueClassName="tabular-nums text-caption"
                      />
                      <span className="whitespace-nowrap">{meta.unit || "Nos"} ×</span>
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
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <DocumentDashedAddButton
          label="+ Add Line"
          onClick={handleAddLine}
          className="h-9 text-caption"
        />
      </section>
    );
  }

  // 2. Modern FreshBooks A4 / Classic Tally Statutory GST / Minimal Service Proforma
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
            : "border-t-2 border-paper-foreground/80",
        )}
      >
        <Table data-testid="line-items-table-element" className="w-full border-collapse">
          <TableHeader>
            <TableRow
              className={cn(
                "hover:bg-transparent",
                isClassic
                  ? "border-b border-paper-foreground bg-paper-accent/70 divide-x divide-paper-foreground"
                  : "border-b border-paper-border",
              )}
            >
              <TableHead className="w-10 text-center text-th text-paper-muted">
                #
              </TableHead>
              <TableHead className="text-left text-th text-paper-muted">
                {isMinimal ? "Deliverable & Scope" : "Item & Description"}
              </TableHead>
              {!isMinimal && (
                <TableHead className="w-24 whitespace-nowrap text-left text-th text-paper-muted">
                  HSN / SAC
                </TableHead>
              )}
              <TableHead className="w-24 text-right text-th text-paper-muted">
                {isMinimal ? "Qty / Hrs" : "Qty"}
              </TableHead>
              <TableHead className="w-28 text-right text-th text-paper-muted">
                Rate
              </TableHead>
              <TableHead className="w-24 text-center text-th text-paper-muted">
                GST %
              </TableHead>
              <TableHead className="w-32 text-right text-th text-paper-muted">
                Amount
              </TableHead>
              <TableHead className="w-16 text-right text-th text-paper-muted voucher-no-print" />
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

              const selectedItem = stockItems.find((s) => s.id === line.stockItemId);
              const lineTotal = computeLineAmount(line.quantity, line.rate, line.discount);

              const hasRowError = Boolean(
                fieldErrors[`lines.${idx}.stockItemId`] ||
                  fieldErrors[`lines.${idx}.accountId`] ||
                  fieldErrors[`lines.${idx}.description`],
              );

              const hsnSuggestion =
                !meta.hsnSac && line.description
                  ? suggestHsnAndGstForDescription(line.description)
                  : null;

              const query = catalogSearch.toLowerCase().trim();
              const filteredItems = stockItems.filter((item) => {
                if (!query) return true;
                return (
                  item.name.toLowerCase().includes(query) ||
                  (item.hsnSac && item.hsnSac.toLowerCase().includes(query))
                );
              });

              return (
                <TableRow
                  key={line.key}
                  data-testid="line-row"
                  className={cn(
                    "group transition-colors hover:bg-paper-accent/50",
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
                  <TableCell className="align-top py-2.5 min-w-[220px]">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        {selectedItem ? (
                          <div className="flex flex-1 items-center justify-between gap-2 min-w-0">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {selectedItem.itemType === "stock" ? (
                                  <PackageIcon className="size-3.5 shrink-0 text-success-foreground" />
                                ) : (
                                  <FileTextIcon className="size-3.5 shrink-0 text-info-foreground" />
                                )}
                                <span className="truncate text-table font-semibold text-paper-foreground">
                                  {selectedItem.name}
                                </span>
                              </div>
                              <p className="mt-0.5 text-caption text-paper-muted">
                                {selectedItem.itemType === "stock"
                                  ? `${(() => {
                                      try {
                                        const d = new Decimal(selectedItem.currentStock ?? 0);
                                        return d.isInteger()
                                          ? d.toString()
                                          : d.toDecimalPlaces(2).toString();
                                      } catch {
                                        return "0";
                                      }
                                    })()} ${selectedItem.baseUnit || "Nos"} in stock`
                                  : "Service Item"}
                              </p>
                            </div>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => handleClearStockItem(idx)}
                              aria-label="Clear selected catalog item"
                              className="opacity-0 group-hover:opacity-100 text-paper-muted hover:text-paper-foreground voucher-no-print"
                            >
                              <XIcon className="size-3" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex flex-1 items-center gap-1.5 min-w-0">
                            <InlineTextField
                              id={`line-${idx}-desc`}
                              ariaLabel={`Line ${idx + 1} item or description`}
                              value={line.description}
                              placeholder="Select item or type description..."
                              onChange={(val) => handleUpdateLine(idx, { description: val })}
                              valueClassName="font-semibold text-table text-paper-foreground"
                              aiFilled={aiFilledLines && Boolean(line.description)}
                              invalid={hasRowError}
                            />

                            {/* Catalog Search Popover Trigger */}
                            <Popover
                              open={openCatalogIdx === idx}
                              onOpenChange={(open) => {
                                setOpenCatalogIdx(open ? idx : null);
                                if (!open) setCatalogSearch("");
                              }}
                            >
                              <PopoverTrigger
                                render={
                                  <Button
                                    type="button"
                                    id={`line-${idx}-item`}
                                    variant="ghost"
                                    size="icon-xs"
                                    aria-label="Browse item catalog"
                                    className="shrink-0 text-paper-muted hover:bg-paper-accent hover:text-paper-foreground voucher-no-print"
                                  />
                                }
                              >
                                <SearchIcon className="size-3.5" />
                              </PopoverTrigger>
                              <PopoverContent
                                align="start"
                                className="w-80 rounded-popover p-0 shadow-(--p-shadow-popover)"
                              >
                                <div className="border-b border-border p-2">
                                  <Input
                                    value={catalogSearch}
                                    onChange={(e) => setCatalogSearch(e.target.value)}
                                    placeholder="Search catalog by name or HSN..."
                                    size="xs"
                                    autoFocus
                                  />
                                </div>
                                <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                                  {filteredItems.map((item) => (
                                    <Button
                                      key={item.id}
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleSelectStockItem(idx, item)}
                                      className="h-auto w-full justify-between px-2.5 py-2 text-left"
                                    >
                                      <div className="min-w-0 flex-1 pr-2">
                                        <p className="truncate text-caption font-semibold text-foreground">
                                          {item.name}
                                        </p>
                                        <p className="text-caption text-muted-foreground tabular-nums">
                                          {item.hsnSac ? `HSN ${item.hsnSac}` : "No HSN"} ·{" "}
                                          {item.gstRate ? `${item.gstRate}% GST` : "Taxable"}
                                        </p>
                                      </div>
                                      <span className="shrink-0 font-medium tabular-nums text-caption text-foreground">
                                        {item.standardSellingPrice
                                          ? formatInr(item.standardSellingPrice)
                                          : "—"}
                                      </span>
                                    </Button>
                                  ))}
                                  {filteredItems.length === 0 && (
                                    <p className="px-3 py-3 text-center text-caption text-muted-foreground">
                                      No catalog items match &ldquo;{catalogSearch}&rdquo;
                                    </p>
                                  )}
                                </div>
                                {onOpenCreateItem && (
                                  <div className="border-t border-border p-1.5">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        setOpenCatalogIdx(null);
                                        onOpenCreateItem(
                                          catalogSearch || line.description,
                                          idx,
                                        );
                                      }}
                                      className="w-full justify-start gap-1.5 text-caption font-semibold text-info-foreground hover:bg-info-soft/60"
                                    >
                                      <PlusIcon className="size-3.5" />
                                      <span>
                                        {catalogSearch.trim()
                                          ? `Create "${catalogSearch.trim()}"`
                                          : "Create new item or service"}
                                      </span>
                                    </Button>
                                  </div>
                                )}
                              </PopoverContent>
                            </Popover>
                          </div>
                        )}
                      </div>

                      {/* Inline Polaris AI HSN + GST Suggestion Pill */}
                      {hsnSuggestion && (
                        <div className="pt-0.5 voucher-no-print">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              handleApplyAiHsnSuggestion(idx, line, hsnSuggestion)
                            }
                            className="h-6 gap-1 rounded-full border border-badge-ai-border bg-badge-ai px-2.5 text-badge font-medium text-badge-ai-foreground hover:bg-badge-ai/80"
                          >
                            <SparklesIcon className="size-3" />
                            <span>
                              AI Suggest: HSN {hsnSuggestion.hsnSac} · {hsnSuggestion.gstPercent}% GST
                            </span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </TableCell>

                  {/* 3. HSN / SAC */}
                  {!isMinimal && (
                    <TableCell className="align-top py-2.5">
                      <InlineTextField
                        ariaLabel={`Line ${idx + 1} HSN or SAC code`}
                        value={meta.hsnSac || ""}
                        placeholder="HSN"
                        onChange={(val) => handleUpdateMeta(line.key, { hsnSac: val })}
                        noWrap
                        showEditIcon={false}
                        valueClassName="tabular-nums text-caption tabular-nums text-paper-muted whitespace-nowrap"
                        inputClassName="tabular-nums"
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
                        onChange={(val) => handleUpdateLine(idx, { quantity: val })}
                        align="right"
                        fullWidth
                        valueClassName="text-table font-medium tabular-nums"
                        aiFilled={aiFilledLines}
                      />
                      <span className="px-2 text-caption text-paper-muted">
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
                      valueClassName="text-table font-medium tabular-nums"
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
                      onChange={(val: string) => handleUpdateLine(idx, { taxRateId: val || null })}
                      valueClassName="text-table font-medium tabular-nums justify-center"
                      popoverWidthClass="w-40"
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

                  {/* 8. Hover-Revealed Row Actions */}
                  <TableCell className="align-top py-2.5 text-right voucher-no-print">
                    <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleDuplicateLine(idx)}
                        aria-label={`Duplicate line ${idx + 1}`}
                        className="text-paper-muted hover:text-paper-foreground"
                      >
                        <CopyIcon className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleRemoveLine(idx)}
                        aria-label={`Delete line ${idx + 1}`}
                        className="text-paper-muted hover:text-destructive"
                      >
                        <TrashIcon className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}

            {/* Classic Tally Total Quantity Summary Row */}
            {isClassic && (
              <TableRow className="border-b border-paper-foreground bg-paper-accent/50 divide-x divide-paper-foreground hover:bg-paper-accent/50">
                <TableCell />
                <TableCell className="py-2 text-caption font-bold text-paper-foreground">
                  Total Quantity
                </TableCell>
                {!isMinimal && <TableCell />}
                <TableCell className="py-2 text-right text-table font-bold tabular-nums text-paper-foreground">
                  {totalQty}
                </TableCell>
                <TableCell />
                <TableCell />
                <TableCell />
                <TableCell className="voucher-no-print" />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* FreshBooks Dashed Full-Width Add Line Button */}
      <DocumentDashedAddButton
        id="add-line-button"
        label="+ Add a Line"
        onClick={handleAddLine}
      />
    </section>
  );
}
