/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  BuildingIcon,
  ChevronDownIcon,
  PlusIcon,
  RefreshCwIcon,
  CheckIcon,
  SearchIcon,
  UserIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatStateLabel, INDIAN_STATES } from "../../indian-states";
import type { VoucherBlueprint } from "../blueprints/types";

export interface PartyBlockProps {
  blueprint: VoucherBlueprint;
  parties: FlowAccount[];
  selectedPartyId: string;
  onSelectPartyId: (id: string) => void;
  onOpenCreateParty?: () => void;
  billingAddress: string;
  onBillingAddressChange: (addr: string) => void;
  shippingAddress: string;
  onShippingAddressChange: (addr: string) => void;
  hasShipTo: boolean;
  onToggleShipTo: (open: boolean) => void;
  placeOfSupplyStateCode: string;
  onPlaceOfSupplyChange: (code: string) => void;
  companyStateCode: string;
  onRepeatLastSale?: () => void;
  canRepeatLastSale?: boolean;
  error?: string;
  isInvalid?: boolean;
  className?: string;
}

export function PartyBlock({
  blueprint,
  parties,
  selectedPartyId,
  onSelectPartyId,
  onOpenCreateParty,
  billingAddress,
  onBillingAddressChange,
  shippingAddress,
  onShippingAddressChange,
  hasShipTo,
  onToggleShipTo,
  placeOfSupplyStateCode,
  onPlaceOfSupplyChange,
  companyStateCode,
  onRepeatLastSale,
  canRepeatLastSale = false,
  error,
  isInvalid = false,
  className,
}: PartyBlockProps) {
  const isWalkIn = selectedPartyId === "walk-in";
  const selectedParty = isWalkIn
    ? null
    : parties.find((p) => p.id === selectedPartyId);

  const [searchFilter, setSearchFilter] = React.useState("");
  const effectivePos = placeOfSupplyStateCode || companyStateCode || "27";
  const isInterState = companyStateCode !== effectivePos;

  const companyState = INDIAN_STATES.find((s) => s.code === companyStateCode);
  const posState = INDIAN_STATES.find((s) => s.code === effectivePos);

  const filteredParties = React.useMemo(() => {
    const q = searchFilter.toLowerCase().trim();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.gstin && p.gstin.toLowerCase().includes(q)),
    );
  }, [parties, searchFilter]);

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      {/* 1. Billed To Party */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-paper-muted">
            {blueprint.partyLabel || "Billed To"}
          </span>
          {canRepeatLastSale && onRepeatLastSale && (
            <button
              type="button"
              onClick={onRepeatLastSale}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline voucher-no-print"
            >
              <RefreshCwIcon className="size-3" />
              <span>Repeat last sale</span>
            </button>
          )}
        </div>

        {/* Searchable Customer Combobox (D14) */}
        <div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  id="party-selector-trigger"
                  type="button"
                  aria-invalid={isInvalid || Boolean(error)}
                  className={cn(
                    "flex h-9 w-full items-center justify-between rounded-lg border px-3 text-left text-xs transition-colors",
                    isInvalid || Boolean(error)
                      ? "border-rose-500 bg-rose-50/40 text-rose-900 ring-1 ring-rose-500 hover:bg-rose-50/60 dark:bg-rose-950/20 dark:text-rose-200"
                      : selectedParty || isWalkIn
                        ? "border-paper-border bg-paper-accent/30 hover:bg-paper-accent/60"
                        : "border-primary/40 bg-primary/5 text-primary hover:bg-primary/10",
                  )}
                />
              }
            >
              <div className="flex items-center gap-2 truncate">
                {isWalkIn ? (
                  <>
                    <UserIcon className="size-4 shrink-0 text-emerald-600" />
                    <span className="truncate font-semibold text-paper-foreground">
                      Walk-in / Cash Customer (B2C)
                    </span>
                  </>
                ) : selectedParty ? (
                  <>
                    <BuildingIcon className="size-4 shrink-0 text-paper-muted" />
                    <span className="truncate font-semibold text-paper-foreground">
                      {selectedParty.name}
                    </span>
                  </>
                ) : (
                  <>
                    <SearchIcon className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate font-medium text-primary">
                      Select or add customer…
                    </span>
                  </>
                )}
              </div>
              <ChevronDownIcon className="size-3.5 text-paper-muted voucher-no-print" />
            </DropdownMenuTrigger>

          <DropdownMenuContent align="start" className="w-80 max-h-80 overflow-y-auto p-1">
            {/* Search filter input */}
            <div className="p-1 pb-1.5 border-b border-border/60">
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Type customer name or GSTIN…"
                className="h-8 w-full rounded-md border border-border/80 bg-background px-2.5 text-xs outline-hidden focus:border-primary"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>

            {/* Quick Action 1: Walk-in / Cash Customer */}
            <DropdownMenuItem
              onClick={() => {
                onSelectPartyId("walk-in");
                onPlaceOfSupplyChange(companyStateCode);
              }}
              className="mt-1 flex items-center justify-between bg-emerald-50/50 hover:bg-emerald-50 text-emerald-900 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40"
            >
              <div className="flex items-center gap-2 min-w-0">
                <UserIcon className="size-3.5 text-emerald-600" />
                <span className="font-semibold text-xs">Walk-in / Cash Customer</span>
              </div>
              <span className="rounded bg-emerald-100/70 px-1.5 py-0.2 text-[10px] font-medium text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                B2C
              </span>
            </DropdownMenuItem>

            {/* Quick Action 2: Create new party */}
            {onOpenCreateParty && (
              <DropdownMenuItem
                onClick={onOpenCreateParty}
                className="flex items-center gap-2 font-medium text-primary focus:bg-primary/10"
              >
                <PlusIcon className="size-3.5" />
                <span>Create new {blueprint.partyRole || "customer"}</span>
              </DropdownMenuItem>
            )}

            <div className="my-1 h-px bg-border/60" />

            {/* Filtered Parties List */}
            {filteredParties.length === 0 ? (
              <div className="p-3 text-center text-xs text-muted-foreground">
                No matching accounts found.
              </div>
            ) : (
              filteredParties.map((p) => (
                <DropdownMenuItem
                  key={p.id}
                  onClick={() => onSelectPartyId(p.id)}
                  className="flex items-center justify-between py-1.5"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="truncate font-medium text-xs text-foreground">{p.name}</span>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums lining-nums">
                      {p.gstin ? (
                        <span className="rounded bg-muted px-1 py-0.2 tabular-nums lining-nums text-[9px] uppercase">
                          {p.gstin}
                        </span>
                      ) : (
                        <span>Consumer</span>
                      )}
                      {p.stateCode && <span>State: {p.stateCode}</span>}
                    </div>
                  </div>
                  {p.id === selectedPartyId && (
                    <CheckIcon className="size-4 text-primary shrink-0" />
                  )}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {(isInvalid || error) && (
          <p
            id="party-error-msg"
            className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {error || `Please select a ${blueprint.partyRole || "customer"}.`}
          </p>
        )}
      </div>

        {/* Address and Tax Information */}
        {isWalkIn ? (
          <div className="mt-1 flex flex-col gap-1 text-xs text-paper-muted">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              Over-the-counter retail transaction · Tax calculated at local intra-state rates
            </span>
          </div>
        ) : selectedParty ? (
          <div className="mt-1 flex flex-col gap-1 text-xs text-paper-muted">
            <input
              type="text"
              value={billingAddress}
              onChange={(e) => onBillingAddressChange(e.target.value)}
              placeholder="Enter billing address…"
              className="h-6 w-full rounded-sm border-0 bg-transparent p-0 text-xs text-paper-foreground placeholder:text-paper-muted focus:bg-paper focus:px-1.5 focus:ring-1 focus:ring-primary"
            />
            {selectedParty.gstin && (
              <div className="flex items-center gap-2 tabular-nums lining-nums text-[11px]">
                <span className="rounded bg-paper-accent px-1.5 py-0.5 text-paper-foreground border border-paper-border">
                  GSTIN: {selectedParty.gstin}
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-paper-muted">
            Choose a customer or select Walk-in. GST and place of supply are derived automatically.
          </p>
        )}
      </div>

      {/* 2. Ship To / Place of Supply */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-paper-muted">
            {hasShipTo ? "Ship To" : "Place of Supply"}
          </span>
          {blueprint.hasShipTo && (
            <button
              type="button"
              onClick={() => onToggleShipTo(!hasShipTo)}
              className="text-[11px] font-medium text-primary hover:underline voucher-no-print"
            >
              {hasShipTo ? "Same as billing" : "＋ Ship to different address"}
            </button>
          )}
        </div>

        {hasShipTo && (
          <div className="flex flex-col gap-1.5">
            <input
              type="text"
              value={shippingAddress}
              onChange={(e) => onShippingAddressChange(e.target.value)}
              placeholder="Enter shipping / delivery address…"
              className="h-9 w-full rounded-lg border border-paper-border bg-paper-accent/30 px-3 text-xs text-paper-foreground focus:bg-paper focus:ring-1 focus:ring-primary"
            />
          </div>
        )}

        {/* Place of Supply State Selector (Always Populated, D14) */}
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xs font-medium text-paper-muted">PoS:</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded bg-paper-accent px-2 py-0.5 text-xs font-semibold text-paper-foreground border border-paper-border hover:bg-paper-accent/80 transition-colors"
                />
              }
            >
              <span className="tabular-nums lining-nums">{formatStateLabel(effectivePos)}</span>
              <ChevronDownIcon className="size-3 text-paper-muted voucher-no-print" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-60 w-64 overflow-y-auto">
              {INDIAN_STATES.map((s) => (
                <DropdownMenuItem key={s.code} onClick={() => onPlaceOfSupplyChange(s.code)}>
                  <span className={cn(s.code === effectivePos && "font-semibold text-primary")}>
                    {s.code} — {s.name}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Single Muted Statutory Supply Line */}
        <div className="mt-1 rounded-md bg-paper-accent/50 px-2.5 py-1 text-[11px] text-paper-muted border border-paper-border">
          <span>
            Supply: <strong>{companyState?.name ?? companyStateCode}</strong> →{" "}
            <strong>{posState?.name ?? effectivePos}</strong> ·{" "}
            <span className={cn("font-semibold", isInterState ? "text-indigo-600" : "text-emerald-700")}>
              {isInterState ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)"}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
