"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount, FlowPreview } from "@coridawn/services/transactions";
import {
  emptyLine,
  lineAmount,
  resolveDefaultFlowLedger,
  type EntryFlow,
  type FlowLine,
} from "@coridawn/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  GripVerticalIcon,
  MoreHorizontalIcon,
  PasteIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Combobox,
  ComboboxActionRow,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSeparator,
} from "@coridawn/ui/components/ui/combobox";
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
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { formatInr } from "../indian-states";
import type {
  AiGhostSuggestion,
  InvoiceStyleConfig,
  TaxRateOption,
} from "../types";

export interface StockItemOption {
  id: string;
  name: string;
  hsnSac: string | null;
  baseUnit: string | null;
  sellingPrice?: string | null;
  purchasePrice?: string | null;
  taxRateId?: string | null;
}

export interface LineExtraMeta {
  hsnSac: string;
  unit: string;
  unitId?: string | null;
  conversionFactor?: string | null;
  discountMode: "amount" | "percent";
  discountPercent: string;
}

/**
 * Pure TSV / CSV spreadsheet paste parser.
 * Accepts columns: Description | Qty | Rate | Discount (opt) | GST% (opt)
 */
export function parseSpreadsheetLines(
  rawText: string,
  defaultAccountId: string,
  taxRates: TaxRateOption[],
  stockItems: StockItemOption[],
  existingCount = 0,
): { lines: FlowLine[]; meta: Record<string, LineExtraMeta> } {
  const rows = rawText
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r.length > 0);

  const lines: FlowLine[] = [];
  const meta: Record<string, LineExtraMeta> = {};

  rows.forEach((rowStr, idx) => {
    const cols = rowStr.includes("\t")
      ? rowStr.split("\t").map((c) => c.trim())
      : rowStr.split(",").map((c) => c.trim());

    if (
      idx === 0 &&
      cols[0] &&
      /^(item|description|particulars|product|name)$/i.test(cols[0])
    ) {
      return;
    }

    const desc = cols[0] || `Item ${existingCount + lines.length + 1}`;
    const rawQty = cols[1]?.replace(/[^0-9.-]/g, "") || "1";
    const rawRate = cols[2]?.replace(/[^0-9.-]/g, "") || "0.00";
    const rawDisc = cols[3]?.replace(/[^0-9.-]/g, "") || "0.00";
    const rawGst = cols[4]?.replace(/[^0-9.]/g, "") || "";

    let qtyDec: Decimal;
    let rateDec: Decimal;
    let discDec: Decimal;
    try {
      qtyDec = new Decimal(rawQty || "1");
      if (qtyDec.lte(0)) qtyDec = new Decimal(1);
    } catch {
      qtyDec = new Decimal(1);
    }
    try {
      rateDec = new Decimal(rawRate || "0");
      if (rateDec.isNegative()) rateDec = new Decimal(0);
    } catch {
      rateDec = new Decimal(0);
    }
    try {
      discDec = new Decimal(rawDisc || "0");
      if (discDec.isNegative()) discDec = new Decimal(0);
    } catch {
      discDec = new Decimal(0);
    }

    const matchedStock = stockItems.find(
      (s) => s.name.toLowerCase() === desc.toLowerCase(),
    );
    const matchedTax = rawGst
      ? taxRates.find((r) => Number(r.rate) === Number(rawGst))
      : (taxRates.find((r) => Number(r.rate) === 18) ?? taxRates[0]);

    const key = `line-${existingCount + lines.length + 1}-${idx}`;
    lines.push({
      key,
      accountId: defaultAccountId,
      description: matchedStock ? matchedStock.name : desc,
      quantity: qtyDec.toString(),
      rate: rateDec.toFixed(2),
      discount: discDec.toFixed(2),
      stockItemId: matchedStock?.id ?? null,
      taxRateId: matchedTax?.id ?? null,
    });
    meta[key] = {
      hsnSac: matchedStock?.hsnSac ?? "",
      unit: matchedStock?.baseUnit ?? "Nos",
      discountMode: "amount",
      discountPercent: "0",
    };
  });

  return { lines, meta };
}

export interface ItemsSectionProps {
  flow: EntryFlow;
  items: FlowLine[];
  onItemsChange: (next: FlowLine[]) => void;
  lineMeta: Record<string, LineExtraMeta>;
  onLineMetaChange: (next: Record<string, LineExtraMeta>) => void;
  journal: Array<{ accountId: string; debit: string; credit: string }>;
  onJournalChange: (
    next: Array<{ accountId: string; debit: string; credit: string }>,
  ) => void;
  amount?: string;
  onAmountChange?: (next: string) => void;
  inventoryMasters?: InventoryMasters;
  valueLedgers: FlowAccount[];
  accounts?: FlowAccount[];
  taxRates: TaxRateOption[];
  taxInclusive?: boolean;
  styleConfig: InvoiceStyleConfig;
  preview: FlowPreview | null;
  previewPending?: boolean;
  ghostSuggestion: AiGhostSuggestion | null;
  onAcceptGhostSuggestion: () => void;
  onDismissGhostSuggestion: () => void;
  onOpenAiDescribe?: () => void;
  defaultLedger?: string;
  stockItems?: StockItemOption[];
  onStockItemCreated?: (created: StockItemOption) => void;
  onStyleConfigChange?: (config: InvoiceStyleConfig) => void;
  onOpenAiDescribeModal?: () => void;
  onItemsMarkDirty?: () => void;
  onOpenCreateStockItem?: (created: unknown) => void;
}

export function ItemsSection({
  flow,
  items,
  onItemsChange,
  lineMeta,
  onLineMetaChange,
  journal: _journal,
  onJournalChange: _onJournalChange,
  amount: _amount,
  onAmountChange: _onAmountChange,
  inventoryMasters = { stockItems: [], godowns: [] },
  valueLedgers,
  taxRates,
  taxInclusive: _taxInclusive = false,
  styleConfig: _styleConfig,
  preview: _preview,
  previewPending: _previewPending,
  ghostSuggestion,
  onAcceptGhostSuggestion,
  onDismissGhostSuggestion,
  onOpenAiDescribe,
  onItemsMarkDirty,
}: ItemsSectionProps) {
  const [pasteModalOpen, setPasteModalOpen] = React.useState(false);
  const [pasteText, setPasteText] = React.useState("");
  const [draggedIdx, setDraggedIdx] = React.useState<number | null>(null);
  const [itemPickerIndex, setItemPickerIndex] = React.useState<number | null>(
    null,
  );

  // Quick item creation modal state
  const [createItemModalOpen, setCreateItemModalOpen] = React.useState(false);
  const [newItemName, setNewItemName] = React.useState("");
  const [newItemHsn, setNewItemHsn] = React.useState("");
  const [newItemRate, setNewItemRate] = React.useState("0.00");
  const [newItemTaxRateId, setNewItemTaxRateId] = React.useState<string>(
    taxRates[0]?.id ?? "",
  );

  const stockItemOptions: StockItemOption[] = React.useMemo(() => {
    return inventoryMasters.stockItems.map((s) => ({
      id: s.id,
      name: s.name,
      hsnSac: s.hsnSac,
      baseUnit: s.baseUnit,
    }));
  }, [inventoryMasters.stockItems]);

  const defaultAccountId = React.useMemo(
    () =>
      resolveDefaultFlowLedger(valueLedgers, flow.id) ||
      valueLedgers[0]?.id ||
      "",
    [valueLedgers, flow.id],
  );

  const defaultTaxRateId = React.useMemo(() => {
    const r18 = taxRates.find((r) => Number(r.rate) === 18);
    return r18?.id ?? taxRates[0]?.id ?? "";
  }, [taxRates]);

  // Ensure there is at least one row ready to type
  const effectiveLines = React.useMemo(() => {
    if (items.length > 0) return items;
    return [emptyLine(defaultAccountId, "line-init-1")];
  }, [items, defaultAccountId]);

  const handleUpdateLine = (index: number, patch: Partial<FlowLine>) => {
    const next = [...effectiveLines];
    const current = next[index] ?? emptyLine(defaultAccountId, `line-${index}`);
    next[index] = { ...current, ...patch };
    onItemsChange(next);
    onItemsMarkDirty?.();
  };

  const handleUpdateMeta = (key: string, patch: Partial<LineExtraMeta>) => {
    const current = lineMeta[key] ?? {
      hsnSac: "",
      unit: "Nos",
      discountMode: "amount",
      discountPercent: "0",
    };
    onLineMetaChange({
      ...lineMeta,
      [key]: { ...current, ...patch },
    });
    onItemsMarkDirty?.();
  };

  const handleAddLine = () => {
    const nextKey = `line-${effectiveLines.length + 1}-${crypto.randomUUID()}`;
    const next = [...effectiveLines, emptyLine(defaultAccountId, nextKey)];
    onItemsChange(next);
    onItemsMarkDirty?.();
  };

  const handleDeleteLine = (index: number) => {
    if (effectiveLines.length <= 1) {
      onItemsChange([
        emptyLine(defaultAccountId, `line-reset-${crypto.randomUUID()}`),
      ]);
    } else {
      const next = effectiveLines.filter((_, i) => i !== index);
      onItemsChange(next);
    }
    onItemsMarkDirty?.();
  };

  const handleSelectStockItem = (index: number, stockItem: StockItemOption) => {
    const line = effectiveLines[index];
    if (!line) return;

    const rate =
      flow.party === "supplier"
        ? (stockItem.purchasePrice ?? line.rate)
        : (stockItem.sellingPrice ?? line.rate);

    handleUpdateLine(index, {
      description: stockItem.name,
      stockItemId: stockItem.id,
      rate: rate || "0.00",
      taxRateId: stockItem.taxRateId ?? line.taxRateId ?? defaultTaxRateId,
    });

    handleUpdateMeta(line.key, {
      hsnSac: stockItem.hsnSac ?? "",
      unit: stockItem.baseUnit ?? "Nos",
    });
  };

  const handleApplyPaste = () => {
    if (!pasteText.trim()) return;
    const { lines: parsed, meta: parsedMeta } = parseSpreadsheetLines(
      pasteText,
      defaultAccountId,
      taxRates,
      stockItemOptions,
      items.length,
    );
    if (parsed.length > 0) {
      onItemsChange([
        ...items.filter((l) => l.description.trim().length > 0),
        ...parsed,
      ]);
      onLineMetaChange({ ...lineMeta, ...parsedMeta });
      onItemsMarkDirty?.();
    }
    setPasteText("");
    setPasteModalOpen(false);
  };

  const handleCreateInlineItem = () => {
    if (!newItemName.trim()) return;
    const next = [...effectiveLines];
    const key = `line-${crypto.randomUUID()}`;
    next.push({
      key,
      accountId: defaultAccountId,
      description: newItemName.trim(),
      quantity: "1",
      rate: newItemRate || "0.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: newItemTaxRateId || defaultTaxRateId,
    });
    onItemsChange(next);
    onLineMetaChange({
      ...lineMeta,
      [key]: {
        hsnSac: newItemHsn.trim(),
        unit: "Nos",
        discountMode: "amount",
        discountPercent: "0",
      },
    });
    setNewItemName("");
    setNewItemHsn("");
    setNewItemRate("0.00");
    setCreateItemModalOpen(false);
    onItemsMarkDirty?.();
  };

  return (
    <div className="py-6 border-b border-border/60">
      {/* 5-Column Line Table (Item, Qty, Rate, Tax, Amount) */}
      <div className="overflow-x-auto">
        <Table className="w-full text-xs">
          <TableHeader>
            <TableRow className="border-b border-border/60 hover:bg-transparent">
              <TableHead className="w-8 p-0 text-center text-xs text-muted-foreground/75 tabular-nums print:hidden">
                #
              </TableHead>
              <TableHead className="min-w-[200px] text-left font-normal text-muted-foreground">
                Item
              </TableHead>
              <TableHead className="w-24 text-right font-normal text-muted-foreground">
                Qty
              </TableHead>
              <TableHead className="w-28 text-right font-normal text-muted-foreground">
                Rate
              </TableHead>
              <TableHead className="w-24 text-center font-normal text-muted-foreground">
                Tax
              </TableHead>
              <TableHead className="w-28 text-right font-normal text-muted-foreground">
                Amount
              </TableHead>
              <TableHead className="w-12 p-0 text-right print:hidden" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {effectiveLines.map((line, idx) => {
              const meta = lineMeta[line.key] ?? {
                hsnSac: "",
                unit: "Nos",
                discountMode: "amount",
                discountPercent: "0",
              };
              const calcAmt = lineAmount(line);

              return (
                <TableRow
                  key={line.key}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedIdx === null || draggedIdx === idx) return;
                    const next = [...effectiveLines];
                    const [moved] = next.splice(draggedIdx, 1);
                    if (moved) next.splice(idx, 0, moved);
                    onItemsChange(next);
                    setDraggedIdx(null);
                    onItemsMarkDirty?.();
                  }}
                  className="group min-h-[44px] border-b border-border/40 hover:bg-muted/10 transition-colors"
                >
                  {/* Row index & drag handle */}
                  <TableCell className="relative w-8 p-0 text-center print:hidden">
                    <span className="inline-flex items-center justify-center text-xs text-muted-foreground/80 tabular-nums transition-opacity group-hover:opacity-0">
                      {idx + 1}
                    </span>
                    <span className="absolute inset-0 inline-flex items-center justify-center opacity-0 group-hover:opacity-60 cursor-grab transition-opacity">
                      <GripVerticalIcon
                        aria-hidden="true"
                        className="size-3.5 text-muted-foreground"
                      />
                    </span>
                  </TableCell>

                  {/* Col 1: Item Combobox / Description */}
                  <TableCell className="p-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <Combobox
                        open={itemPickerIndex === idx}
                        onOpenChange={(open) =>
                          setItemPickerIndex(open ? idx : null)
                        }
                        items={stockItemOptions}
                        value={
                          stockItemOptions.find(
                            (stockItem) => stockItem.id === line.stockItemId,
                          ) ?? null
                        }
                        inputValue={line.description}
                        onInputValueChange={(inputValue) => {
                          const query = inputValue.toLowerCase();
                          const matched = stockItemOptions.find(
                            (stockItem) =>
                              stockItem.name.toLowerCase() === query ||
                              `${stockItem.name} ${stockItem.hsnSac ?? ""}`
                                .trim()
                                .toLowerCase() === query,
                          );
                          if (matched) {
                            handleSelectStockItem(idx, matched);
                          } else {
                            handleUpdateLine(idx, {
                              description: inputValue,
                              stockItemId: null,
                            });
                          }
                        }}
                        onValueChange={(stockItem) => {
                          if (stockItem) handleSelectStockItem(idx, stockItem);
                        }}
                        itemToStringValue={(stockItem) => stockItem.id}
                        itemToStringLabel={(stockItem) =>
                          `${stockItem.name} ${stockItem.hsnSac ?? ""}`.trim()
                        }
                      >
                        <ComboboxInput
                          size="sm"
                          aria-label={`Item description for line ${idx + 1}`}
                          placeholder="Search or type an item…"
                        />
                        <ComboboxPopup align="start" className="w-80">
                          <ComboboxEmpty>
                            No matching items found.
                          </ComboboxEmpty>
                          <ComboboxList>
                            {(stockItem) => (
                              <ComboboxItem
                                key={stockItem.id}
                                value={stockItem}
                                description={[
                                  stockItem.hsnSac
                                    ? `HSN ${stockItem.hsnSac}`
                                    : null,
                                  `Rate: ${formatInr(stockItem.sellingPrice ?? "0")}`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              >
                                {stockItem.name}
                              </ComboboxItem>
                            )}
                          </ComboboxList>
                          <ComboboxSeparator />
                          <ComboboxActionRow
                            icon={<PlusIcon className="size-3.5" />}
                            onClick={() => {
                              setItemPickerIndex(null);
                              setNewItemName(line.description);
                              setCreateItemModalOpen(true);
                            }}
                          >
                            Create item in catalogue
                          </ComboboxActionRow>
                        </ComboboxPopup>
                      </Combobox>

                      {meta.hsnSac && (
                        <span className="text-caption tabular-nums text-muted-foreground/70">
                          HSN: {meta.hsnSac}
                        </span>
                      )}
                    </div>
                  </TableCell>

                  {/* Col 2: Quantity with inner unit suffix */}
                  <TableCell className="p-2 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Input
                        size="xs"
                        type="text"
                        value={line.quantity}
                        onChange={(e) =>
                          handleUpdateLine(idx, { quantity: e.target.value })
                        }
                        className="w-14 text-right tabular-nums"
                      />
                      {meta.unit && (
                        <span className="text-caption text-muted-foreground">
                          {meta.unit}
                        </span>
                      )}
                    </div>
                  </TableCell>

                  {/* Col 3: Rate */}
                  <TableCell className="p-2 text-right">
                    <Input
                      size="xs"
                      type="text"
                      value={line.rate}
                      onChange={(e) =>
                        handleUpdateLine(idx, { rate: e.target.value })
                      }
                      className="ml-auto w-20 text-right tabular-nums"
                    />
                  </TableCell>

                  {/* Col 4: Tax Rate Compact Select */}
                  <TableCell className="p-2 text-center">
                    <Select
                      items={taxRates.map((t) => ({
                        value: t.id,
                        label: t.label,
                      }))}
                      value={line.taxRateId ?? ""}
                      onValueChange={(val: string | null) =>
                        handleUpdateLine(idx, { taxRateId: val })
                      }
                    >
                      <SelectTrigger
                        size="xs"
                        className="mx-auto w-18 justify-center"
                      >
                        <SelectValue placeholder="Tax" />
                      </SelectTrigger>
                      <SelectContent>
                        {taxRates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>

                  {/* Col 5: Amount (Right aligned) */}
                  <TableCell className="p-2 text-right font-medium tabular-nums text-foreground">
                    {formatInr(calcAmt.toString())}
                  </TableCell>

                  {/* Actions: More popover & Delete */}
                  <TableCell className="w-12 p-0 text-right print:hidden">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity pr-2">
                      {/* More row options popover (HSN, unit, discount, ledger) */}
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              className="size-6 text-muted-foreground hover:text-foreground"
                              aria-label="More row options"
                            >
                              <MoreHorizontalIcon className="size-3.5" />
                            </Button>
                          }
                        />
                        <PopoverPopup
                          align="end"
                          className="w-64 p-3 shadow-md space-y-2 text-xs"
                        >
                          <div className="font-semibold text-foreground">
                            Row details
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`hsn-${line.key}`}>HSN / SAC</Label>
                            <Input
                              size="xs"
                              id={`hsn-${line.key}`}
                              value={meta.hsnSac}
                              onChange={(e) =>
                                handleUpdateMeta(line.key, {
                                  hsnSac: e.target.value,
                                })
                              }
                              placeholder="e.g. 998311"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor={`unit-${line.key}`}>
                              Unit of Measure
                            </Label>
                            <Input
                              size="xs"
                              id={`unit-${line.key}`}
                              value={meta.unit}
                              onChange={(e) =>
                                handleUpdateMeta(line.key, {
                                  unit: e.target.value,
                                })
                              }
                              placeholder="Nos, Kg, Box"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor={`disc-${line.key}`}>
                              Line Discount (₹)
                            </Label>
                            <Input
                              size="xs"
                              id={`disc-${line.key}`}
                              value={line.discount}
                              onChange={(e) =>
                                handleUpdateLine(idx, {
                                  discount: e.target.value,
                                })
                              }
                              placeholder="0.00"
                            />
                          </div>
                        </PopoverPopup>
                      </Popover>

                      {/* Delete row */}
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        onClick={() => handleDeleteLine(idx)}
                        className="size-6 text-muted-foreground hover:text-destructive"
                        aria-label="Delete line"
                      >
                        <TrashIcon className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}

            {/* AI Ghost Suggestion Row */}
            {ghostSuggestion && (
              <TableRow className="bg-primary/5 border-solid border-primary/30">
                <TableCell className="w-8 p-0 text-center">
                  <SparklesIcon className="size-3.5 text-primary mx-auto animate-pulse" />
                </TableCell>
                <TableCell
                  colSpan={4}
                  className="p-2 text-xs text-muted-foreground"
                >
                  <span className="font-medium text-foreground mr-2">
                    Suggested:
                  </span>
                  <span>{ghostSuggestion.description}</span>
                  <span className="mx-2">·</span>
                  <span>Qty: {ghostSuggestion.quantity}</span>
                  <span className="mx-2">·</span>
                  <span>Rate: {formatInr(ghostSuggestion.rate)}</span>
                </TableCell>
                <TableCell className="p-2 text-right print:hidden">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      onClick={onAcceptGhostSuggestion}
                      className="h-6 px-2 text-caption"
                    >
                      Tab to add
                    </Button>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={onDismissGhostSuggestion}
                      className="h-6 px-1.5 text-caption"
                    >
                      Dismiss
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Dashed "+ Add a Line" row and bottom action triggers */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 pt-2 print:hidden">
        <Button
          type="button"
          variant="secondary"
          onClick={handleAddLine}
          className="h-9 gap-1.5 border-solid border-border/80 text-xs font-medium text-muted-foreground hover:text-foreground hover:border-border"
        >
          <PlusIcon className="size-3.5" />
          <span>Add a line</span>
        </Button>

        <div className="flex items-center gap-3 text-xs">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setPasteModalOpen(true)}
            className="h-7 gap-1 text-caption text-muted-foreground hover:text-foreground"
          >
            <PasteIcon className="size-3" />
            <span>Paste from spreadsheet</span>
          </Button>

          {onOpenAiDescribe && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={onOpenAiDescribe}
              className="h-7 gap-1 text-caption text-primary hover:text-primary/80"
            >
              <SparklesIcon className="size-3" />
              <span>Describe with AI ✦</span>
            </Button>
          )}
        </div>
      </div>

      {/* Paste from Spreadsheet Dialog */}
      <Dialog open={pasteModalOpen} onOpenChange={setPasteModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Paste rows from spreadsheet</DialogTitle>
            <DialogDescription>
              Copy rows from Excel or Google Sheets (Description, Qty, Rate,
              Discount, GST%) and paste below.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <Textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Web design service	2	15000	0	18"
              className="h-36 tabular-nums text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPasteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!pasteText.trim()}
              onClick={handleApplyPaste}
            >
              Add rows to invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Catalog Item Creation Dialog */}
      <Dialog open={createItemModalOpen} onOpenChange={setCreateItemModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add item to catalogue</DialogTitle>
            <DialogDescription>
              Quickly create a new item master so it can be reused on future
              invoices.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="quick-item-name">Item description</Label>
              <Input
                id="quick-item-name"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Product or service name"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="quick-item-hsn">HSN / SAC</Label>
                <Input
                  id="quick-item-hsn"
                  value={newItemHsn}
                  onChange={(e) => setNewItemHsn(e.target.value)}
                  placeholder="e.g. 8544"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="quick-item-rate">Standard rate (₹)</Label>
                <Input
                  id="quick-item-rate"
                  value={newItemRate}
                  onChange={(e) => setNewItemRate(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="quick-item-tax">GST tax rate</Label>
              <Select
                items={taxRates.map((t) => ({ value: t.id, label: t.label }))}
                value={newItemTaxRateId}
                onValueChange={(val: string | null) =>
                  setNewItemTaxRateId(val ?? "")
                }
              >
                <SelectTrigger id="quick-item-tax" className="w-full text-xs">
                  <SelectValue placeholder="Select tax rate" />
                </SelectTrigger>
                <SelectContent>
                  {taxRates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCreateItemModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!newItemName.trim()}
              onClick={handleCreateInlineItem}
            >
              Create and select
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
