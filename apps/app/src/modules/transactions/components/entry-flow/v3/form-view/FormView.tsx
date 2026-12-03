"use client";

import * as React from "react";
import type {
  FlowAccount,
  FlowPreview,
} from "@indisoftpro/services/transactions";
import type {
  FlowId,
  FlowLine,
} from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@indisoftpro/ui/components/ui/combobox";
import {
  BuildingIcon,
  ChevronRightIcon,
  EyeIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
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
import { IndianStateCombobox } from "@/components/patterns/indian-state-combobox";
import { formatInr } from "../../indian-states";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import type { VoucherBlueprint } from "../blueprints/types";
import type { TaxRateOption } from "../../types";
import type { DocumentComputedOutput } from "@indisoftpro/services/transactions/document-engine";
import {
  getStockItemOptionState,
  getStockItemSelection,
} from "../paper/LineTable/stock-item-options";
import {
  AllocationEditorPopover,
  type CpcEntryContext,
} from "@/components/patterns/allocation-editor-popover";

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
  flowId: FlowId;
  defaultLedgerId: string;
  stockItems: InventoryMasters["stockItems"];
  stockItemsError?: string;
  onRetryStockItems?: () => void;
  onOpenCreateItem?: (initialName?: string, lineIndex?: number) => void;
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
  settlementMode?: "on_credit" | "paid_full" | "partly_paid";
  onSettlementModeChange?: (
    mode: "on_credit" | "paid_full" | "partly_paid",
  ) => void;
  settlementCashAccountId?: string;
  onSettlementCashAccountChange?: (accountId: string) => void;
  cashAccounts?: Array<{ id: string; name: string }>;
  amountPaid?: string;
  onAmountPaidChange?: (amt: string) => void;
  settlementLabel?: string;
  cpcContext?: CpcEntryContext | null;
  className?: string;
}

export function FormView({
  blueprint,
  voucherNumber: _voucherNumber,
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
  flowId,
  defaultLedgerId,
  stockItems,
  stockItemsError,
  onRetryStockItems,
  onOpenCreateItem,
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
  settlementMode,
  onSettlementModeChange,
  settlementCashAccountId,
  onSettlementCashAccountChange,
  cashAccounts = [],
  amountPaid = "0.00",
  onAmountPaidChange,
  settlementLabel = "Payment received now",
  cpcContext,
  className,
}: FormViewProps) {
  const [previewCollapsed, setPreviewCollapsed] = React.useState(false);
  const [showAccountingView, setShowAccountingView] = React.useState(false);
  const selectedParty = parties.find(
    (p) =>
      p.id === selectedPartyId ||
      (selectedPartyId === "walk-in" && p.name === "Walk-in / Cash Customer") ||
      (selectedPartyId === "owner" && p.name === "Owner / Proprietor"),
  );

  // Line item helpers
  const handleUpdateLine = (index: number, patch: Partial<FlowLine>) => {
    const updated = [...lines];
    const current = updated[index];
    if (!current) return;

    updated[index] = { ...current, ...patch };
    onLinesChange(updated);
  };

  const handleSelectStockItem = (
    index: number,
    item: InventoryMasters["stockItems"][number],
  ) => {
    const targetLine = lines[index];
    if (!targetLine || getStockItemOptionState(item, flowId).disabled) return;

    const selection = getStockItemSelection(
      item,
      flowId,
      targetLine,
      defaultLedgerId,
      taxRates,
    );
    handleUpdateLine(index, selection.line);
  };

  const handleAddLine = () => {
    const defaultTaxRate =
      taxRates.find((t) => t.rate === "18.00") ?? taxRates[0];
    // Generate keys on user actions so newly inserted draft lines remain distinct.
    const newLine: FlowLine = {
      key: `item-${crypto.randomUUID()}`,
      accountId: defaultLedgerId || "",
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
          key: `item-${crypto.randomUUID()}`,
          accountId: defaultLedgerId || "",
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
        "flex h-full w-full overflow-hidden bg-muted p-4 sm:p-6 gap-6",
        className,
      )}
    >
      {/* Left / Main Column: Shopify-Style Cards Form */}
      <div className="flex-1 overflow-y-auto space-y-6 max-w-4xl pr-1">
        {/* AI Suggested Banner with Undo and Accept */}
        {isAiSuggested && (
          <div className="flex items-center justify-between rounded-xl bg-info/10 p-3.5 text-xs text-info-foreground shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 items-center justify-center rounded-lg bg-info/10 text-info-foreground">
                <SparklesIcon className="size-4" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-xs text-info-foreground">
                  Suggested by AI — review
                </span>
                <span className="text-caption text-info-foreground">
                  Customer, items, and tax rates were filled from your
                  description.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {onAiUndo && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={onAiUndo}
                  className="h-7 text-caption text-info-foreground hover:text-info hover:bg-info/10"
                >
                  <UndoIcon className="size-3 mr-1" />
                  <span>Undo</span>
                </Button>
              )}
              {onAiAccept && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onAiAccept}
                  className="h-7 bg-info hover:bg-info/90 text-primary-foreground text-caption font-medium px-3 rounded-lg"
                >
                  Accept
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Smart Defaults: Repeat Previous Invoice Banner */}
        {lastVoucherPrompt && !isAiSuggested && (
          <div className="flex items-center justify-between rounded-xl bg-info/10 p-3 text-xs text-info-foreground shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="text-caption font-medium">
                Repeat items from previous invoice (
                {lastVoucherPrompt.voucherNumber}) for {selectedParty?.name}?
              </span>
            </div>
            {onApplyLastVoucher && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onApplyLastVoucher}
                className="h-7 text-caption font-semibold text-info-foreground border-info/30 bg-surface hover:bg-info/10"
              >
                Same as last time
              </Button>
            )}
          </div>
        )}

        {/* Card 1: Document Info & Customer Card (Step 1) */}
        <section
          aria-label="Document and Party Information"
          className="rounded-xl bg-surface p-5 shadow-2xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-info/10 text-info-foreground text-xs font-bold">
                1
              </span>
              <div className="flex flex-col">
                <h2 className="text-sm font-semibold text-foreground">
                  Who are you billing?
                </h2>
                <span className="text-caption text-muted-foreground">
                  Select customer or issue a walk-in cash invoice
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onOpenBusinessProfile && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="edit-business-profile"
                  onClick={onOpenBusinessProfile}
                  className="h-8 text-xs gap-1.5"
                >
                  <BuildingIcon className="size-3.5 text-muted-foreground" />
                  <span>Edit Profile</span>
                </Button>
              )}

              {/* Date input */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="invoice-date-input"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Invoice Date:
                </label>
                <DateField
                  id="invoice-date-input"
                  ariaLabel="Invoice date"
                  value={date}
                  onChange={onDateChange}
                  className="w-36"
                />
              </div>
            </div>
          </div>

          {/* Party Selection Block */}
          {blueprint.partyRole !== "none" && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  {blueprint.partyLabel}
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onSelectPartyId("walk-in")}
                    className="h-6 text-caption gap-1 text-info-foreground"
                  >
                    <UserIcon className="size-3" />
                    <span>Walk-in / Cash (B2C)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onSelectPartyId("owner")}
                    className="h-6 text-caption gap-1 text-info-foreground"
                  >
                    <BuildingIcon className="size-3" />
                    <span>Owner / Proprietor</span>
                  </Button>
                  {selectedParty && (
                    <span className="tabular-nums text-xs font-medium text-muted-foreground">
                      Balance: {formatInr(selectedParty.balance)}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Party selector */}
                <Combobox
                  items={parties}
                  value={selectedParty ?? null}
                  onValueChange={(party) => {
                    if (party) onSelectPartyId(party.id);
                  }}
                  itemToStringValue={(party) => party.id}
                  itemToStringLabel={(party) =>
                    `${party.name} ${party.gstin ?? ""}`.trim()
                  }
                >
                  <ComboboxButton
                    size="sm"
                    variant="outline"
                    aria-label={blueprint.partyLabel || "Customer"}
                    className="w-full"
                  >
                    {selectedParty?.name ??
                      (selectedPartyId === "walk-in"
                        ? "Walk-in / Cash Customer"
                        : selectedPartyId === "owner"
                          ? "Owner / Proprietor"
                          : `Select ${blueprint.partyLabel.toLowerCase()}...`)}
                  </ComboboxButton>
                  <ComboboxPopup className="w-80">
                    <ComboboxSearch
                      aria-label={`Search ${blueprint.partyLabel.toLowerCase()}`}
                      placeholder={`Search ${blueprint.partyLabel.toLowerCase()}…`}
                    />
                    <ComboboxEmpty>No matching parties found.</ComboboxEmpty>
                    <ComboboxList>
                      {(party) => (
                        <ComboboxItem
                          key={party.id}
                          value={party}
                          description={[
                            party.gstin,
                            `Balance: ${formatInr(party.balance)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {party.name}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxPopup>
                </Combobox>

                {/* Place of Supply selector with inline hint */}
                <div className="flex flex-col gap-1">
                  <div
                    data-testid="pos-select"
                    className="flex items-center gap-2"
                  >
                    <label className="text-xs font-medium text-muted-foreground shrink-0">
                      PoS:
                    </label>
                    <IndianStateCombobox
                      value={placeOfSupplyStateCode || companyStateCode}
                      onValueChange={(val) => {
                        if (val) onPlaceOfSupplyChange(val);
                      }}
                      placeholder="Place of Supply"
                      className="w-full"
                    />
                  </div>
                  <span className="text-caption text-muted-foreground">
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
            className="rounded-xl bg-surface p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-info/10 text-info-foreground text-xs font-bold">
                  2
                </span>
                <div className="flex flex-col">
                  <h3 className="text-sm font-semibold text-foreground">
                    What did you sell?
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    Choose from inventory/service catalog or enter item details
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    !placeOfSupplyStateCode ||
                    !companyStateCode ||
                    companyStateCode === placeOfSupplyStateCode
                      ? "info-light"
                      : "caution-light"
                  }
                >
                  {!placeOfSupplyStateCode ||
                  !companyStateCode ||
                  companyStateCode === placeOfSupplyStateCode
                    ? "Intra-state · CGST + SGST"
                    : "Inter-state · IGST"}
                </Badge>
                <span className="tabular-nums text-xs font-semibold text-foreground">
                  Taxable:{" "}
                  {formatInr(preview?.tax?.taxableValue ?? totalAmount)}
                </span>
              </div>
            </div>

            {/* Table */}
            <div className="mt-3 overflow-x-auto">
              <Table className="w-full text-xs text-left">
                <TableHeader>
                  <TableRow className="border-b border-border text-caption font-semibold text-muted-foreground">
                    <TableHead className="pb-2 w-8">#</TableHead>
                    <TableHead className="pb-2 min-w-[200px]">
                      Description
                    </TableHead>
                    <TableHead className="pb-2 w-20">Qty</TableHead>
                    <TableHead className="pb-2 w-24">Rate (₹)</TableHead>
                    <TableHead className="pb-2 w-24">Tax %</TableHead>
                    <TableHead className="pb-2 w-28 text-right">
                      Amount (₹)
                    </TableHead>
                    {cpcContext?.enabled && (
                      <TableHead className="pb-2 w-36 text-left">
                        Analysis
                      </TableHead>
                    )}
                    <TableHead className="pb-2 w-10 text-center"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border">
                  {lines.map((line, idx) => (
                    <TableRow
                      key={line.key || idx}
                      className="hover:bg-muted/50"
                    >
                      <TableCell className="py-2.5 text-muted-foreground font-medium">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Combobox
                          items={stockItems}
                          value={
                            stockItems.find(
                              (item) => item.id === line.stockItemId,
                            ) ?? null
                          }
                          inputValue={line.description}
                          onInputValueChange={(inputValue) => {
                            const matched = stockItems.find((item) => {
                              const query = inputValue.toLowerCase();
                              const matches =
                                item.name.toLowerCase() === query ||
                                `${item.name} ${item.hsnSac ?? ""}`
                                  .trim()
                                  .toLowerCase() === query;
                              return (
                                matches &&
                                !getStockItemOptionState(item, flowId).disabled
                              );
                            });
                            if (matched) {
                              handleSelectStockItem(idx, matched);
                            } else {
                              handleUpdateLine(idx, {
                                description: inputValue,
                                stockItemId: null,
                              });
                            }
                          }}
                          onValueChange={(item) => {
                            if (!item) return;
                            handleSelectStockItem(idx, item);
                          }}
                          itemToStringValue={(item) => item.id}
                          itemToStringLabel={(item) =>
                            `${item.name} ${item.hsnSac ?? ""}`.trim()
                          }
                        >
                          <ComboboxInput
                            aria-label="Item description"
                            placeholder="Search catalog or type item..."
                            className="w-full"
                          />
                          <ComboboxPopup className="w-96">
                            <ComboboxEmpty>
                              {stockItemsError ? (
                                <div
                                  className="flex flex-col items-center gap-2"
                                  role="alert"
                                >
                                  <span>{stockItemsError}</span>
                                  {onRetryStockItems && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      onClick={onRetryStockItems}
                                    >
                                      Retry
                                    </Button>
                                  )}
                                </div>
                              ) : stockItems.length === 0 ? (
                                <div
                                  className="flex flex-col items-center gap-2"
                                  role="status"
                                >
                                  <span>No items in the catalog</span>
                                  {onOpenCreateItem && (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      onClick={() => onOpenCreateItem("", idx)}
                                    >
                                      Add item
                                    </Button>
                                  )}
                                </div>
                              ) : (
                                "No matching catalog items."
                              )}
                            </ComboboxEmpty>
                            <ComboboxList>
                              {(item) => {
                                const state = getStockItemOptionState(
                                  item,
                                  flowId,
                                );
                                const rate =
                                  flowId === "sale" || flowId === "sale-return"
                                    ? item.standardSellingPrice
                                    : item.standardCost;
                                return (
                                  <ComboboxItem
                                    key={item.id}
                                    value={item}
                                    disabled={state.disabled}
                                    description={[
                                      item.itemType === "service"
                                        ? "Service"
                                        : "Goods",
                                      item.hsnSac ? `HSN ${item.hsnSac}` : null,
                                      `Rate: ₹${rate || "0.00"}`,
                                      `${item.gstRate}% GST`,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  >
                                    <span>{item.name}</span>
                                    {state.badge && (
                                      <Badge variant={state.badge.variant}>
                                        {state.badge.label}
                                      </Badge>
                                    )}
                                  </ComboboxItem>
                                );
                              }}
                            </ComboboxList>
                          </ComboboxPopup>
                        </Combobox>
                        {line.stockItemId &&
                          (() => {
                            const chosen = stockItems.find(
                              (item) => item.id === line.stockItemId,
                            );
                            if (!chosen?.hsnSac && !chosen?.gstRate)
                              return null;
                            return (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {chosen.hsnSac && (
                                  <Badge variant="outline">
                                    {chosen.itemType === "service"
                                      ? "SAC"
                                      : "HSN"}{" "}
                                    {chosen.hsnSac}
                                  </Badge>
                                )}
                                {chosen.gstRate !== null &&
                                  chosen.gstRate !== undefined && (
                                    <Badge variant="info-light">
                                      {chosen.gstRate}% GST
                                    </Badge>
                                  )}
                              </div>
                            );
                          })()}
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Input
                          type="number"
                          min="1"
                          step="1"
                          placeholder="Qty"
                          aria-label="Quantity"
                          value={line.quantity}
                          onChange={(e) =>
                            handleUpdateLine(idx, { quantity: e.target.value })
                          }
                          className="tabular-nums"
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
                          onChange={(e) =>
                            handleUpdateLine(idx, { rate: e.target.value })
                          }
                          className="tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="py-2.5 pr-2">
                        <Select
                          value={line.taxRateId ?? ""}
                          onValueChange={(val) =>
                            handleUpdateLine(idx, { taxRateId: val || null })
                          }
                        >
                          <SelectTrigger
                            data-testid="tax-rate-select"
                            aria-label="Tax rate"
                          >
                            <SelectValue placeholder="0%">
                              {(() => {
                                if (!line.taxRateId) return "0% (Nil)";
                                const matched = taxRates.find(
                                  (t) => t.id === line.taxRateId,
                                );
                                return matched
                                  ? `${matched.rate}% GST`
                                  : "0% (Nil)";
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
                      <TableCell className="py-2.5 pr-2 text-right tabular-nums font-semibold text-foreground">
                        {formatInr(
                          (
                            Number(line.quantity || 0) *
                              Number(line.rate || 0) -
                            Number(line.discount || 0)
                          ).toFixed(2),
                        )}
                      </TableCell>
                      {cpcContext?.enabled && (
                        <TableCell className="py-2.5 pr-2">
                          <AllocationEditorPopover
                            lineAmountPaise={Math.max(
                              0,
                              Math.round(
                                (Number(line.quantity || 0) *
                                  Number(line.rate || 0) -
                                  Number(line.discount || 0)) *
                                  100,
                              ),
                            )}
                            postingDate={cpcContext.postingDate}
                            costCategories={cpcContext.costCategories}
                            costCentres={cpcContext.costCentres}
                            profitCentres={cpcContext.profitCentres}
                            allowMultiCentreSplits={
                              cpcContext.settings?.allowMultiCentreSplits ??
                              true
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
                            onCreateProfitCentre={
                              cpcContext.onCreateProfitCentre
                            }
                          />
                        </TableCell>
                      )}
                      <TableCell className="py-2.5 text-center">
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          onClick={() => handleRemoveLine(idx)}
                          className="size-7 text-muted-foreground hover:text-destructive"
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
            <div className="mt-3 pt-2 border-t border-border">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddLine}
                className="h-8 text-xs gap-1.5 text-info-foreground hover:text-info"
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
          className="rounded-xl bg-surface p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-success/10 text-success-foreground text-xs font-bold">
                3
              </span>
              <div className="flex flex-col">
                <h3 className="text-xs font-semibold text-foreground">
                  Review &amp; Totals
                </h3>
                <span className="text-caption text-muted-foreground">
                  Verify GST calculation and finalize document
                </span>
              </div>
            </div>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => setShowAccountingView((prev) => !prev)}
              className="text-caption text-muted-foreground hover:text-foreground"
            >
              {showAccountingView
                ? "Hide accounting view"
                : "Show accounting view"}
            </Button>
          </div>

          {/* Optional Accounting View */}
          {showAccountingView && (
            <div className="mt-3 p-3 rounded-lg bg-muted border border-border text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold text-foreground border-b border-border/50 pb-1">
                <span>Accounting Ledger Postings (Double Entry)</span>
                <Badge variant="outline" className="text-caption">
                  Auto-balanced
                </Badge>
              </div>
              <div className="space-y-1 text-caption text-muted-foreground tabular-nums">
                <div className="flex justify-between">
                  <span>
                    Debit: {selectedParty?.name || "Cash / Sundry Debtors"}
                  </span>
                  <span className="font-medium text-foreground">
                    {formatInr(totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Credit: Sales Account</span>
                  <span className="font-medium text-foreground">
                    {formatInr(preview?.tax?.taxableValue ?? totalAmount)}
                  </span>
                </div>
                {preview?.tax?.cgst && Number(preview.tax.cgst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output CGST</span>
                    <span className="font-medium text-foreground">
                      {formatInr(preview.tax.cgst)}
                    </span>
                  </div>
                )}
                {preview?.tax?.sgst && Number(preview.tax.sgst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output SGST</span>
                    <span className="font-medium text-foreground">
                      {formatInr(preview.tax.sgst)}
                    </span>
                  </div>
                )}
                {preview?.tax?.igst && Number(preview.tax.igst) > 0 && (
                  <div className="flex justify-between">
                    <span>Credit: Output IGST</span>
                    <span className="font-medium text-foreground">
                      {formatInr(preview.tax.igst)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-col gap-2 max-w-sm ml-auto">
            <div className="flex items-center justify-between text-xs py-1 border-b border-border">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums font-medium text-foreground">
                {formatInr(
                  computedTotals?.subtotal ??
                    computedTotals?.taxableAmount ??
                    preview?.tax?.taxableValue ??
                    totalAmount,
                )}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs py-0.5 text-muted-foreground">
              <span>GST Tax (Estimated)</span>
              <span className="tabular-nums font-medium text-foreground">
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
            <div className="mt-2 flex items-center justify-between border-t-2 border-foreground pt-2 text-sm font-bold text-foreground">
              <span>Total Amount Due</span>
              <span className="tabular-nums text-base">
                {formatInr(
                  computedTotals?.grandTotal ?? preview?.total ?? totalAmount,
                )}
              </span>
            </div>

            {onSettlementModeChange && (
              <div className="mt-2 flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    {settlementLabel}
                  </span>
                  <Select
                    items={[
                      { value: "on_credit", label: "On credit" },
                      { value: "paid_full", label: "Paid in full" },
                      { value: "partly_paid", label: "Partly paid" },
                    ]}
                    value={settlementMode ?? "on_credit"}
                    onValueChange={(val) => {
                      if (
                        val === "on_credit" ||
                        val === "paid_full" ||
                        val === "partly_paid"
                      ) {
                        onSettlementModeChange(val);
                      }
                    }}
                  >
                    <SelectTrigger
                      className="h-8 w-36 text-xs"
                      aria-label={settlementLabel}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="on_credit">On credit</SelectItem>
                      <SelectItem value="paid_full">Paid in full</SelectItem>
                      <SelectItem value="partly_paid">Partly paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {settlementMode && settlementMode !== "on_credit" && (
                  <>
                    {cashAccounts.length > 0 &&
                      onSettlementCashAccountChange && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Account
                          </span>
                          <Select
                            items={cashAccounts.map((ca) => ({
                              value: ca.id,
                              label: ca.name,
                            }))}
                            value={
                              settlementCashAccountId ||
                              cashAccounts[0]?.id ||
                              ""
                            }
                            onValueChange={(val) => {
                              if (val) onSettlementCashAccountChange(val);
                            }}
                          >
                            <SelectTrigger
                              className="h-8 w-36 text-xs"
                              aria-label="Settlement account"
                            >
                              <SelectValue placeholder="Cash / Bank" />
                            </SelectTrigger>
                            <SelectContent>
                              {cashAccounts.map((ca) => (
                                <SelectItem key={ca.id} value={ca.id}>
                                  {ca.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    {settlementMode === "partly_paid" && onAmountPaidChange && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          Amount paid
                        </span>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={amountPaid}
                          onChange={(e) => onAmountPaidChange(e.target.value)}
                          className="h-8 w-36 text-right text-xs tabular-nums"
                          aria-label="Amount paid now"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Card 4: Notes & Terms Card */}
        <section
          aria-label="Notes and terms"
          className="rounded-xl bg-surface p-5 shadow-2xs"
        >
          <h3 className="text-xs font-semibold text-foreground pb-3 border-b border-border">
            Notes &amp; Terms
          </h3>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-foreground">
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
              <label className="text-xs font-medium text-foreground">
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
            "hidden 2xl:flex flex-col bg-surface rounded-xl shadow-2xs transition-transform duration-200 overflow-hidden shrink-0",
            previewCollapsed
              ? "w-12 items-center py-4"
              : "w-[440px] xl:w-[480px]",
          )}
        >
          {previewCollapsed ? (
            <div className="flex flex-col items-center gap-3">
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => setPreviewCollapsed(false)}
                className="size-8 text-muted-foreground hover:text-foreground"
                aria-label="Expand document preview"
              >
                <EyeIcon className="size-4" />
              </Button>
              <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground rotate-90 mt-8 whitespace-nowrap">
                Live Preview
              </span>
            </div>
          ) : (
            <>
              {/* Preview Header */}
              <div className="flex items-center justify-between border-b border-border p-3 shrink-0">
                <div className="flex items-center gap-2">
                  <EyeIcon className="size-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">
                    Live Document Preview
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {onSwitchToPaperView && (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={onSwitchToPaperView}
                      className="h-6 text-caption text-info-foreground hover:text-info"
                    >
                      Full Paper View →
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    onClick={() => setPreviewCollapsed(true)}
                    className="size-6 text-muted-foreground hover:text-foreground"
                    aria-label="Collapse preview"
                  >
                    <ChevronRightIcon className="size-3.5" />
                  </Button>
                </div>
              </div>

              {/* Scaled Preview Canvas */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 bg-muted/60 flex justify-center">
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
