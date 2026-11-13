"use client";

import * as React from "react";
import type { FlowAccount, FlowPreview } from "@indisoftpro/services/transactions";
import { lineAmount, type FlowLine } from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  BuildingIcon,
  ChevronRightIcon,
  EyeIcon,
  FileTextIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
  ViewIcon,
  BookOpenIcon,
  CheckIcon,
  SparklesIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@indisoftpro/ui/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr, INDIAN_STATES } from "../../indian-states";
import type { VoucherBlueprint } from "../blueprints/types";
import type { TaxRateOption } from "../../types";
import type { DocumentComputedOutput } from "@indisoftpro/services/transactions/document-engine";

export interface FormViewProps {
  blueprint: VoucherBlueprint;
  voucherNumber: string;
  date: string;
  onDateChange: (date: string) => void;
  parties: FlowAccount[];
  selectedPartyId: string;
  onSelectPartyId: (id: string) => void;
  placeOfSupplyStateCode: string;
  onPlaceOfSupplyChange: (code: string) => void;
  companyStateCode: string;
  lines: FlowLine[];
  onLinesChange: (lines: FlowLine[]) => void;
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  notes: string;
  onNotesChange: (notes: string) => void;
  terms: string;
  onTermsChange: (terms: string) => void;
  preview: FlowPreview | null;
  computedTotals?: DocumentComputedOutput["totals"];
  totalAmount: string;
  paperPreview?: React.ReactNode;
  onSwitchToPaperView?: () => void;
  isAiSuggested?: boolean;
  onAiUndo?: () => void;
  onAiAccept?: () => void;
  lastVoucherPrompt?: {
    voucherNumber: string;
    items: Array<{
      description: string;
      quantity: string;
      unit: string;
      rate: string;
      discount: string;
      hsnSac: string;
      stockItemId: string | null;
      taxRateId: string | null;
    }>;
  } | null;
  onApplyLastVoucher?: () => void;
  onOpenBusinessProfile?: () => void;
  className?: string;
}

export function FormView({
  blueprint,
  voucherNumber,
  date,
  onDateChange,
  parties,
  selectedPartyId,
  onSelectPartyId,
  placeOfSupplyStateCode,
  onPlaceOfSupplyChange,
  companyStateCode,
  lines,
  onLinesChange,
  stockItems,
  taxRates,
  notes,
  onNotesChange,
  terms,
  onTermsChange,
  preview,
  computedTotals,
  totalAmount,
  paperPreview,
  onSwitchToPaperView,
  isAiSuggested,
  onAiUndo,
  onAiAccept,
  lastVoucherPrompt,
  onApplyLastVoucher,
  onOpenBusinessProfile,
  className,
}: FormViewProps) {
  const [previewCollapsed, setPreviewCollapsed] = React.useState(false);
  const [showAccountingView, setShowAccountingView] = React.useState(false);
  const selectedParty = parties.find((p) => p.id === selectedPartyId);

  // Line item helpers
  const handleUpdateLine = (index: number, patch: Partial<FlowLine>) => {
    const updated = [...lines];
    const current = updated[index];
    if (!current) return;

    updated[index] = { ...current, ...patch };
    onLinesChange(updated);
  };

  const handleAddLine = () => {
    const defaultTaxRate = taxRates.find((t) => t.rate === "18.00") ?? taxRates[0];
    const newLine: FlowLine = {
      key: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      accountId: selectedPartyId || "",
      description: "",
      quantity: "1",
      rate: "0.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: defaultTaxRate?.id ?? null,
    };
    onLinesChange([...lines, newLine]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) {
      onLinesChange([
        {
          key: `item-${Date.now()}`,
          accountId: selectedPartyId || "",
          description: "",
          quantity: "1",
          rate: "0.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ]);
      return;
    }
    onLinesChange(lines.filter((_, i) => i !== index));
  };

  return (
    <div
      data-form-view="true"
      className={cn(
        "flex h-full w-full overflow-hidden bg-slate-100 dark:bg-zinc-950 p-4 sm:p-6 gap-6",
        className,
      )}
    >
      {/* Left / Main Column: Shopify-Style Cards Form */}
      <div className="flex-1 overflow-y-auto space-y-6 max-w-4xl pr-1">
        {/* AI Suggested Banner with Undo and Accept */}
        {isAiSuggested && (
          <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/90 p-3.5 text-xs text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-400">
                <SparklesIcon className="size-4" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-xs text-indigo-900 dark:text-indigo-100">
                  Suggested by AI — review
                </span>
                <span className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                  Customer, items, and tax rates were filled from your description.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {onAiUndo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={onAiUndo}
                  className="h-7 text-[11px] text-indigo-700 hover:text-indigo-900 hover:bg-indigo-100 dark:text-indigo-300"
                >
                  <UndoIcon className="size-3 mr-1" />
                  <span>Undo</span>
                </Button>
              )}
              {onAiAccept && (
                <Button
                  type="button"
                  size="xs"
                  onClick={onAiAccept}
                  className="h-7 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium px-3 rounded-lg"
                >
                  Accept
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Smart Defaults: Repeat Previous Invoice Banner */}
        {lastVoucherPrompt && !isAiSuggested && (
          <div className="flex items-center justify-between rounded-xl border border-blue-200/90 bg-blue-50/60 p-3 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium">
                Repeat items from previous invoice ({lastVoucherPrompt.voucherNumber}) for {selectedParty?.name}?
              </span>
            </div>
            {onApplyLastVoucher && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onApplyLastVoucher}
                className="h-7 text-[11px] font-semibold text-blue-700 border-blue-300 bg-white hover:bg-blue-50 dark:bg-zinc-900 dark:border-blue-800 dark:text-blue-300"
              >
                Same as last time
              </Button>
            )}
          </div>
        )}

        {/* Card 1: Document Info & Customer Card (Step 1) */}
        <section
          aria-label="Document and Party Information"
          className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 dark:border-zinc-800 gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 text-xs font-bold">
                1
              </span>
              <div className="flex flex-col">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Who are you billing?
                </h2>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Select customer or issue a walk-in cash invoice
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onOpenBusinessProfile && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid="edit-business-profile"
                  onClick={onOpenBusinessProfile}
                  className="h-8 text-xs gap-1.5"
                >
                  <BuildingIcon className="size-3.5 text-zinc-500" />
                  <span>Edit Profile</span>
                </Button>
              )}

              {/* Date input */}
              <div className="flex items-center gap-2">
                <label htmlFor="invoice-date-input" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Invoice Date:
                </label>
                <Input
                  id="invoice-date-input"
                  aria-label="Invoice date"
                  type="date"
                  value={date}
                  onChange={(e) => onDateChange(e.target.value)}
                  className="h-8 w-36 text-xs tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Party Selection Block */}
          {blueprint.partyRole !== "none" && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  {blueprint.partyLabel}
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onSelectPartyId("")}
                    className="h-6 text-[11px] gap-1 text-blue-600 dark:text-blue-400"
                  >
                    <UserIcon className="size-3" />
                    <span>Walk-in / Cash (B2C)</span>
                  </Button>
                  {selectedParty && (
                    <span className="tabular-nums text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Balance: {formatInr(selectedParty.balance)}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Party selector */}
                <Select
                  value={selectedPartyId}
                  onValueChange={(val) => onSelectPartyId(val ?? "")}
                >
                  <SelectTrigger className="w-full h-9 text-xs" aria-label={blueprint.partyLabel || "Customer"}>
                    <SelectValue placeholder={`Select or search ${blueprint.partyLabel.toLowerCase()}...`}>
                      {selectedParty ? selectedParty.name : undefined}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Walk-in / Cash customer (B2C)</SelectItem>
                    {parties.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} {p.gstin ? `(${p.gstin})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Place of Supply selector with inline hint */}
                <div className="flex flex-col gap-1">
                  <div data-testid="pos-select" className="flex items-center gap-2">
                    <label className="text-xs font-medium text-zinc-500 shrink-0">PoS:</label>
                    <Select
                      value={placeOfSupplyStateCode || companyStateCode}
                      onValueChange={(val) => {
                        if (val) onPlaceOfSupplyChange(val);
                      }}
                    >
                      <SelectTrigger className="w-full h-9 text-xs" aria-label="Place of Supply">
                        <SelectValue placeholder="Place of Supply">
                          {(() => {
                            const code = placeOfSupplyStateCode || companyStateCode;
                            const matched = INDIAN_STATES.find((s) => s.code === code);
                            return matched ? `${matched.code} — ${matched.name}` : code;
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {INDIAN_STATES.map((s) => (
                          <SelectItem key={s.code} value={s.code}>
                            {s.code} - {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    This decides if GST splits into CGST+SGST or IGST.
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Card 2: Line Items Table Card (Step 2) */}
        {blueprint.hasItems && (
          <section
            aria-label="Line items"
            className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 text-xs font-bold">
                  2
                </span>
                <div className="flex flex-col">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    What did you sell?
                  </h3>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    Choose from inventory/service catalog or enter item details
                  </span>
                </div>
              </div>
              <span className="tabular-nums text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Taxable: {formatInr(preview?.tax?.taxableValue ?? totalAmount)}
              </span>
            </div>

            {/* Datalist for autocomplete */}
            <datalist id="stock-items-catalog">
              {stockItems.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} • {s.itemType === "service" ? "Service" : "Goods"} • {s.hsnSac ? `HSN ${s.hsnSac}` : ""} • ₹{s.standardSellingPrice || "0.00"} • {s.gstRate}% GST
                </option>
              ))}
            </datalist>

            {/* Table */}
            <div className="mt-3 overflow-x-auto">
              <Table className="w-full text-xs text-left">
                <TableHeader>
                  <TableRow className="border-b border-slate-100 text-[11px] font-semibold text-zinc-400 dark:border-zinc-800">
                    <TableHead className="pb-2 w-8">#</TableHead>
                    <TableHead className="pb-2 min-w-[200px]">Description</TableHead>
                    <TableHead className="pb-2 w-20">Qty</TableHead>
                    <TableHead className="pb-2 w-24">Rate (₹)</TableHead>
                    <TableHead className="pb-2 w-24">Tax %</TableHead>
                    <TableHead className="pb-2 w-28 text-right">Amount (₹)</TableHead>
                    <TableHead className="pb-2 w-10 text-center"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-slate-100 dark:divide-zinc-800/60">
                  {lines.map((line, idx) => (
                    <TableRow key={line.key || idx} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/30">
                      <TableCell className="py-2.5 text-zinc-400 font-medium">{idx + 1}</TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Input
                          type="text"
                          aria-label="Item description"
                          placeholder="Search catalog or type item..."
                          value={line.description}
                          list="stock-items-catalog"
                          onChange={(e) => {
                            const val = e.target.value;
                            const matched = stockItems.find(
                              (s) => s.name.toLowerCase() === val.toLowerCase(),
                            );
                            if (matched) {
                              let matchedTaxRateId = line.taxRateId;
                              if (matched.gstRate && taxRates.length > 0) {
                                const found = taxRates.find((t) => Number(t.rate) === Number(matched.gstRate));
                                if (found) matchedTaxRateId = found.id;
                              }
                              handleUpdateLine(idx, {
                                description: matched.name,
                                stockItemId: matched.id,
                                rate: matched.standardSellingPrice || line.rate || "0.00",
                                taxRateId: matchedTaxRateId,
                              });
                            } else {
                              handleUpdateLine(idx, { description: val });
                            }
                          }}
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Input
                          type="number"
                          min="1"
                          step="1"
                          placeholder="Qty"
                          aria-label="Quantity"
                          value={line.quantity}
                          onChange={(e) => handleUpdateLine(idx, { quantity: e.target.value })}
                          className="h-8 text-xs tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Rate"
                          aria-label="Rate"
                          value={line.rate}
                          onChange={(e) => handleUpdateLine(idx, { rate: e.target.value })}
                          className="h-8 text-xs tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Select
                          value={line.taxRateId ?? ""}
                          onValueChange={(val) => handleUpdateLine(idx, { taxRateId: val || null })}
                        >
                          <SelectTrigger
                            data-testid="tax-rate-select"
                            aria-label="Tax rate"
                            className="h-8 text-xs"
                          >
                            <SelectValue placeholder="0%">
                              {(() => {
                                if (!line.taxRateId) return "0% (Nil)";
                                const matched = taxRates.find((t) => t.id === line.taxRateId);
                                return matched ? `${matched.rate}% GST` : "0% (Nil)";
                              })()}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">0% (Nil)</SelectItem>
                            {taxRates.map((t) => (
                              <SelectItem key={t.id} value={t.id}>
                                {t.rate}%
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="py-2.5 pr-2 text-right tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                        {formatInr(
                          (
                            (Number(line.quantity || 0) * Number(line.rate || 0)) -
                            Number(line.discount || 0)
                          ).toFixed(2),
                        )}
                      </TableCell>
                      <TableCell className="py-2.5 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveLine(idx)}
                          className="size-7 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                          aria-label={`Remove row ${idx + 1}`}
                        >
                          <TrashIcon className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Fast Add Line button */}
            <div className="mt-3 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddLine}
                className="h-8 text-xs gap-1.5 text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                <PlusIcon className="size-3.5" />
                <span>Add Line Item</span>
              </Button>
            </div>
          </section>
        )}

        {/* Card 3: Charges, Taxes & Totals Card (Step 3) */}
        <section
          aria-label="Charges and taxes"
          className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 text-xs font-bold">
                3
              </span>
              <div className="flex flex-col">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Review &amp; Totals
                </h3>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                  Verify GST calculation and finalize document
                </span>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowAccountingView((prev) => !prev)}
              className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400"
            >
              {showAccountingView ? "Hide accounting view" : "Show accounting view"}
            </Button>
          </div>

          {/* Optional Accounting View */}
          {showAccountingView && (
            <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-zinc-850 border border-slate-200 dark:border-zinc-800 text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold text-foreground border-b border-border/50 pb-1">
                <span>Accounting Ledger Postings (Double Entry)</span>
                <Badge variant="outline" className="text-[10px]">Auto-balanced</Badge>
              </div>
              <div className="space-y-1 text-[11px] text-muted-foreground tabular-nums">
                <div className="flex justify-between">
                  <span>Debit: {selectedParty?.name || "Cash / Sundry Debtors"}</span>
                  <span className="font-medium text-foreground">₹{formatInr(totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Credit: Sales Account</span>
                  <span className="font-medium text-foreground">₹{formatInr(preview?.tax?.taxableValue ?? totalAmount)}</span>
                </div>
                {preview?.tax?.cgst && Number(preview.tax.cgst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output CGST</span>
                    <span className="font-medium text-foreground">₹{formatInr(preview.tax.cgst)}</span>
                  </div>
                )}
                {preview?.tax?.sgst && Number(preview.tax.sgst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output SGST</span>
                    <span className="font-medium text-foreground">₹{formatInr(preview.tax.sgst)}</span>
                  </div>
                )}
                {preview?.tax?.igst && Number(preview.tax.igst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output IGST</span>
                    <span className="font-medium text-foreground">₹{formatInr(preview.tax.igst)}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-col gap-2 max-w-sm ml-auto">
            <div className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-zinc-800/60">
              <span className="text-zinc-600 dark:text-zinc-400">Subtotal</span>
              <span className="tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                {formatInr(computedTotals?.subtotal ?? computedTotals?.taxableAmount ?? preview?.tax?.taxableValue ?? totalAmount)}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs py-0.5 text-zinc-600 dark:text-zinc-400">
              <span>GST Tax (Estimated)</span>
              <span className="tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                {formatInr(
                  computedTotals?.totalTax ??
                    (preview?.tax
                      ? (
                          parseFloat(preview.tax.cgst || "0") +
                          parseFloat(preview.tax.sgst || "0") +
                          parseFloat(preview.tax.igst || "0") +
                          parseFloat(preview.tax.cess || "0")
                        ).toFixed(2)
                      : "0.00"),
                )}
              </span>
            </div>

            {/* Final Amount Due */}
            <div className="mt-2 flex items-center justify-between border-t-2 border-slate-900 pt-2 text-sm font-bold text-zinc-900 dark:border-zinc-100 dark:text-zinc-100">
              <span>Total Amount Due</span>
              <span className="tabular-nums text-base">
                {formatInr(computedTotals?.grandTotal ?? preview?.total ?? totalAmount)}
              </span>
            </div>
          </div>
        </section>

        {/* Card 4: Notes & Terms Card */}
        <section
          aria-label="Notes and terms"
          className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
        >
          <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-3 border-b border-slate-100 dark:border-zinc-800">
            Notes &amp; Terms
          </h3>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Customer Notes
              </label>
              <Textarea
                placeholder="Notes visible to customer..."
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                rows={3}
                className="text-xs resize-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Terms &amp; Conditions
              </label>
              <Textarea
                placeholder="Terms and conditions..."
                value={terms}
                onChange={(e) => onTermsChange(e.target.value)}
                rows={3}
                className="text-xs resize-none"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Right Column: Collapsible Live Read-Only A4 Document Preview (2xl: >= 1536px wide displays only) */}
      {paperPreview && (
        <div
          className={cn(
            "hidden 2xl:flex flex-col border border-slate-200/90 bg-white rounded-xl shadow-2xs transition-all duration-200 dark:border-zinc-800 dark:bg-zinc-900/90 overflow-hidden shrink-0",
            previewCollapsed ? "w-12 items-center py-4" : "w-[440px] xl:w-[480px]",
          )}
        >
          {previewCollapsed ? (
            <div className="flex flex-col items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setPreviewCollapsed(false)}
                className="size-8 text-zinc-500 hover:text-zinc-900"
                aria-label="Expand document preview"
              >
                <ViewIcon className="size-4" />
              </Button>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 rotate-90 mt-8 whitespace-nowrap">
                Live Preview
              </span>
            </div>
          ) : (
            <>
              {/* Preview Header */}
              <div className="flex items-center justify-between border-b border-slate-100 p-3 dark:border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <EyeIcon className="size-3.5 text-zinc-500" />
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Live Document Preview
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {onSwitchToPaperView && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={onSwitchToPaperView}
                      className="h-6 text-[11px] text-blue-600 hover:text-blue-700"
                    >
                      Full Paper View →
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setPreviewCollapsed(true)}
                    className="size-6 text-zinc-400 hover:text-zinc-700"
                    aria-label="Collapse preview"
                  >
                    <ChevronRightIcon className="size-3.5" />
                  </Button>
                </div>
              </div>

              {/* Scaled Preview Canvas */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 bg-slate-100/60 dark:bg-zinc-950/60 flex justify-center">
                <div className="scale-[0.52] xl:scale-[0.56] origin-top shadow-md pointer-events-none select-none">
                  {paperPreview}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
