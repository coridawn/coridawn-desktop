"use client";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import type {
  FlowAccount,
  FlowPreview,
} from "@indisoftpro/services/transactions";
import {
  emptyLine,
  lineAmount,
  type EntryFlow,
  type FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  CheckIcon,
  ChevronDownIcon,
  ColumnsIcon,
  CopyIcon,
  PackageIcon,
  PasteIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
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
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { formatInr } from "../indian-states";
import type {
  AiGhostSuggestion,
  InvoiceStyleConfig,
  TaxRateOption,
} from "../types";

type StockItemOption = InventoryMasters["stockItems"][number];

const STANDARD_UNITS = [
  "Nos",
  "Pcs",
  "Kg",
  "Gm",
  "Ltr",
  "Mtr",
  "Box",
  "Dozen",
  "Hrs",
] as const;

export interface LineExtraMeta {
  hsnSac: string;
  unit: string;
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

    // Skip header row if first row looks like "Description | Qty | Rate"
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
      : taxRates.find((r) => Number(r.rate) === 18) ?? taxRates[0];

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
  accounts: FlowAccount[];
  valueLedgers: FlowAccount[];
  defaultLedger: string;
  stockItems: StockItemOption[];
  onStockItemCreated?: (item: StockItemOption) => void;
  taxRates: TaxRateOption[];
  preview: FlowPreview | null;
  styleConfig: InvoiceStyleConfig;
  onStyleConfigChange: (next: InvoiceStyleConfig) => void;
  ghostSuggestion?: AiGhostSuggestion | null;
  onAcceptGhostSuggestion?: () => void;
  onDismissGhostSuggestion?: () => void;
  onRateGhostSuggestion?: (sentiment: "up" | "down") => void;
  onOpenAiDescribeModal?: () => void;
}

export function ItemsSection({
  flow,
  items,
  onItemsChange,
  lineMeta,
  onLineMetaChange,
  journal,
  onJournalChange,
  accounts,
  valueLedgers,
  defaultLedger,
  stockItems,
  onStockItemCreated,
  taxRates,
  preview,
  styleConfig,
  onStyleConfigChange,
  ghostSuggestion,
  onAcceptGhostSuggestion,
  onDismissGhostSuggestion,
  onOpenAiDescribeModal,
}: ItemsSectionProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [pasteDialogOpen, setPasteDialogOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [createItemOpen, setCreateItemOpen] = useState(false);
  const [createItemRowKey, setCreateItemRowKey] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState("");
  const [newItemHsn, setNewItemHsn] = useState("");
  const [newItemUnit, setNewItemUnit] = useState("Nos");
  const [newItemRate, setNewItemRate] = useState("0.00");
  const [draggedRowIndex, setDraggedRowIndex] = useState<number | null>(null);

  // Totals for pinned footer row
  const totals = useMemo(() => {
    let qtySum = new Decimal(0);
    let discSum = new Decimal(0);
    let taxableSum = new Decimal(0);
    for (const line of items) {
      try {
        qtySum = qtySum.plus(new Decimal(line.quantity || "0"));
      } catch {
        // ignore invalid input while typing
      }
      try {
        discSum = discSum.plus(new Decimal(line.discount || "0"));
      } catch {
        // ignore
      }
      try {
        taxableSum = taxableSum.plus(lineAmount(line));
      } catch {
        // ignore
      }
    }
    const taxSum = preview
      ? new Decimal(preview.tax.cgst || "0")
          .plus(preview.tax.sgst || "0")
          .plus(preview.tax.igst || "0")
          .plus(preview.tax.cess || "0")
      : new Decimal(0);
    const grand = preview
      ? new Decimal(preview.total || "0")
      : taxableSum.plus(taxSum);
    return {
      qty: qtySum.toFixed(2),
      discount: discSum.toFixed(2),
      taxable: taxableSum.toFixed(2),
      tax: taxSum.toFixed(2),
      grand: grand.toFixed(2),
    };
  }, [items, preview]);

  const hasUnverifiedSelection = useMemo(() => {
    return items.some((l) => {
      if (!l.taxRateId) return false;
      const r = taxRates.find((t) => t.id === l.taxRateId);
      return Boolean(r && (r.devPlaceholder || !r.verified));
    });
  }, [items, taxRates]);

  // If flow is `adjustment`, render the Journal Dr/Cr Grid
  if (flow.id === "adjustment") {
    const totalDebit = journal.reduce(
      (acc, r) => acc.plus(new Decimal(r.debit || "0")),
      new Decimal(0),
    );
    const totalCredit = journal.reduce(
      (acc, r) => acc.plus(new Decimal(r.credit || "0")),
      new Decimal(0),
    );
    const diff = totalDebit.minus(totalCredit).abs();
    const isBalanced = diff.isZero() && totalDebit.greaterThan(0);

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-600">
            Enter debit and credit lines. Total debits must equal total credits.
          </span>
          <Badge variant={isBalanced ? "success-light" : "warning-light"}>
            {isBalanced
              ? "Balanced (Dr = Cr ✓)"
              : `Difference: ${formatInr(diff.toFixed(2))}`}
          </Badge>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Ledger Account</TableHead>
              <TableHead className="w-40 text-right">Debit (₹)</TableHead>
              <TableHead className="w-40 text-right">Credit (₹)</TableHead>
              <TableHead className="w-14 text-right print:hidden">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {journal.map((row, idx) => (
              <TableRow key={`jrn-${idx}`}>
                <TableCell className="text-xs text-zinc-500 tabular-nums">
                  {idx + 1}
                </TableCell>
                <TableCell>
                  <Select
                    value={row.accountId}
                    onValueChange={(val) => {
                      if (!val) return;
                      const next = [...journal];
                      next[idx] = { ...row, accountId: val };
                      onJournalChange(next);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose account" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((acc) => (
                        <SelectItem key={acc.id} value={acc.id}>
                          {acc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Input
                    value={row.debit}
                    onChange={(e) => {
                      const next = [...journal];
                      next[idx] = {
                        ...row,
                        debit: e.target.value,
                        credit:
                          Number(e.target.value) > 0 ? "0.00" : row.credit,
                      };
                      onJournalChange(next);
                    }}
                    className="text-right font-mono text-xs tabular-nums"
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={row.credit}
                    onChange={(e) => {
                      const next = [...journal];
                      next[idx] = {
                        ...row,
                        credit: e.target.value,
                        debit: Number(e.target.value) > 0 ? "0.00" : row.debit,
                      };
                      onJournalChange(next);
                    }}
                    className="text-right font-mono text-xs tabular-nums"
                  />
                </TableCell>
                <TableCell className="text-right print:hidden">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={journal.length <= 2}
                    onClick={() =>
                      onJournalChange(journal.filter((_, i) => i !== idx))
                    }
                    aria-label={`Delete journal row ${idx + 1}`}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2} className="text-xs font-semibold">
                Total
              </TableCell>
              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                {formatInr(totalDebit.toFixed(2))}
              </TableCell>
              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                {formatInr(totalCredit.toFixed(2))}
              </TableCell>
              <TableCell className="print:hidden" />
            </TableRow>
          </TableFooter>
        </Table>

        <div className="voucher-no-print flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onJournalChange([
                ...journal,
                {
                  accountId: accounts[0]?.id ?? "",
                  debit: "0.00",
                  credit: "0.00",
                },
              ])
            }
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Add journal line</span>
          </Button>
        </div>
      </div>
    );
  }

  // Standard Invoice / Bill Spreadsheet Grid
  const getMeta = (key: string): LineExtraMeta =>
    lineMeta[key] ?? {
      hsnSac: "",
      unit: "Nos",
      discountMode: "amount",
      discountPercent: "0",
    };

  const updateLine = (index: number, patch: Partial<FlowLine>) => {
    const next = [...items];
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...patch };
    onItemsChange(next);
  };

  const updateMeta = (key: string, patch: Partial<LineExtraMeta>) => {
    const current = getMeta(key);
    onLineMetaChange({
      ...lineMeta,
      [key]: { ...current, ...patch },
    });
  };

  const addLineAt = (insertAfterIdx?: number) => {
    const newKey = `line-${items.length + 1}-${Math.floor(performance.now())}`;
    const created = emptyLine(defaultLedger, newKey);
    if (
      insertAfterIdx === undefined ||
      insertAfterIdx < 0 ||
      insertAfterIdx >= items.length - 1
    ) {
      onItemsChange([...items, created]);
    } else {
      const next = [...items];
      next.splice(insertAfterIdx + 1, 0, created);
      onItemsChange(next);
    }
  };

  const duplicateLine = (index: number) => {
    const source = items[index];
    if (!source) return;
    const newKey = `line-dup-${items.length + 1}-${Math.floor(performance.now())}`;
    const copy: FlowLine = { ...source, key: newKey };
    const next = [...items];
    next.splice(index + 1, 0, copy);
    onItemsChange(next);
    onLineMetaChange({
      ...lineMeta,
      [newKey]: { ...getMeta(source.key) },
    });
  };

  const removeLine = (index: number) => {
    if (items.length <= 1) {
      const resetKey = items[0]?.key ?? "line-1";
      onItemsChange([emptyLine(defaultLedger, resetKey)]);
      return;
    }
    const removedKey = items[index]?.key;
    onItemsChange(items.filter((_, i) => i !== index));
    if (removedKey) {
      setSelectedKeys((prev) => prev.filter((k) => k !== removedKey));
    }
  };

  const reorderLine = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length
    ) {
      return;
    }
    const next = [...items];
    const [moved] = next.splice(fromIndex, 1);
    if (moved) {
      next.splice(toIndex, 0, moved);
      onItemsChange(next);
    }
  };

  const focusCell = (rowIndex: number, colName: string) => {
    const el = document.querySelector<HTMLElement>(
      `[data-grid-cell="${rowIndex}:${colName}"]`,
    );
    el?.focus();
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    rowIndex: number,
    colName: string,
  ) => {
    if (e.altKey && e.key === "Enter") {
      e.preventDefault();
      addLineAt(rowIndex);
      setTimeout(() => focusCell(rowIndex + 1, "description"), 20);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      duplicateLine(rowIndex);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Backspace") {
      e.preventDefault();
      removeLine(rowIndex);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (rowIndex + 1 < items.length) {
        focusCell(rowIndex + 1, colName);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (rowIndex - 1 >= 0) {
        focusCell(rowIndex - 1, colName);
      }
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (rowIndex + 1 < items.length) {
        focusCell(rowIndex + 1, colName);
      } else {
        addLineAt(rowIndex);
        setTimeout(() => focusCell(rowIndex + 1, "description"), 20);
      }
    }
  };

  const handleApplySpreadsheetPaste = () => {
    const { lines: parsedLines, meta: parsedMeta } = parseSpreadsheetLines(
      pasteText,
      defaultLedger,
      taxRates,
      stockItems,
      items.length,
    );
    if (parsedLines.length === 0) {
      setPasteFeedback("No valid rows found in pasted text.");
      return;
    }
    const nonBlankExisting = items.filter(
      (l) => l.description.trim().length > 0 || Number(l.rate) > 0,
    );
    onItemsChange([...nonBlankExisting, ...parsedLines]);
    onLineMetaChange({ ...lineMeta, ...parsedMeta });
    setPasteFeedback(
      `Imported ${parsedLines.length} ${parsedLines.length === 1 ? "row" : "rows"} from spreadsheet.`,
    );
    setPasteText("");
    setPasteDialogOpen(false);
  };

  const handleBulkDelete = () => {
    const remaining = items.filter((l) => !selectedKeys.includes(l.key));
    onItemsChange(
      remaining.length > 0 ? remaining : [emptyLine(defaultLedger, "line-1")],
    );
    setSelectedKeys([]);
  };

  const handleBulkTaxRate = (taxRateId: string) => {
    onItemsChange(
      items.map((l) =>
        selectedKeys.includes(l.key) ? { ...l, taxRateId } : l,
      ),
    );
  };

  const handleCreateQuickItem = () => {
    if (!newItemName.trim()) return;
    const created: StockItemOption = {
      id: `local-item-${Math.floor(performance.now())}`,
      name: newItemName.trim(),
      baseUnit: newItemUnit,
      hsnSac: newItemHsn.trim() || null,
    };
    onStockItemCreated?.(created);
    if (createItemRowKey) {
      const idx = items.findIndex((l) => l.key === createItemRowKey);
      if (idx >= 0) {
        updateLine(idx, {
          stockItemId: created.id,
          description: created.name,
          rate: new Decimal(newItemRate || "0").toFixed(2),
        });
        updateMeta(createItemRowKey, {
          hsnSac: created.hsnSac ?? "",
          unit: created.baseUnit ?? "Nos",
        });
      }
    }
    setCreateItemOpen(false);
    setNewItemName("");
    setNewItemHsn("");
    setNewItemRate("0.00");
  };

  const allSelected =
    items.length > 0 && selectedKeys.length === items.length;

  return (
    <div className="flex flex-col gap-3">
      {/* Top Toolbar: Column Chooser, Paste, Ask AI, Unverified Rate Warning */}
      <div className="voucher-no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => addLineAt(items.length - 1)}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Add line</span>
            <Kbd className="hidden sm:inline-flex">Alt+N</Kbd>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPasteDialogOpen(true)}
          >
            <PasteIcon className="size-3.5" aria-hidden="true" />
            <span>Paste from spreadsheet</span>
          </Button>

          {onOpenAiDescribeModal && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenAiDescribeModal}
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              <span>Describe items with AI</span>
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {pasteFeedback && (
            <Badge variant="success-light">{pasteFeedback}</Badge>
          )}

          <Popover>
            <PopoverTrigger
              render={
                <Button type="button" variant="ghost" size="sm">
                  <ColumnsIcon className="size-3.5" aria-hidden="true" />
                  <span>Columns</span>
                </Button>
              }
            />
            <PopoverContent align="end" className="w-56 p-3">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Show / Hide Columns
                </span>
                {(
                  [
                    ["showDescriptionColumn", "Description"],
                    ["showHsnColumn", "HSN / SAC Code"],
                    ["showUnitColumn", "Unit (Nos/Kg)"],
                    ["showDiscountColumn", "Discount (₹ / %)"],
                    ["showTaxColumn", "GST Rate & Tax"],
                    ["showLedgerColumn", "Income / Expense Ledger"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span>{label}</span>
                    <Checkbox
                      checked={styleConfig[key]}
                      onCheckedChange={(c) =>
                        onStyleConfigChange({
                          ...styleConfig,
                          [key]: Boolean(c),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Multi-row Bulk Actions Bar */}
      {selectedKeys.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions for selected rows"
          className="voucher-no-print flex flex-wrap items-center justify-between gap-2 rounded-sm border border-zinc-300 bg-zinc-100 px-3 py-2 text-xs"
        >
          <span className="font-medium text-zinc-900">
            {selectedKeys.length} row{selectedKeys.length === 1 ? "" : "s"}{" "}
            selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              onValueChange={(val) => {
                if (typeof val === "string" && val) handleBulkTaxRate(val);
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Set GST rate…" />
              </SelectTrigger>
              <SelectContent>
                {taxRates.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.label} ({r.rate}%)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBulkDelete}
            >
              <TrashIcon className="size-3.5" aria-hidden="true" />
              <span>Delete selected</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedKeys([])}
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {hasUnverifiedSelection && (
        <div
          role="alert"
          className="voucher-no-print flex items-center gap-2 rounded-sm border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-800"
        >
          <TriangleAlertIcon
            className="size-4 shrink-0 text-zinc-700"
            aria-hidden="true"
          />
          <span>
            One or more selected tax rates are marked as unverified placeholders.
            Check with your accountant before statutory filing.
          </span>
        </div>
      )}

      {/* Spreadsheet Grid Table */}
      <div className="overflow-x-auto rounded-sm border border-zinc-200">
        <Table>
            <TableHeader>
              <TableRow className="bg-zinc-50/90">
                <TableHead className="w-8 print:hidden">
                  <Checkbox
                    aria-label="Select all line items"
                    checked={allSelected}
                    onCheckedChange={(c) => {
                      if (c) {
                        setSelectedKeys(items.map((l) => l.key));
                      } else {
                        setSelectedKeys([]);
                      }
                    }}
                  />
                </TableHead>
                <TableHead className="w-8 text-center">#</TableHead>
                <TableHead className="min-w-[170px]">Item / Service</TableHead>
                {styleConfig.showDescriptionColumn && (
                  <TableHead className="min-w-[160px]">Description</TableHead>
                )}
                {styleConfig.showHsnColumn && (
                  <TableHead className="w-28">HSN / SAC</TableHead>
                )}
                <TableHead className="w-24 text-right">Qty</TableHead>
                {styleConfig.showUnitColumn && (
                  <TableHead className="w-24">Unit</TableHead>
                )}
                <TableHead className="w-28 text-right">Rate (₹)</TableHead>
                {styleConfig.showDiscountColumn && (
                  <TableHead className="w-32 text-right">Discount</TableHead>
                )}
                <TableHead className="w-28 text-right">Taxable (₹)</TableHead>
                {styleConfig.showTaxColumn && (
                  <>
                    <TableHead className="w-36">GST Rate</TableHead>
                    <TableHead className="w-24 text-right">Tax (₹)</TableHead>
                  </>
                )}
                {styleConfig.showLedgerColumn && (
                  <TableHead className="w-40">Ledger</TableHead>
                )}
                <TableHead className="w-28 text-right">Total (₹)</TableHead>
                <TableHead className="w-16 text-right print:hidden">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
                {items.map((line, idx) => {
                  const meta = getMeta(line.key);
                  const previewLine = preview?.tax.lines[idx] ?? null;
                  const taxableDec = lineAmount(line);
                  const lineTaxDec = previewLine
                    ? new Decimal(previewLine.cgst || "0")
                        .plus(previewLine.sgst || "0")
                        .plus(previewLine.igst || "0")
                        .plus(previewLine.cess || "0")
                    : new Decimal(0);
                  const lineTotalDec = previewLine
                    ? new Decimal(previewLine.total || "0")
                    : taxableDec.plus(lineTaxDec);

                  return (
                    <SortableItemRow
                      key={line.key}
                      line={line}
                      index={idx}
                      meta={meta}
                      isDragging={draggedRowIndex === idx}
                      onDragStart={() => setDraggedRowIndex(idx)}
                      onDragEnd={() => setDraggedRowIndex(null)}
                      onDropOnRow={() => {
                        if (draggedRowIndex !== null) {
                          reorderLine(draggedRowIndex, idx);
                          setDraggedRowIndex(null);
                        }
                      }}
                      onMoveUp={() => reorderLine(idx, idx - 1)}
                      onMoveDown={() => reorderLine(idx, idx + 1)}
                      isSelected={selectedKeys.includes(line.key)}
                      onToggleSelect={(checked) => {
                        setSelectedKeys((prev) =>
                          checked
                            ? [...prev, line.key]
                            : prev.filter((k) => k !== line.key),
                        );
                      }}
                      stockItems={stockItems}
                      taxRates={taxRates}
                      valueLedgers={valueLedgers}
                      styleConfig={styleConfig}
                      taxableFormatted={taxableDec.toFixed(2)}
                      taxFormatted={lineTaxDec.toFixed(2)}
                      totalFormatted={lineTotalDec.toFixed(2)}
                      onUpdateLine={(patch) => updateLine(idx, patch)}
                      onUpdateMeta={(patch) => updateMeta(line.key, patch)}
                      onDuplicate={() => duplicateLine(idx)}
                      onRemove={() => removeLine(idx)}
                      onKeyDown={(e, col) => handleCellKeyDown(e, idx, col)}
                      onOpenCreateItem={(prefill) => {
                        setCreateItemRowKey(line.key);
                        setNewItemName(prefill);
                        setCreateItemOpen(true);
                      }}
                    />
                  );
                })}

                {/* AI Ghost Suggestion Row */}
                {ghostSuggestion && (
                  <TableRow className="voucher-no-print bg-zinc-50/70 italic text-zinc-500">
                    <TableCell />
                    <TableCell className="text-center">
                      <SparklesIcon
                        className="size-3.5 mx-auto"
                        aria-hidden="true"
                      />
                    </TableCell>
                    <TableCell colSpan={4}>
                      <div className="flex items-center gap-2 text-xs">
                        <Badge variant="ai-light">AI Suggestion</Badge>
                        <span className="font-medium text-zinc-700">
                          {ghostSuggestion.description}
                        </span>
                        <span>
                          ({ghostSuggestion.quantity} {ghostSuggestion.unit} × ₹
                          {ghostSuggestion.rate} · HSN {ghostSuggestion.hsnSac})
                        </span>
                      </div>
                    </TableCell>
                    <TableCell colSpan={6} className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={onAcceptGhostSuggestion}
                        >
                          Accept <Kbd>Tab</Kbd>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={onDismissGhostSuggestion}
                        >
                          Dismiss <Kbd>Esc</Kbd>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
            </TableBody>

            {/* Pinned Totals Row */}
            <TableFooter>
              <TableRow className="bg-zinc-50 font-semibold text-xs tabular-nums">
                <TableCell className="print:hidden" />
                <TableCell />
                <TableCell>
                  Total ({items.length} {items.length === 1 ? "line" : "lines"})
                </TableCell>
                {styleConfig.showDescriptionColumn && <TableCell />}
                {styleConfig.showHsnColumn && <TableCell />}
                <TableCell className="text-right font-mono">
                  {totals.qty}
                </TableCell>
                {styleConfig.showUnitColumn && <TableCell />}
                <TableCell />
                {styleConfig.showDiscountColumn && (
                  <TableCell className="text-right font-mono">
                    {formatInr(totals.discount)}
                  </TableCell>
                )}
                <TableCell className="text-right font-mono">
                  {formatInr(totals.taxable)}
                </TableCell>
                {styleConfig.showTaxColumn && (
                  <>
                    <TableCell />
                    <TableCell className="text-right font-mono">
                      {formatInr(totals.tax)}
                    </TableCell>
                  </>
                )}
                {styleConfig.showLedgerColumn && <TableCell />}
                <TableCell className="text-right font-mono">
                  {formatInr(totals.grand)}
                </TableCell>
                <TableCell className="print:hidden" />
              </TableRow>
            </TableFooter>
        </Table>
      </div>

      {/* FreshBooks-style Dashed "+ Add a Line" Row */}
      <Button
        type="button"
        variant="outline"
        onClick={() => addLineAt(items.length - 1)}
        className="voucher-no-print w-full justify-center gap-2 border-dashed"
      >
        <PlusIcon className="size-4" aria-hidden="true" />
        <span>+ Add a Line</span>
      </Button>

      {/* Paste from Spreadsheet Dialog */}
      <Dialog open={pasteDialogOpen} onOpenChange={setPasteDialogOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Paste Rows from Excel or Google Sheets</DialogTitle>
            <DialogDescription>
              Copy columns in order:{" "}
              <code>Description | Qty | Rate | Discount | GST%</code> and paste
              below.
            </DialogDescription>
          </DialogHeader>
          <div className="p-4 flex flex-col gap-2">
            <Textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={
                "Industrial Valve 2 inch\t10\t1450.00\t0\t18\nCopper Pipe 15mm\t25\t620.00\t50\t18"
              }
              className="font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPasteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleApplySpreadsheetPaste}
              disabled={!pasteText.trim()}
            >
              Import rows
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Inline Quick Create Item Dialog */}
      <Dialog open={createItemOpen} onOpenChange={setCreateItemOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create New Stock / Service Item</DialogTitle>
            <DialogDescription>
              Adds the item to this entry immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 p-4">
            <div className="grid gap-1">
              <Label htmlFor="quick-item-name" className="text-xs">
                Item / Service Name *
              </Label>
              <Input
                id="quick-item-name"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="e.g. Heavy Duty Bearing SKF-6205"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1">
                <Label htmlFor="quick-item-hsn" className="text-xs">
                  HSN / SAC
                </Label>
                <Input
                  id="quick-item-hsn"
                  value={newItemHsn}
                  onChange={(e) => setNewItemHsn(e.target.value)}
                  placeholder="8482"
                  className="font-mono text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="quick-item-unit" className="text-xs">
                  Base Unit
                </Label>
                <Select
                  value={newItemUnit}
                  onValueChange={(val) => {
                    if (val) setNewItemUnit(val);
                  }}
                >
                  <SelectTrigger id="quick-item-unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STANDARD_UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1">
                <Label htmlFor="quick-item-rate" className="text-xs">
                  Default Rate (₹)
                </Label>
                <Input
                  id="quick-item-rate"
                  value={newItemRate}
                  onChange={(e) => setNewItemRate(e.target.value)}
                  className="font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCreateItemOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleCreateQuickItem}
              disabled={!newItemName.trim()}
            >
              Create &amp; Select
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

interface SortableItemRowProps {
  line: FlowLine;
  index: number;
  meta: LineExtraMeta;
  isDragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropOnRow: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isSelected: boolean;
  onToggleSelect: (checked: boolean) => void;
  stockItems: StockItemOption[];
  taxRates: TaxRateOption[];
  valueLedgers: FlowAccount[];
  styleConfig: InvoiceStyleConfig;
  taxableFormatted: string;
  taxFormatted: string;
  totalFormatted: string;
  onUpdateLine: (patch: Partial<FlowLine>) => void;
  onUpdateMeta: (patch: Partial<LineExtraMeta>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>, col: string) => void;
  onOpenCreateItem: (prefill: string) => void;
}

function SortableItemRow({
  line,
  index,
  meta,
  isDragging,
  onDragStart,
  onDragEnd,
  onDropOnRow,
  onMoveUp,
  onMoveDown,
  isSelected,
  onToggleSelect,
  stockItems,
  taxRates,
  valueLedgers,
  styleConfig,
  taxableFormatted,
  taxFormatted,
  totalFormatted,
  onUpdateLine,
  onUpdateMeta,
  onDuplicate,
  onRemove,
  onKeyDown,
  onOpenCreateItem,
}: SortableItemRowProps) {
  const [itemPopoverOpen, setItemPopoverOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState("");

  const filteredStock = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        Boolean(s.hsnSac && s.hsnSac.toLowerCase().includes(q)),
    );
  }, [itemSearch, stockItems]);

  const selectedStock = useMemo(
    () => stockItems.find((s) => s.id === line.stockItemId) ?? null,
    [line.stockItemId, stockItems],
  );

  const selectedTaxRate = useMemo(
    () => taxRates.find((r) => r.id === line.taxRateId) ?? null,
    [line.taxRateId, taxRates],
  );

  const handleDiscountInput = (raw: string, mode: "amount" | "percent") => {
    if (mode === "amount") {
      onUpdateLine({ discount: raw });
      return;
    }
    onUpdateMeta({ discountPercent: raw });
    try {
      const pct = new Decimal(raw || "0");
      const gross = new Decimal(line.quantity || "0").times(
        new Decimal(line.rate || "0"),
      );
      const computedAmt = gross
        .times(pct)
        .dividedBy(100)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      onUpdateLine({ discount: computedAmt.toFixed(2) });
    } catch {
      // ignore partial input
    }
  };

  return (
    <TableRow
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDropOnRow}
      className={isDragging ? "align-top opacity-60" : "align-top"}
    >
      <TableCell className="print:hidden">
        <Checkbox
          aria-label={`Select row ${index + 1}`}
          checked={isSelected}
          onCheckedChange={(c) => onToggleSelect(Boolean(c))}
        />
      </TableCell>

      {/* Drag Handle & Row Number */}
      <TableCell className="text-center text-xs text-zinc-500 tabular-nums">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onKeyDown={(e) => {
            if (e.altKey && e.key === "ArrowUp") {
              e.preventDefault();
              onMoveUp();
            } else if (e.altKey && e.key === "ArrowDown") {
              e.preventDefault();
              onMoveDown();
            }
          }}
          aria-label={`Drag or press Alt+ArrowUp/Down to reorder row ${index + 1}`}
          className="cursor-grab"
        >
          {index + 1}
        </Button>
      </TableCell>

      {/* Item Combobox */}
      <TableCell>
        <Popover open={itemPopoverOpen} onOpenChange={setItemPopoverOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-between font-normal text-left"
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <PackageIcon
                    className="size-3.5 shrink-0 text-zinc-500"
                    aria-hidden="true"
                  />
                  <span className="truncate text-xs">
                    {selectedStock
                      ? selectedStock.name
                      : line.description || "Select or type item…"}
                  </span>
                </span>
                <ChevronDownIcon
                  className="size-3.5 shrink-0 text-zinc-500"
                  aria-hidden="true"
                />
              </Button>
            }
          />
          <PopoverContent align="start" className="w-72 p-2">
            <div className="flex flex-col gap-2">
              <div className="relative flex items-center">
                <SearchIcon
                  className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="Search stock item or HSN…"
                  className="pl-8 text-xs"
                  autoFocus
                />
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-border/50">
                {filteredStock.map((s) => (
                  <Button
                    key={s.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      onUpdateLine({
                        stockItemId: s.id,
                        description: s.name,
                      });
                      onUpdateMeta({
                        hsnSac: s.hsnSac ?? meta.hsnSac,
                        unit: s.baseUnit || meta.unit,
                      });
                      setItemPopoverOpen(false);
                      setItemSearch("");
                    }}
                    className="w-full justify-between text-left font-normal"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium truncate">{s.name}</span>
                      <span className="text-xs text-muted-foreground font-mono">
                        Unit: {s.baseUnit}
                        {s.hsnSac ? ` · HSN ${s.hsnSac}` : ""}
                      </span>
                    </div>
                    {s.id === line.stockItemId && (
                      <CheckIcon
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </Button>
                ))}
              </div>

              <div className="border-t border-border pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    const q = itemSearch.trim();
                    setItemPopoverOpen(false);
                    setItemSearch("");
                    onOpenCreateItem(q);
                  }}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  <span className="truncate">
                    {itemSearch.trim()
                      ? `+ Create "${itemSearch.trim()}"`
                      : "+ Create new item"}
                  </span>
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </TableCell>

      {/* Description */}
      {styleConfig.showDescriptionColumn && (
        <TableCell>
          <Input
            data-grid-cell={`${index}:description`}
            value={line.description}
            onChange={(e) => onUpdateLine({ description: e.target.value })}
            onKeyDown={(e) => onKeyDown(e, "description")}
            placeholder="Item or service description"
            className="text-xs"
          />
        </TableCell>
      )}

      {/* HSN / SAC */}
      {styleConfig.showHsnColumn && (
        <TableCell>
          <Input
            data-grid-cell={`${index}:hsn`}
            value={meta.hsnSac}
            onChange={(e) => onUpdateMeta({ hsnSac: e.target.value })}
            onKeyDown={(e) => onKeyDown(e, "hsn")}
            placeholder="HSN/SAC"
            className="font-mono text-xs tabular-nums"
          />
        </TableCell>
      )}

      {/* Quantity */}
      <TableCell>
        <Input
          data-grid-cell={`${index}:quantity`}
          value={line.quantity}
          onChange={(e) => onUpdateLine({ quantity: e.target.value })}
          onKeyDown={(e) => onKeyDown(e, "quantity")}
          className="text-right font-mono text-xs tabular-nums"
        />
      </TableCell>

      {/* Unit */}
      {styleConfig.showUnitColumn && (
        <TableCell>
          <Select
            value={meta.unit}
            onValueChange={(val) => {
              if (val) onUpdateMeta({ unit: val });
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STANDARD_UNITS.map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TableCell>
      )}

      {/* Rate */}
      <TableCell>
        <Input
          data-grid-cell={`${index}:rate`}
          value={line.rate}
          onChange={(e) => onUpdateLine({ rate: e.target.value })}
          onKeyDown={(e) => onKeyDown(e, "rate")}
          className="text-right font-mono text-xs tabular-nums"
        />
      </TableCell>

      {/* Discount (₹ or % toggle) */}
      {styleConfig.showDiscountColumn && (
        <TableCell>
          <div className="flex items-center gap-1">
            <Input
              data-grid-cell={`${index}:discount`}
              value={
                meta.discountMode === "percent"
                  ? meta.discountPercent
                  : line.discount
              }
              onChange={(e) =>
                handleDiscountInput(e.target.value, meta.discountMode)
              }
              onKeyDown={(e) => onKeyDown(e, "discount")}
              className="text-right font-mono text-xs tabular-nums"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const nextMode =
                  meta.discountMode === "amount" ? "percent" : "amount";
                onUpdateMeta({ discountMode: nextMode });
              }}
              title="Toggle discount between ₹ and %"
              className="print:hidden"
            >
              {meta.discountMode === "percent" ? "%" : "₹"}
            </Button>
          </div>
        </TableCell>
      )}

      {/* Taxable Value */}
      <TableCell className="text-right font-mono text-xs tabular-nums pt-3">
        {formatInr(taxableFormatted)}
      </TableCell>

      {/* GST Rate & Tax Amount */}
      {styleConfig.showTaxColumn && (
        <>
          <TableCell>
            <div className="flex flex-col gap-1">
              <Select
                value={line.taxRateId ?? "none"}
                onValueChange={(val) =>
                  onUpdateLine({
                    taxRateId: val === "none" ? null : val,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="No tax" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No GST (0%)</SelectItem>
                  {taxRates.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label} ({r.rate}%)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTaxRate &&
                (selectedTaxRate.devPlaceholder ||
                  !selectedTaxRate.verified) && (
                  <Badge variant="warning-light" className="print:hidden">
                    Unverified
                  </Badge>
                )}
            </div>
          </TableCell>
          <TableCell className="text-right font-mono text-xs tabular-nums pt-3">
            {formatInr(taxFormatted)}
          </TableCell>
        </>
      )}

      {/* Optional Ledger Column */}
      {styleConfig.showLedgerColumn && (
        <TableCell>
          <Select
            value={line.accountId}
            onValueChange={(val) => {
              if (val) onUpdateLine({ accountId: val });
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {valueLedgers.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TableCell>
      )}

      {/* Line Total */}
      <TableCell className="text-right font-mono text-xs font-semibold tabular-nums pt-3">
        {formatInr(totalFormatted)}
      </TableCell>

      {/* Row Actions */}
      <TableCell className="text-right print:hidden">
        <div className="flex items-center justify-end gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDuplicate}
            aria-label={`Duplicate row ${index + 1}`}
            title="Duplicate line (Ctrl+D)"
          >
            <CopyIcon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemove}
            aria-label={`Remove row ${index + 1}`}
            title="Delete line (Ctrl+Backspace)"
          >
            <TrashIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
