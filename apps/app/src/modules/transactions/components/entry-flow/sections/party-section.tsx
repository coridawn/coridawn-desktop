"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, UserIcon } from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Combobox,
  ComboboxActionRow,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
  ComboboxSeparator,
} from "@indisoftpro/ui/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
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
  const [showReference, setShowReference] = React.useState(() =>
    Boolean(reference),
  );
  const [showPoNumber, setShowPoNumber] = React.useState(() =>
    Boolean(poNumber),
  );
  const [showShipping, setShowShipping] = React.useState(() =>
    Boolean(shippingAddress),
  );
  const [showChangeSupply, setShowChangeSupply] = React.useState(false);

  const selectedParty = React.useMemo(
    () => parties.find((p) => p.id === partyAccountId) ?? null,
    [parties, partyAccountId],
  );

  // Derived supply relationship
  const isInterState = Boolean(
    companyStateCode &&
    placeOfSupplyStateCode &&
    companyStateCode !== placeOfSupplyStateCode,
  );
  const supplyTypeLabel = isInterState
    ? "Inter-state (IGST)"
    : "Intra-state (CGST + SGST)";
  const partyRoleLabel = flow.party === "supplier" ? "Supplier" : "Client";

  return (
    <div className="py-6 border-b border-border/60 text-xs">
      {/* 4-column grid: Billed to | Issued | Due | Amount Due */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {/* Col 1: Billed To / Party Combobox */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            {flow.party === "supplier" ? "Billed From" : "Billed To"}
          </span>

          <Combobox
            open={comboboxOpen}
            onOpenChange={setComboboxOpen}
            inputValue={searchQuery}
            onInputValueChange={setSearchQuery}
            items={parties}
            value={selectedParty}
            onValueChange={(party) => {
              if (party) {
                onSelectParty(party.id);
                setSearchQuery("");
                setComboboxOpen(false);
              }
            }}
            itemToStringValue={(party) => party.id}
            itemToStringLabel={(party) =>
              `${party.name} ${party.gstin ?? ""}`.trim()
            }
          >
            {selectedParty ? (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {selectedParty.name}
                  </span>
                  <ComboboxButton
                    size="xs"
                    variant="ghost"
                    aria-label={`Change ${partyRoleLabel.toLowerCase()}`}
                    className="text-caption font-normal text-muted-foreground hover:text-foreground print:hidden"
                  >
                    Change
                  </ComboboxButton>
                </div>

                {selectedParty.gstin && (
                  <span className="tabular-nums text-caption text-muted-foreground">
                    GSTIN: {selectedParty.gstin}
                  </span>
                )}

                {billingAddress ? (
                  <p className="line-clamp-2 text-caption leading-tight text-muted-foreground">
                    {billingAddress}
                  </p>
                ) : (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() =>
                      onBillingAddressChange(billingAddress || " ")
                    }
                    className="justify-start text-caption font-normal text-muted-foreground hover:text-foreground print:hidden"
                  >
                    ＋ Add address
                  </Button>
                )}
              </div>
            ) : (
              <ComboboxButton
                size="sm"
                variant="outline"
                aria-label={`Choose ${partyRoleLabel.toLowerCase()}`}
                className="w-full border-border/80 font-normal text-muted-foreground hover:text-foreground"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <UserIcon className="size-3.5 shrink-0" />
                  <span>Choose {partyRoleLabel.toLowerCase()}…</span>
                </span>
              </ComboboxButton>
            )}
            <ComboboxPopup className="w-72">
              <ComboboxSearch
                aria-label={`Search ${partyRoleLabel.toLowerCase()}`}
                placeholder={`Search ${partyRoleLabel.toLowerCase()}…`}
              />
              <ComboboxEmpty>
                No matching {partyRoleLabel.toLowerCase()} found.
              </ComboboxEmpty>
              <ComboboxList>
                {(party) => (
                  <ComboboxItem
                    key={party.id}
                    value={party}
                    description={party.gstin || undefined}
                  >
                    {party.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
              <ComboboxSeparator />
              <ComboboxActionRow
                icon={<PlusIcon className="size-3.5" />}
                onClick={() => {
                  setComboboxOpen(false);
                  onOpenCreateParty(searchQuery);
                  setSearchQuery("");
                }}
              >
                Create new {partyRoleLabel.toLowerCase()}
              </ComboboxActionRow>
            </ComboboxPopup>
          </Combobox>
        </div>

        {/* Col 2: Date of Issue */}
        <div className="flex flex-col gap-1.5">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            Date of Issue
          </span>
          <DateField
            value={date}
            onChange={onDateChange}
            placeholder="dd/mm/yyyy"
            ariaLabel="Date of issue"
          />
        </div>

        {/* Col 3: Due Date + Inline Term Preset */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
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
              <SelectTrigger
                size="xs"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground print:hidden"
              >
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

          <DateField
            value={dueDate}
            onChange={onDueDateChange}
            placeholder="dd/mm/yyyy"
            ariaLabel="Due date"
          />
        </div>

        {/* Col 4: Amount Due (Large right-aligned callout) */}
        <div className="flex flex-col sm:items-end justify-start sm:text-right">
          <span className="text-caption font-semibold uppercase tracking-wider text-muted-foreground">
            Amount Due (INR)
          </span>
          <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums mt-0.5">
            {formatInr(amountDue)}
          </span>
        </div>
      </div>

      {/* Row 2: Progressive disclosure chips & Derived Supply Line */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-caption text-muted-foreground pt-3 border-t border-border/40">
        {/* Derived supply line */}
        <div className="flex items-center gap-2">
          <span>Supply:</span>
          <strong className="font-medium text-foreground">
            {placeOfSupplyStateCode
              ? formatStateLabel(placeOfSupplyStateCode)
              : "Unassigned"}
          </strong>
          <span>·</span>
          <span>{supplyTypeLabel}</span>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setShowChangeSupply((prev) => !prev)}
            className="h-auto p-0 text-caption font-normal text-muted-foreground hover:text-foreground print:hidden underline"
          >
            {showChangeSupply ? "Done" : "Change"}
          </Button>

          {showChangeSupply && (
            <Select
              items={INDIAN_STATES.map((s) => ({
                value: s.code,
                label: `${s.code} — ${s.name}`,
              }))}
              value={placeOfSupplyStateCode}
              onValueChange={(val: string | null) => {
                if (val) onPlaceOfSupplyChange(val);
              }}
            >
              <SelectTrigger size="sm" className="w-44 print:hidden">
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
              variant="secondary"
              size="sm"
              onClick={() => setShowReference(true)}
              className="h-6 gap-1 rounded-full px-2 text-caption text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-3" />
              <span>Reference</span>
            </Button>
          )}

          {!showPoNumber && onPoNumberChange && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowPoNumber(true)}
              className="h-6 gap-1 rounded-full px-2 text-caption text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-3" />
              <span>PO number</span>
            </Button>
          )}

          {!showShipping && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowShipping(true)}
              className="h-6 gap-1 rounded-full px-2 text-caption text-muted-foreground hover:text-foreground"
            >
              <PlusIcon className="size-3" />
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
              <span className="text-caption text-muted-foreground font-medium">
                Reference
              </span>
              <Input
                size="xs"
                type="text"
                value={reference}
                onChange={(e) => onReferenceChange(e.target.value)}
                placeholder="e.g. Contract #98"
              />
            </div>
          )}

          {showPoNumber && onPoNumberChange && (
            <div className="flex flex-col gap-1">
              <span className="text-caption text-muted-foreground font-medium">
                PO Number
              </span>
              <Input
                size="xs"
                type="text"
                value={poNumber}
                onChange={(e) => onPoNumberChange(e.target.value)}
                placeholder="e.g. PO-2026-001"
              />
            </div>
          )}

          {showShipping && (
            <div className="flex flex-col gap-1 sm:col-span-1">
              <span className="text-caption text-muted-foreground font-medium">
                Shipping Address
              </span>
              <Textarea
                value={shippingAddress}
                onChange={(e) => onShippingAddressChange(e.target.value)}
                placeholder="Delivery warehouse..."
                size="sm"
                className="resize-none"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
