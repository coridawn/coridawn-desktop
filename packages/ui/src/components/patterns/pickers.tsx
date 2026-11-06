"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Combobox,
  ComboboxInput,
  ComboboxPopup,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from "@indisoftpro/ui/components/ui/combobox";
import {
  UsersIcon,
  PackageIcon,
  PlusIcon,
  BuildingIcon,
  UserIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface PartyOption {
  id: string;
  name: string;
  type?: "customer" | "supplier";
  balance?: string;
  gstin?: string;
  state?: string;
}

export interface PartyPickerProps {
  parties: PartyOption[];
  value?: string;
  onValueChange: (partyId: string) => void;
  onNewPartyClick?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * PartyPicker per U15:
 * Combobox with balance hint, GSTIN, and "+ New customer/supplier" quick action.
 */
export function PartyPicker({
  parties,
  value,
  onValueChange,
  onNewPartyClick,
  placeholder = "Select or search customer...",
  disabled,
  className,
}: PartyPickerProps): React.ReactElement {
  const selectedParty = parties.find((p) => p.id === value);

  return (
    <div
      data-slot="party-picker"
      className={cn("flex flex-col gap-1.5 w-full", className)}
    >
      <div className="flex items-center gap-2">
        <Combobox
          items={parties.map((p) => ({
            label: p.name,
            value: p.id,
            ...p,
          }))}
          value={value}
          onValueChange={(val) => {
            if (val) onValueChange(val);
          }}
          disabled={disabled}
        >
          <div className="relative flex-1">
            <UsersIcon className="z-1 pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <ComboboxInput
              placeholder={placeholder}
              className="pl-8"
              aria-label="Customer or supplier"
            />
          </div>
          <ComboboxPopup>
            <ComboboxEmpty>No party found.</ComboboxEmpty>
            <ComboboxList>
              {parties.map((party) => (
                <ComboboxItem
                  key={party.id}
                  value={party.id}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {party.type === "supplier" ? (
                      <BuildingIcon className="size-3.5 text-muted-foreground shrink-0" />
                    ) : (
                      <UserIcon className="size-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span className="font-medium truncate">{party.name}</span>
                  </div>
                  {party.balance && (
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                      ₹{party.balance}
                    </span>
                  )}
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>

        {onNewPartyClick && (
          <Button
            size="sm"
            variant="secondary"
            onClick={onNewPartyClick}
            disabled={disabled}
            aria-label="New party"
            title="Create new customer or supplier"
            className="h-9 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border"
          >
            <PlusIcon className="size-3.5 text-text-secondary" />
            <span className="hidden sm:inline">New</span>
          </Button>
        )}
      </div>

      {selectedParty && (
        <div className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
          {selectedParty.gstin && (
            <span>
              GSTIN:{" "}
              <span className="text-foreground font-medium">
                {selectedParty.gstin}
              </span>
            </span>
          )}
          {selectedParty.state && <span>• State: {selectedParty.state}</span>}
          {selectedParty.balance && (
            <span>
              • Balance:{" "}
              <span className="tabular-nums font-medium text-foreground">
                ₹{selectedParty.balance}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export interface ItemOption {
  id: string;
  name: string;
  sku?: string;
  stock?: number;
  unit?: string;
  salePrice?: string;
  taxRate?: string;
}

export interface ItemPickerProps {
  items: ItemOption[];
  value?: string;
  onValueChange: (itemId: string) => void;
  onNewItemClick?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * ItemPicker per U15:
 * Combobox with stock hints, selling price, and "+ New item" action.
 */
export function ItemPicker({
  items,
  value,
  onValueChange,
  onNewItemClick,
  placeholder = "Select or scan item...",
  disabled,
  className,
}: ItemPickerProps): React.ReactElement {
  return (
    <div
      data-slot="item-picker"
      className={cn("flex items-center gap-2 w-full", className)}
    >
      <Combobox
        items={items.map((i) => ({
          label: i.name,
          value: i.id,
          ...i,
        }))}
        value={value}
        onValueChange={(val) => {
          if (val) onValueChange(val);
        }}
        disabled={disabled}
      >
        <div className="relative flex-1">
          <PackageIcon className="z-1 pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <ComboboxInput
            placeholder={placeholder}
            className="pl-8"
            aria-label="Item name or barcode"
          />
        </div>
        <ComboboxPopup>
          <ComboboxEmpty>No item found.</ComboboxEmpty>
          <ComboboxList>
            {items.map((item) => (
              <ComboboxItem
                key={item.id}
                value={item.id}
                className="flex items-center justify-between gap-3 py-1.5"
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-medium truncate">{item.name}</span>
                  {item.sku && (
                    <span className="text-xs text-muted-foreground">
                      {item.sku}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs">
                  {typeof item.stock === "number" && (
                    <span className="text-muted-foreground tabular-nums">
                      {item.stock} {item.unit ?? "pcs"}
                    </span>
                  )}
                  {item.salePrice && (
                    <span className="font-semibold text-foreground tabular-nums">
                      ₹{item.salePrice}
                    </span>
                  )}
                </div>
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxPopup>
      </Combobox>

      {onNewItemClick && (
        <Button
          size="sm"
          variant="secondary"
          onClick={onNewItemClick}
          disabled={disabled}
          aria-label="New item"
          title="Create new item"
          className="h-9 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border"
        >
          <PlusIcon className="size-3.5 text-text-secondary" />
          <span className="hidden sm:inline">New</span>
        </Button>
      )}
    </div>
  );
}
