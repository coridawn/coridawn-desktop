"use client";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import type {
  FlowAccount,
  FlowPreview,
} from "@indisoftpro/services/transactions";
import type { SupplyCategory } from "../types";
import {
  dueDateFrom,
  type EntryFlow,
} from "@indisoftpro/services/transactions/flows";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  CheckIcon,
  ChevronDownIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  UserIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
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
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  formatInr,
  formatIsoToDdMmYyyy,
  formatStateLabel,
  INDIAN_STATES,
  parseNaturalDate,
  validateGstinChecksum,
} from "../indian-states";

export interface PartySectionProps {
  flow: EntryFlow;
  parties: FlowAccount[];
  partyAccountId: string;
  onSelectParty: (accountId: string) => void;
  onOpenCreateParty: (initialName?: string) => void;
  companyStateCode: string | null;
  placeOfSupplyStateCode: string;
  onPlaceOfSupplyChange: (stateCode: string) => void;
  billingAddress: string;
  onBillingAddressChange: (addr: string) => void;
  shippingAddress: string;
  onShippingAddressChange: (addr: string) => void;
  sameAsBilling: boolean;
  onSameAsBillingChange: (same: boolean) => void;
  date: string;
  onDateChange: (isoDate: string) => void;
  dueDate: string;
  onDueDateChange: (isoDate: string) => void;
  reference: string;
  onReferenceChange: (ref: string) => void;
  poNumber: string;
  onPoNumberChange: (po: string) => void;
  supplyCategory: SupplyCategory;
  onSupplyCategoryChange: (cat: SupplyCategory) => void;
  taxInclusive: boolean;
  onTaxInclusiveChange: (inc: boolean) => void;
  preview: FlowPreview | null;
  previewPending: boolean;
  amountPaidNow: string;
}

const CREDIT_TERM_CHIPS: readonly { label: string; days: number }[] = [
  { label: "On receipt", days: 0 },
  { label: "Net 7", days: 7 },
  { label: "Net 15", days: 15 },
  { label: "Net 30", days: 30 },
  { label: "Net 45", days: 45 },
] as const;

export function PartySection({
  flow,
  parties,
  partyAccountId,
  onSelectParty,
  onOpenCreateParty,
  companyStateCode,
  placeOfSupplyStateCode,
  onPlaceOfSupplyChange,
  billingAddress,
  onBillingAddressChange,
  shippingAddress,
  onShippingAddressChange,
  sameAsBilling,
  onSameAsBillingChange,
  date,
  onDateChange,
  dueDate,
  onDueDateChange,
  reference,
  onReferenceChange,
  poNumber,
  onPoNumberChange,
  supplyCategory,
  onSupplyCategoryChange,
  taxInclusive,
  onTaxInclusiveChange,
  preview,
  previewPending,
  amountPaidNow,
}: PartySectionProps) {
  const [partyPopoverOpen, setPartyPopoverOpen] = useState(false);
  const [partyQuery, setPartyQuery] = useState("");
  const [naturalDateText, setNaturalDateText] = useState(() =>
    formatIsoToDdMmYyyy(date),
  );
  const [dateHintError, setDateHintError] = useState<string | null>(null);

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === partyAccountId) ?? null,
    [parties, partyAccountId],
  );

  const filteredParties = useMemo(() => {
    const q = partyQuery.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        Boolean(p.gstin && p.gstin.toLowerCase().includes(q)),
    );
  }, [parties, partyQuery]);

  const partyGstinStatus = useMemo(() => {
    if (!selectedParty?.gstin) return null;
    return validateGstinChecksum(selectedParty.gstin);
  }, [selectedParty]);

  const effectiveSupplyState =
    placeOfSupplyStateCode ||
    selectedParty?.stateCode ||
    companyStateCode ||
    "27";

  const isIntraState =
    !companyStateCode ||
    !effectiveSupplyState ||
    companyStateCode === effectiveSupplyState;

  const totalAmount = useMemo(() => {
    try {
      return new Decimal(preview?.total || "0");
    } catch {
      return new Decimal(0);
    }
  }, [preview?.total]);

  const paidNowDec = useMemo(() => {
    try {
      const d = new Decimal(amountPaidNow || "0");
      return d.isNegative() ? new Decimal(0) : d;
    } catch {
      return new Decimal(0);
    }
  }, [amountPaidNow]);

  const amountDueDec = useMemo(() => {
    const rem = totalAmount.minus(paidNowDec);
    return rem.isNegative() ? new Decimal(0) : rem;
  }, [totalAmount, paidNowDec]);

  const handleNaturalDateBlur = () => {
    const parsed = parseNaturalDate(naturalDateText, date);
    if (!parsed) {
      setDateHintError(
        'Enter DD/MM/YYYY or shortcut ("t" today, "y" yesterday, "+7").',
      );
      return;
    }
    setDateHintError(null);
    onDateChange(parsed);
    setNaturalDateText(formatIsoToDdMmYyyy(parsed));
  };

  const applyCreditChip = (days: number) => {
    const computed = dueDateFrom(date, days);
    if (computed) {
      onDueDateChange(computed);
    } else if (days === 0) {
      onDueDateChange(date);
    }
  };

  const partyRoleNoun =
    flow.party === "customer"
      ? "customer"
      : flow.party === "supplier"
        ? "supplier"
        : "party";

  const billedHeading =
    flow.id === "sale" || flow.id === "sale-return"
      ? "Billed To"
      : flow.id === "purchase" || flow.id === "purchase-return"
        ? "Vendor / Supplier"
        : flow.id === "money-in"
          ? "Received From"
          : "Paid To";

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 5 cols: Billed To / Party Selector & Addresses */}
        {flow.party !== "none" && (
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
                {billedHeading}
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="voucher-no-print"
                onClick={() => onOpenCreateParty("")}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                <span>New {partyRoleNoun}</span>
              </Button>
            </div>

            {/* Searchable Party Combobox */}
            <div className="voucher-no-print">
              <Popover
                open={partyPopoverOpen}
                onOpenChange={setPartyPopoverOpen}
              >
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-between text-left font-normal"
                      aria-label={flow.prompt}
                    >
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <UserIcon
                          className="size-4 shrink-0 text-zinc-500"
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-zinc-900">
                          {selectedParty
                            ? selectedParty.name
                            : `+ Choose or create ${partyRoleNoun}`}
                        </span>
                      </span>
                      <ChevronDownIcon
                        className="size-4 shrink-0 text-zinc-500"
                        aria-hidden="true"
                      />
                    </Button>
                  }
                />
                <PopoverContent align="start" className="w-80 p-2">
                  <div className="flex flex-col gap-2">
                    <div className="relative flex items-center">
                      <SearchIcon
                        className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        value={partyQuery}
                        onChange={(e) => setPartyQuery(e.target.value)}
                        placeholder={`Search ${partyRoleNoun} by name or GSTIN…`}
                        className="pl-8"
                        autoFocus
                      />
                    </div>

                    <div className="max-h-56 overflow-y-auto divide-y divide-border/50">
                      {filteredParties.length === 0 ? (
                        <div className="py-4 text-center text-xs text-muted-foreground">
                          No matching {partyRoleNoun} found.
                        </div>
                      ) : (
                        filteredParties.map((p) => {
                          const isSelected = p.id === partyAccountId;
                          return (
                            <Button
                              key={p.id}
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                onSelectParty(p.id);
                                setPartyPopoverOpen(false);
                                setPartyQuery("");
                              }}
                              className="w-full justify-between text-left font-normal"
                            >
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <span className="font-medium text-foreground truncate">
                                  {p.name}
                                </span>
                                <span className="text-xs text-muted-foreground font-mono">
                                  {p.gstin ? `GSTIN: ${p.gstin}` : "Unregistered"}
                                  {p.stateCode ? ` · State ${p.stateCode}` : ""}
                                </span>
                              </div>
                              {isSelected && (
                                <CheckIcon
                                  className="size-4 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                              )}
                            </Button>
                          );
                        })
                      )}
                    </div>

                    <div className="border-t border-border pt-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start"
                        onClick={() => {
                          const prefill = partyQuery.trim();
                          setPartyPopoverOpen(false);
                          setPartyQuery("");
                          onOpenCreateParty(prefill);
                        }}
                      >
                        <PlusIcon className="size-3.5" aria-hidden="true" />
                        <span className="truncate">
                          {partyQuery.trim()
                            ? `Create "${partyQuery.trim()}" as new ${partyRoleNoun}`
                            : `Create new ${partyRoleNoun}`}
                        </span>
                      </Button>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {/* Selected Party Card on Sheet */}
            {selectedParty ? (
              <div className="flex flex-col gap-2 rounded-sm border border-zinc-200 bg-zinc-50/70 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-zinc-900">
                      {selectedParty.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedParty.gstin ? (
                        <Badge
                          variant={
                            partyGstinStatus?.valid
                              ? "success-light"
                              : "warning-light"
                          }
                        >
                          GSTIN: {selectedParty.gstin}
                        </Badge>
                      ) : (
                        <Badge variant="outline">Unregistered / Consumer</Badge>
                      )}
                      {selectedParty.stateCode && (
                        <Badge variant="info-light">
                          {formatStateLabel(selectedParty.stateCode)}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onSelectParty("")}
                    aria-label="Remove selected party"
                    className="voucher-no-print"
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex flex-col gap-1.5 pt-1">
                  <Label
                    htmlFor="party-billing-address"
                    className="text-xs text-zinc-600"
                  >
                    Billing address
                  </Label>
                  <Textarea
                    id="party-billing-address"
                    rows={2}
                    value={billingAddress}
                    onChange={(e) => {
                      onBillingAddressChange(e.target.value);
                      if (sameAsBilling) {
                        onShippingAddressChange(e.target.value);
                      }
                    }}
                    placeholder="Street, area, city, state and PIN code"
                    className="text-xs"
                  />
                </div>

                {(flow.id === "sale" || flow.id === "purchase") && (
                  <div className="flex flex-col gap-1.5 pt-1">
                    <div className="voucher-no-print flex items-center gap-2">
                      <Checkbox
                        id="same-as-billing-chk"
                        checked={sameAsBilling}
                        onCheckedChange={(checked) => {
                          const next = Boolean(checked);
                          onSameAsBillingChange(next);
                          if (next) {
                            onShippingAddressChange(billingAddress);
                          }
                        }}
                      />
                      <Label
                        htmlFor="same-as-billing-chk"
                        className="text-xs font-normal text-zinc-600 cursor-pointer"
                      >
                        Shipping address same as billing
                      </Label>
                    </div>

                    {!sameAsBilling && (
                      <div className="flex flex-col gap-1 pt-1">
                        <Label
                          htmlFor="party-shipping-address"
                          className="text-xs text-zinc-600"
                        >
                          Shipping / consignee address
                        </Label>
                        <Textarea
                          id="party-shipping-address"
                          rows={2}
                          value={shippingAddress}
                          onChange={(e) =>
                            onShippingAddressChange(e.target.value)
                          }
                          placeholder="Consignee name & delivery address"
                          className="text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-sm border border-dashed border-zinc-300 bg-zinc-50/40 p-3 text-xs text-zinc-500 flex flex-wrap items-center gap-1.5">
                <span>
                  Select a {partyRoleNoun} above or create a new one to
                  auto-fill GSTIN, state, and payment terms.
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenCreateParty("")}
                >
                  + New {partyRoleNoun}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Middle 4 cols: Issue Date, Due Date, Reference, Place of Supply */}
        <div
          className={`grid gap-3 sm:grid-cols-2 ${
            flow.party === "none" ? "lg:col-span-8" : "lg:col-span-4"
          }`}
        >
          {/* Issue Date (Natural Input + ISO picker) */}
          <div className="flex flex-col gap-1">
            <Label
              htmlFor="voucher-issue-date"
              className="text-xs font-medium text-zinc-600"
            >
              Date of Issue
            </Label>
            <Input
              id="voucher-issue-date"
              value={naturalDateText}
              onChange={(e) => setNaturalDateText(e.target.value)}
              onBlur={handleNaturalDateBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleNaturalDateBlur();
                }
              }}
              placeholder="DD/MM/YYYY or 't'"
              className="tabular-nums font-mono text-xs"
            />
            {dateHintError && (
              <span className="text-xs text-destructive">{dateHintError}</span>
            )}
          </div>

          {/* Due Date + Quick Chips */}
          {(flow.id === "sale" || flow.id === "purchase") && (
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="voucher-due-date"
                className="text-xs font-medium text-zinc-600"
              >
                Due Date
              </Label>
              <Input
                id="voucher-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => onDueDateChange(e.target.value)}
                className="tabular-nums font-mono text-xs"
              />
              <div className="voucher-no-print flex flex-wrap items-center gap-1 pt-0.5">
                {CREDIT_TERM_CHIPS.map((chip) => (
                  <Button
                    key={chip.label}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => applyCreditChip(chip.days)}
                  >
                    {chip.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Reference / Invoice # */}
          <div className="flex flex-col gap-1">
            <Label
              htmlFor="voucher-reference"
              className="text-xs font-medium text-zinc-600"
            >
              Reference / Bill #
            </Label>
            <Input
              id="voucher-reference"
              value={reference}
              onChange={(e) => onReferenceChange(e.target.value)}
              placeholder="e.g. REF-2026-09"
              className="text-xs"
            />
          </div>

          {/* PO Number */}
          {(flow.id === "sale" || flow.id === "purchase") && (
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="voucher-po-number"
                className="text-xs font-medium text-zinc-600"
              >
                PO / Order #
              </Label>
              <Input
                id="voucher-po-number"
                value={poNumber}
                onChange={(e) => onPoNumberChange(e.target.value)}
                placeholder="Optional PO #"
                className="text-xs"
              />
            </div>
          )}

          {/* Place of Supply & Supply Category (GST flows) */}
          {flow.hasItems && (
            <>
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="voucher-place-of-supply"
                  className="text-xs font-medium text-zinc-600"
                >
                  Place of Supply
                </Label>
                <Select
                  value={effectiveSupplyState}
                  onValueChange={(val) => {
                    if (val) onPlaceOfSupplyChange(val);
                  }}
                >
                  <SelectTrigger id="voucher-place-of-supply">
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map((st) => (
                      <SelectItem key={st.code} value={st.code}>
                        {st.code} — {st.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-zinc-500">
                  {isIntraState
                    ? "Intra-state (CGST + SGST)"
                    : "Inter-state (IGST)"}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="voucher-supply-category"
                  className="text-xs font-medium text-zinc-600"
                >
                  GST Supply Type
                </Label>
                <Select
                  value={supplyCategory}
                  onValueChange={(val) => {
                    if (val) onSupplyCategoryChange(val as SupplyCategory);
                  }}
                >
                  <SelectTrigger id="voucher-supply-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="B2B">B2B Regular</SelectItem>
                    <SelectItem value="B2CS">B2C Small (Unregistered)</SelectItem>
                    <SelectItem value="B2CL">B2C Large (&gt; ₹2.5L Inter)</SelectItem>
                    <SelectItem value="SEZ">SEZ Supply</SelectItem>
                    <SelectItem value="EXP">Export (Overseas)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>

        {/* Right 3 cols: Big Amount Due Callout + Tax Inclusive Toggle */}
        <div className="flex flex-col justify-between gap-3 rounded-sm border border-zinc-200 bg-zinc-50/90 p-4 lg:col-span-3 lg:items-end lg:text-right">
          <div className="flex flex-col gap-1 lg:items-end">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Amount Due (INR)
              </span>
              {previewPending && (
                <Badge variant="info-light">
                  <Loader2Icon
                    className="size-3 animate-spin"
                    aria-hidden="true"
                  />
                  updating…
                </Badge>
              )}
            </div>
            <div
              data-testid="sheet-amount-due"
              className="text-2xl font-bold tracking-tight text-zinc-900 tabular-nums"
            >
              {formatInr(amountDueDec.toFixed(2))}
            </div>
            {paidNowDec.greaterThan(0) && (
              <span className="text-xs text-zinc-600 tabular-nums">
                Total {formatInr(totalAmount.toFixed(2))} − Paid{" "}
                {formatInr(paidNowDec.toFixed(2))}
              </span>
            )}
          </div>

          {flow.hasItems && (
            <div className="voucher-no-print flex items-center gap-2 border-t border-zinc-200 pt-2.5">
              <Label
                htmlFor="tax-inclusive-switch"
                className="text-xs font-medium text-zinc-700 cursor-pointer"
              >
                Prices include GST
              </Label>
              <Switch
                id="tax-inclusive-switch"
                checked={taxInclusive}
                onCheckedChange={(checked) =>
                  onTaxInclusiveChange(Boolean(checked))
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
