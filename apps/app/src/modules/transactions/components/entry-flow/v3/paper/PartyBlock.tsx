"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr, formatStateLabel, INDIAN_STATES } from "../../indian-states";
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
  className,
}: PartyBlockProps) {
  const selectedParty = parties.find((p) => p.id === selectedPartyId);
  const isInterState = companyStateCode !== placeOfSupplyStateCode;

  const companyState = INDIAN_STATES.find((s: { code: string; name: string }) => s.code === companyStateCode);
  const posState = INDIAN_STATES.find((s: { code: string; name: string }) => s.code === placeOfSupplyStateCode);

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      {/* 1. Billed To Party */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {blueprint.partyLabel || "Billed To"}
          </span>
          {canRepeatLastSale && onRepeatLastSale && (
            <button
              type="button"
              onClick={onRepeatLastSale}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 voucher-no-print"
            >
              <RefreshCwIcon className="size-3" />
              <span>Repeat last sale</span>
            </button>
          )}
        </div>

        {/* Searchable Party Picker */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className={cn(
                  "flex h-9 w-full items-center justify-between rounded-lg border px-3 text-left text-xs transition-colors",
                  selectedParty
                    ? "border-slate-200 bg-slate-50/50 hover:bg-slate-100/70"
                    : "border-blue-300 bg-blue-50/30 text-blue-800 hover:bg-blue-50/60",
                )}
              />
            }
          >
            <div className="flex items-center gap-2 truncate">
              <BuildingIcon className="size-4 shrink-0 text-zinc-400" />
              <span className="truncate font-medium">
                {selectedParty?.name || `Choose ${blueprint.partyRole || "party"}...`}
              </span>
            </div>
            <ChevronDownIcon className="size-3.5 text-zinc-400 voucher-no-print" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80 max-h-72 overflow-y-auto">
            {onOpenCreateParty && (
              <>
                <DropdownMenuItem
                  onClick={onOpenCreateParty}
                  className="font-medium text-blue-600 focus:bg-blue-50 focus:text-blue-700"
                >
                  <PlusIcon className="mr-2 size-4" />
                  <span>Create new {blueprint.partyRole}</span>
                </DropdownMenuItem>
                <div className="my-1 h-px bg-slate-100" />
              </>
            )}
            {parties.map((p) => (
              <DropdownMenuItem
                key={p.id}
                onClick={() => onSelectPartyId(p.id)}
                className="flex items-center justify-between"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="truncate font-medium text-zinc-900">{p.name}</span>
                  {p.gstin && (
                    <span className="tabular-nums text-[10px] text-zinc-500">
                      GSTIN: {p.gstin}
                    </span>
                  )}
                </div>
                {p.id === selectedPartyId && (
                  <CheckIcon className="size-4 text-blue-600" />
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Address and Tax Information */}
        {selectedParty ? (
          <div className="mt-1 flex flex-col gap-1 text-xs text-zinc-600">
            <input
              type="text"
              value={billingAddress}
              onChange={(e) => onBillingAddressChange(e.target.value)}
              placeholder="Enter billing address..."
              className="h-6 w-full rounded border-0 bg-transparent p-0 text-xs text-zinc-600 placeholder:text-zinc-400 focus:bg-white focus:px-1.5 focus:ring-1 focus:ring-blue-500"
            />
            {selectedParty.gstin && (
              <div className="flex items-center gap-2 tabular-nums text-[11px]">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-zinc-700">
                  GSTIN: {selectedParty.gstin}
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-zinc-400">
            Pick from contacts or type to create. State & GSTIN are derived automatically.
          </p>
        )}
      </div>

      {/* 2. Ship To / Place of Supply */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {hasShipTo ? "Ship To" : "Place of Supply"}
          </span>
          {blueprint.hasShipTo && (
            <button
              type="button"
              onClick={() => onToggleShipTo(!hasShipTo)}
              className="text-[11px] font-medium text-blue-600 hover:text-blue-700 voucher-no-print"
            >
              {hasShipTo ? "Same as billing" : "＋ Ship to different address"}
            </button>
          )}
        </div>

        {hasShipTo ? (
          <div className="flex flex-col gap-1.5">
            <input
              type="text"
              value={shippingAddress}
              onChange={(e) => onShippingAddressChange(e.target.value)}
              placeholder="Enter shipping / delivery address..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-xs text-zinc-900 focus:bg-white focus:ring-1 focus:ring-blue-500"
            />
          </div>
        ) : null}

        {/* Place of Supply State Selector */}
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xs text-zinc-500">PoS:</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-zinc-800 hover:bg-slate-200"
                />
              }
            >
              <span>{formatStateLabel(placeOfSupplyStateCode)}</span>
              <ChevronDownIcon className="size-3 text-zinc-400 voucher-no-print" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-60 w-64 overflow-y-auto">
              {INDIAN_STATES.map((s: { code: string; name: string }) => (
                <DropdownMenuItem key={s.code} onClick={() => onPlaceOfSupplyChange(s.code)}>
                  <span className={cn(s.code === placeOfSupplyStateCode && "font-semibold text-blue-600")}>
                    {s.code} — {s.name}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Single Muted Statutory Supply Line */}
        <div className="mt-1 rounded-md bg-slate-50/80 px-2.5 py-1 text-[11px] text-zinc-600 border border-slate-100">
          <span>
            Supply: <strong>{companyState?.name ?? companyStateCode}</strong> →{" "}
            <strong>{posState?.name ?? placeOfSupplyStateCode}</strong> ·{" "}
            <span className={cn("font-medium", isInterState ? "text-indigo-600" : "text-emerald-600")}>
              {isInterState ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)"}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
