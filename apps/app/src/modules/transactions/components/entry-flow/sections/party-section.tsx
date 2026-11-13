"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckIcon,
  ChevronDownIcon,
  PlusIcon,
  SearchIcon,
  UserIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { DatePicker } from "../date-picker";
import { formatInr, formatStateLabel, INDIAN_STATES } from "../indian-states";
import type { SupplyCategory } from "../types";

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
  poNumber?: string;
  onPoNumberChange?: (po: string) => void;
  amountDue?: string;
  supplyCategory?: SupplyCategory;
  onSupplyCategoryChange?: (cat: SupplyCategory) => void;
  pricesIncludeGst?: boolean;
  onPricesIncludeGstChange?: (inc: boolean) => void;
  taxInclusive?: boolean;
  onTaxInclusiveChange?: (inc: boolean) => void;
  preview?: import("@indisoftpro/services/transactions").FlowPreview | null;
  previewPending?: boolean;
  paidNowEnabled?: boolean;
  amountPaidNow?: string;
}

/**
 * PartySection — FreshBooks-grade details block on the A4 sheet.
 * 4-column grid: Billed to | Issued Date | Due Date | Amount Due (large callout).
 * Features progressive disclosure chips for PO/Ref/Shipping and derived supply state.
 */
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
  sameAsBilling: _sameAsBilling,
  onSameAsBillingChange: _onSameAsBillingChange,
  date,
  onDateChange,
  dueDate,
  onDueDateChange,
  reference,
  onReferenceChange,
  poNumber = "",
  onPoNumberChange,
  amountDue = "0.00",
}: PartySectionProps) {
  const [comboboxOpen, setComboboxOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  // Progressive disclosure chips state
  const [showReference, setShowReference] = React.useState(() => Boolean(reference));
  const [showPoNumber, setShowPoNumber] = React.useState(() => Boolean(poNumber));
  const [showShipping, setShowShipping] = React.useState(() => Boolean(shippingAddress));
  const [showChangeSupply, setShowChangeSupply] = React.useState(false);

  const selectedParty = React.useMemo(
    () => parties.find((p) => p.id === partyAccountId) ?? null,
    [parties, partyAccountId],
  );

  const filteredParties = React.useMemo(() => {
    if (!searchQuery.trim()) return parties.slice(0, 8);
    const q = searchQuery.toLowerCase();
    return parties
      .filter((p) => p.name.toLowerCase().includes(q) || (p.gstin && p.gstin.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [parties, searchQuery]);

  // Derived supply relationship
  const isInterState = Boolean(
    companyStateCode && placeOfSupplyStateCode && companyStateCode !== placeOfSupplyStateCode,
  );
  const supplyTypeLabel = isInterState ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)";
  const partyRoleLabel = flow.party === "supplier" ? "Supplier" : "Client";

  return (
    <div className="py-6 border-b border-border/60 text-xs">
      {/* 4-column grid: Billed to | Issued | Due | Amount Due */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {/* Col 1: Billed To / Party Combobox */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {flow.party === "supplier" ? "Billed From" : "Billed To"}
          </span>

          {selectedParty ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-semibold text-foreground truncate">
                  {selectedParty.name}
                </span>
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => setComboboxOpen(true)}
                  className="h-auto p-0 text-[11px] font-normal text-muted-foreground hover:text-foreground print:hidden"
                >
                  Change
                </Button>
              </div>

              {selectedParty.gstin && (
                <span className="text-[11px] font-mono text-muted-foreground">
                  GSTIN: {selectedParty.gstin}
                </span>
              )}

              {billingAddress ? (
                <p className="line-clamp-2 text-[11px] text-muted-foreground leading-tight">
                  {billingAddress}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => onBillingAddressChange(billingAddress || " ")}
                  className="h-auto p-0 justify-start text-[11px] font-normal text-muted-foreground hover:text-foreground print:hidden"
                >
                  ＋ Add address
                </Button>
              )}
            </div>
          ) : (
            <Popover open={comboboxOpen} onOpenChange={setComboboxOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 w-full justify-between px-2.5 text-xs text-muted-foreground hover:text-foreground font-normal rounded-md border-border/80"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <UserIcon className="size-3.5 shrink-0" />
                      <span>Choose {partyRoleLabel.toLowerCase()}…</span>
                    </span>
                    <ChevronDownIcon className="size-3.5 shrink-0 opacity-50" />
                  </Button>
                }
              />
              <PopoverPopup align="start" className="w-72 p-2 shadow-md">
                <div className="relative mb-2">
                  <SearchIcon className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${partyRoleLabel.toLowerCase()}…`}
                    className="h-8 pl-8 text-xs"
                    autoFocus
                  />
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1">
                  {filteredParties.map((p) => (
                    <Button
                      key={p.id}
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        onSelectParty(p.id);
                        setComboboxOpen(false);
                      }}
                      className="w-full justify-start text-xs font-normal h-8 px-2"
                    >
                      <span className="truncate flex-1 text-left">{p.name}</span>
                      {p.id === partyAccountId && (
                        <CheckIcon className="size-3.5 text-primary shrink-0 ml-1" />
                      )}
                    </Button>
                  ))}

                  {filteredParties.length === 0 && (
                    <div className="p-2 text-center text-xs text-muted-foreground">
                      No matching {partyRoleLabel.toLowerCase()} found.
                    </div>
                  )}
                </div>

                <div className="mt-2 border-t border-border/50 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      setComboboxOpen(false);
                      onOpenCreateParty(searchQuery);
                    }}
                    className="w-full h-7 gap-1 text-[11px]"
                  >
                    <PlusIcon className="size-3" />
                    <span>Create new {partyRoleLabel.toLowerCase()}</span>
                  </Button>
                </div>
              </PopoverPopup>
            </Popover>
          )}
        </div>

        {/* Col 2: Date of Issue */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Date of Issue
          </span>
          <DatePicker
            value={date}
            onChange={onDateChange}
            placeholder="dd/mm/yyyy"
            aria-label="Date of issue"
          />
        </div>

        {/* Col 3: Due Date + Inline Term Preset */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Due Date
            </span>

            {/* Quick preset selector */}
            <Select
              value=""
              onValueChange={(days) => {
                const num = Number(days);
                if (!isNaN(num) && num > 0) {
                  const base = new Date(date + "T00:00:00Z");
                  base.setUTCDate(base.getUTCDate() + num);
                  onDueDateChange(base.toISOString().split("T")[0]!);
                }
              }}
            >
              <SelectTrigger className="h-4 border-none p-0 text-[11px] text-muted-foreground hover:text-foreground font-normal print:hidden">
                <SelectValue placeholder="Net 30 ▾" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Due on receipt</SelectItem>
                <SelectItem value="7">Net 7</SelectItem>
                <SelectItem value="15">Net 15</SelectItem>
                <SelectItem value="30">Net 30</SelectItem>
                <SelectItem value="45">Net 45 (MSME)</SelectItem>
                <SelectItem value="60">Net 60</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <DatePicker
            value={dueDate}
            onChange={onDueDateChange}
            placeholder="dd/mm/yyyy"
            aria-label="Due date"
          />
        </div>

        {/* Col 4: Amount Due (Large right-aligned callout) */}
        <div className="flex flex-col sm:items-end justify-start sm:text-right">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Amount Due (INR)
          </span>
          <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums mt-0.5">
            {formatInr(amountDue)}
          </span>
        </div>
      </div>

      {/* Row 2: Progressive disclosure chips & Derived Supply Line */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground pt-3 border-t border-border/40">
        {/* Derived supply line */}
        <div className="flex items-center gap-2">
          <span>Supply:</span>
          <strong className="font-medium text-foreground">
            {placeOfSupplyStateCode ? formatStateLabel(placeOfSupplyStateCode) : "Unassigned"}
          </strong>
          <span>·</span>
          <span>{supplyTypeLabel}</span>
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={() => setShowChangeSupply((prev) => !prev)}
            className="h-auto p-0 text-[11px] font-normal text-muted-foreground hover:text-foreground print:hidden underline"
          >
            {showChangeSupply ? "Done" : "Change"}
          </Button>

          {showChangeSupply && (
            <Select
              value={placeOfSupplyStateCode}
              onValueChange={(val: string | null) => {
                if (val) onPlaceOfSupplyChange(val);
              }}
            >
              <SelectTrigger className="h-6 w-44 text-[11px] print:hidden">
                <SelectValue placeholder="Select state" />
              </SelectTrigger>
              <SelectContent className="max-h-48">
                {INDIAN_STATES.map((s) => (
                  <SelectItem key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Optional Progressive Disclosure Chips */}
        <div className="flex items-center gap-2 print:hidden">
          {!showReference && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setShowReference(true)}
              className="h-6 gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-2.5" />
              <span>Reference</span>
            </Button>
          )}

          {!showPoNumber && onPoNumberChange && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setShowPoNumber(true)}
              className="h-6 gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-2.5" />
              <span>PO number</span>
            </Button>
          )}

          {!showShipping && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setShowShipping(true)}
              className="h-6 gap-1 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-2.5" />
              <span>Shipping address</span>
            </Button>
          )}
        </div>
      </div>

      {/* Inline expanded inputs for revealed chips */}
      {(showReference || showPoNumber || showShipping) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
          {showReference && (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground font-medium">Reference</span>
              <Input
                type="text"
                value={reference}
                onChange={(e) => onReferenceChange(e.target.value)}
                placeholder="e.g. Contract #98"
                className="h-7 text-xs"
              />
            </div>
          )}

          {showPoNumber && onPoNumberChange && (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground font-medium">PO Number</span>
              <Input
                type="text"
                value={poNumber}
                onChange={(e) => onPoNumberChange(e.target.value)}
                placeholder="e.g. PO-2026-001"
                className="h-7 text-xs"
              />
            </div>
          )}

          {showShipping && (
            <div className="flex flex-col gap-1 sm:col-span-1">
              <span className="text-[11px] text-muted-foreground font-medium">Shipping Address</span>
              <Textarea
                value={shippingAddress}
                onChange={(e) => onShippingAddressChange(e.target.value)}
                placeholder="Delivery warehouse..."
                className="h-12 text-xs resize-none"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
