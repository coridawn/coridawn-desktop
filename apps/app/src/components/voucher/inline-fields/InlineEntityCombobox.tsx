"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  BuildingIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  UserIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  INDIAN_STATES,
  formatStateLabel,
  validateGstinChecksum,
} from "@/modules/transactions/components/entry-flow/indian-states";
import { InlineTextarea } from "./InlineTextarea";

const SAMPLE_GSTIN_DIRECTORY: Record<
  string,
  { name: string; address: string; creditDays: number }
> = {
  "27AABCU9603R1ZM": {
    name: "Apex Logistics & Distribution Pvt Ltd",
    address: "Plot 42, MIDC Andheri East, Mumbai 400093, Maharashtra",
    creditDays: 30,
  },
  "29AAACB2894G1ZN": {
    name: "Bengaluru Precision Systems LLP",
    address: "18th Main Road, Peenya Industrial Area, Bengaluru 560058, Karnataka",
    creditDays: 15,
  },
  "07AAACM3025E1Z5": {
    name: "Ramesh Traders & Hardware Pvt Ltd",
    address: "214 Chawri Bazar, Central Delhi 110006, Delhi",
    creditDays: 15,
  },
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

export interface EntityOption {
  id: string;
  name: string;
  gstin?: string | null;
  stateCode?: string | null;
  balance?: string | null;
}

export interface GstinAutofillPayload {
  gstin: string;
  name: string;
  legalName?: string;
  stateCode: string;
  address: string;
  creditPeriodDays: number;
}

export interface InlineEntityComboboxProps {
  id?: string;
  label?: string;
  placeholder?: string;
  roleNoun?: string;
  parties?: FlowAccount[];
  entities?: EntityOption[];
  selectedPartyId?: string;
  selectedId?: string;
  onSelectPartyId?: (id: string) => void;
  onSelect?: (id: string) => void;
  onOpenCreateParty?: (initialName?: string) => void;
  onCreateClient?: (initialName?: string) => void;
  onGstinAutofill?: (payload: GstinAutofillPayload) => Promise<void> | void;
  billingAddress?: string;
  onBillingAddressChange?: (addr: string) => void;
  shippingAddress?: string;
  onShippingAddressChange?: (addr: string) => void;
  hasShipTo?: boolean;
  onToggleShipTo?: (open: boolean) => void;
  canRepeatLastSale?: boolean;
  onRepeatLastSale?: () => void;
  allowShipTo?: boolean;
  allowWalkIn?: boolean;
  aiFilled?: boolean;
  isInvalid?: boolean;
  invalid?: boolean;
  error?: string;
  className?: string;
}

export function InlineEntityCombobox({
  id = "party-selector-trigger",
  label = "Billed To",
  placeholder,
  roleNoun = "Client",
  parties,
  entities,
  selectedPartyId,
  selectedId,
  onSelectPartyId,
  onSelect,
  onOpenCreateParty,
  onCreateClient,
  onGstinAutofill,
  billingAddress = "",
  onBillingAddressChange,
  shippingAddress = "",
  onShippingAddressChange,
  hasShipTo = false,
  onToggleShipTo,
  canRepeatLastSale = false,
  onRepeatLastSale,
  allowShipTo = true,
  allowWalkIn = true,
  aiFilled = false,
  isInvalid = false,
  invalid = false,
  error,
  className,
}: InlineEntityComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [gstinMode, setGstinMode] = React.useState(false);
  const [gstinValue, setGstinValue] = React.useState("");
  const [gstinError, setGstinError] = React.useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = React.useState(false);
  const searchRef = React.useRef<HTMLInputElement | null>(null);

  const resolvedParties = React.useMemo<EntityOption[]>(
    () => parties ?? entities ?? [],
    [parties, entities],
  );
  const activeSelectedId = selectedId ?? selectedPartyId ?? "";
  const handleSelectId = onSelect ?? onSelectPartyId ?? (() => {});
  const handleCreateParty = onCreateClient ?? onOpenCreateParty;
  const resolvedInvalid = Boolean(invalid || isInvalid);
  const hasExternalLayout = entities !== undefined && onBillingAddressChange === undefined;
  const showBillingEditor = typeof onBillingAddressChange === "function";
  const showShipToControls = Boolean(
    allowShipTo &&
      typeof onToggleShipTo === "function" &&
      typeof onShippingAddressChange === "function",
  );

  const isWalkIn = activeSelectedId === "walk-in";
  const selectedParty = React.useMemo(
    () =>
      isWalkIn
        ? null
        : resolvedParties.find((p) => p.id === activeSelectedId) ?? null,
    [isWalkIn, resolvedParties, activeSelectedId],
  );

  React.useEffect(() => {
    if (open) {
      const t = setTimeout(() => searchRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    setSearchQuery("");
    setGstinMode(false);
    setGstinError(null);
  }, [open]);

  const filteredParties = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return resolvedParties;
    return resolvedParties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.gstin && p.gstin.toLowerCase().includes(q)) ||
        (p.stateCode && p.stateCode.toLowerCase().includes(q)),
    );
  }, [resolvedParties, searchQuery]);

  const handleRunGstinLookup = async (rawInput?: string) => {
    const candidate = (rawInput ?? gstinValue).trim().toUpperCase();
    const check = validateGstinChecksum(candidate);
    if (!candidate || !check.valid || !check.stateCode) {
      setGstinError(check.error || "Enter a valid 15-character GSTIN.");
      return;
    }

    setGstinError(null);
    setIsLookingUp(true);
    try {
      const stateName =
        INDIAN_STATES.find((s) => s.code === check.stateCode)?.name ||
        "Maharashtra";
      const known = SAMPLE_GSTIN_DIRECTORY[candidate];
      const resolvedName =
        known?.name ?? `Enterprise Client (${candidate.slice(2, 7)})`;
      const payload: GstinAutofillPayload = {
        gstin: candidate,
        name: resolvedName,
        legalName: resolvedName,
        stateCode: check.stateCode,
        address: known?.address ?? `Commercial Complex, ${stateName}`,
        creditPeriodDays: known?.creditDays ?? 30,
      };
      if (onGstinAutofill) {
        await onGstinAutofill(payload);
      }
      setOpen(false);
    } finally {
      setIsLookingUp(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1 min-w-0", className)}>
      {(!hasExternalLayout || aiFilled) && (
        <div className="flex items-center justify-between gap-2">
          {!hasExternalLayout && (
            <span className="text-th tracking-wider text-paper-muted">{label}</span>
          )}
          {aiFilled && (
            <Badge variant="ai-light" radius="full" className="voucher-no-print">
              <SparklesIcon className="size-3" />
              <span>AI Auto-filled</span>
            </Badge>
          )}
        </div>
      )}

      {/* Selected Party Details (Clean FreshBooks Resting Typography) */}
      {selectedParty || isWalkIn ? (
        <div
          className={cn(
            "flex flex-col gap-1.5 rounded-control transition-colors",
            aiFilled && "bg-badge-ai/20 p-1.5 -m-1.5 ring-1 ring-badge-ai-border/70",
          )}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-badge-info text-caption font-semibold text-badge-info-foreground">
              {isWalkIn ? (
                <UserIcon className="size-3.5" />
              ) : (
                getInitials(selectedParty?.name || "C")
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger
                  render={
                    <Button
                      id={id}
                      type="button"
                      variant="ghost"
                      data-testid="party-selector-trigger"
                      className={cn(
                        "h-auto min-h-0 max-w-full justify-start whitespace-normal rounded-control border-0 bg-transparent px-1.5 py-0.5 -mx-1.5 text-left text-heading-sm text-paper-foreground shadow-none transition-colors hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
                        open && "bg-surface ring-1 ring-focus shadow-(--p-shadow-input-focus)",
                      )}
                    />
                  }
                >
                  <span className="wrap-break-word text-left">
                    {isWalkIn
                      ? "Walk-in / Cash Customer"
                      : selectedParty?.name}
                  </span>
                </PopoverTrigger>
                <PartyPopoverPopup
                  open={open}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  searchRef={searchRef}
                  filteredParties={filteredParties}
                  selectedPartyId={activeSelectedId}
                  roleNoun={roleNoun}
                  allowWalkIn={allowWalkIn}
                  onSelectWalkIn={() => {
                    handleSelectId("walk-in");
                    setOpen(false);
                  }}
                  onSelectParty={(p) => {
                    handleSelectId(p.id);
                    setOpen(false);
                  }}
                  onOpenCreateParty={
                    handleCreateParty
                      ? () => {
                          setOpen(false);
                          handleCreateParty(searchQuery.trim());
                        }
                      : undefined
                  }
                  gstinMode={gstinMode}
                  setGstinMode={setGstinMode}
                  gstinValue={gstinValue}
                  setGstinValue={setGstinValue}
                  gstinError={gstinError}
                  setGstinError={setGstinError}
                  isLookingUp={isLookingUp}
                  onRunGstinLookup={handleRunGstinLookup}
                  onGstinAutofill={onGstinAutofill}
                />
              </Popover>

              {isWalkIn ? (
                <span className="text-caption text-paper-muted">
                  Over-the-counter B2C cash / UPI invoice
                </span>
              ) : (
                <>
                  {selectedParty?.gstin && (
                    <span className="tabular-nums text-caption text-paper-muted tabular-nums">
                      GSTIN {selectedParty.gstin}
                    </span>
                  )}
                  {showBillingEditor && (
                    <InlineTextarea
                      value={billingAddress}
                      onChange={onBillingAddressChange}
                      placeholder="Add billing street address, city & PIN…"
                      textClassName="text-caption text-paper-foreground"
                      rows={2}
                    />
                  )}
                </>
              )}
            </div>
          </div>

          {/* FreshBooks Subtle Inline Action Links */}
          <div className="voucher-no-print flex flex-wrap items-center gap-x-3 gap-y-1 pl-9.5">
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={() => setOpen(true)}
              className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
            >
              Change {roleNoun}
            </Button>
            {handleCreateParty && !isWalkIn && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => handleCreateParty("")}
                className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                + New {roleNoun}
              </Button>
            )}
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={() => {
                handleSelectId("");
                onBillingAddressChange?.("");
              }}
              className="h-auto p-0 text-caption font-medium text-paper-muted no-underline hover:text-destructive hover:underline"
            >
              Remove {roleNoun}
            </Button>
            {showShipToControls && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => onToggleShipTo?.(!hasShipTo)}
                className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                {hasShipTo ? "Same as billing" : "+ Ship to different address"}
              </Button>
            )}
          </div>

          {hasShipTo && showShipToControls && onShippingAddressChange && (
            <div className="mt-1 flex flex-col gap-1 border-l-2 border-paper-border pl-3">
              <span className="text-th text-paper-muted">Ship To</span>
              <InlineTextarea
                value={shippingAddress}
                onChange={onShippingAddressChange}
                placeholder="Enter delivery / consignee address…"
                textClassName="text-caption text-paper-foreground"
                rows={2}
              />
            </div>
          )}
        </div>
      ) : (
        /* Empty FreshBooks Resting Invitation (No heavy bordered Select box!) */
        <div className="flex flex-col items-start gap-1.5">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <Button
                  id={id}
                  type="button"
                  variant="ghost"
                  data-testid="party-selector-trigger"
                  aria-invalid={resolvedInvalid || Boolean(error)}
                  className={cn(
                    "h-auto min-h-0 max-w-full justify-start rounded-control px-2.5 py-1.5 -mx-2.5 text-left text-body font-medium shadow-none transition-colors",
                    resolvedInvalid || Boolean(error)
                      ? "bg-badge-critical/35 text-destructive ring-1 ring-destructive"
                      : "border border-solid border-paper-border bg-paper-accent/40 text-info-foreground hover:border-border-strong hover:bg-paper-accent",
                    open && "bg-surface text-foreground ring-1 ring-focus shadow-(--p-shadow-input-focus)",
                  )}
                />
              }
            >
              <span className="inline-flex items-center gap-2">
                <SearchIcon className="size-3.5 shrink-0" />
                <span>{placeholder || `Select a ${roleNoun}`}</span>
              </span>
            </PopoverTrigger>
            <PartyPopoverPopup
              open={open}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              searchRef={searchRef}
              filteredParties={filteredParties}
              selectedPartyId={activeSelectedId}
              roleNoun={roleNoun}
              allowWalkIn={allowWalkIn}
              onSelectWalkIn={() => {
                handleSelectId("walk-in");
                setOpen(false);
              }}
              onSelectParty={(p) => {
                handleSelectId(p.id);
                setOpen(false);
              }}
              onOpenCreateParty={
                handleCreateParty
                  ? () => {
                      setOpen(false);
                      handleCreateParty(searchQuery.trim());
                    }
                  : undefined
              }
              gstinMode={gstinMode}
              setGstinMode={setGstinMode}
              gstinValue={gstinValue}
              setGstinValue={setGstinValue}
              gstinError={gstinError}
              setGstinError={setGstinError}
              isLookingUp={isLookingUp}
              onRunGstinLookup={handleRunGstinLookup}
              onGstinAutofill={onGstinAutofill}
            />
          </Popover>

          <div className="voucher-no-print flex flex-wrap items-center gap-3">
            {handleCreateParty && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => handleCreateParty("")}
                className="h-auto p-0 gap-1 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                <PlusIcon className="size-3.5" />
                <span>Create a {roleNoun}</span>
              </Button>
            )}
            {onGstinAutofill && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => {
                  setGstinMode(true);
                  setOpen(true);
                }}
                className="h-auto p-0 gap-1 text-caption font-medium text-badge-ai-foreground no-underline hover:underline"
              >
                <SparklesIcon className="size-3.5" />
                <span>Auto-fill from GSTIN</span>
              </Button>
            )}
            {canRepeatLastSale && onRepeatLastSale && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={onRepeatLastSale}
                className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                Repeat last sale
              </Button>
            )}
          </div>

          {(resolvedInvalid || error) && (
            <span id="party-error-msg" className="text-caption font-medium text-destructive">
              {error || `Choose a ${roleNoun.toLowerCase()} to bill.`}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface PartyPopoverPopupProps {
  open: boolean;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  filteredParties: EntityOption[];
  selectedPartyId: string;
  roleNoun: string;
  allowWalkIn: boolean;
  onSelectWalkIn: () => void;
  onSelectParty: (p: EntityOption) => void;
  onOpenCreateParty?: () => void;
  gstinMode: boolean;
  setGstinMode: (v: boolean) => void;
  gstinValue: string;
  setGstinValue: (v: string) => void;
  gstinError: string | null;
  setGstinError: (v: string | null) => void;
  isLookingUp: boolean;
  onRunGstinLookup: (raw?: string) => void;
  onGstinAutofill?: (payload: GstinAutofillPayload) => Promise<void> | void;
}

function PartyPopoverPopup({
  searchQuery,
  onSearchQueryChange,
  searchRef,
  filteredParties,
  selectedPartyId,
  roleNoun,
  allowWalkIn,
  onSelectWalkIn,
  onSelectParty,
  onOpenCreateParty,
  gstinMode,
  setGstinMode,
  gstinValue,
  setGstinValue,
  gstinError,
  setGstinError,
  isLookingUp,
  onRunGstinLookup,
  onGstinAutofill,
}: PartyPopoverPopupProps) {
  return (
    <PopoverContent
      align="start"
      className="w-96 max-w-none rounded-popover border border-border bg-popover p-0 text-popover-foreground shadow-(--p-shadow-popover)"
    >
      {/* Search Header */}
      <div className="border-b border-border p-2.5">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            size="sm"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={`Search ${roleNoun.toLowerCase()} by name or GSTIN…`}
            className="pl-8"
          />
        </div>
      </div>

      {/* Inline AI GSTIN Lookup Mode */}
      {gstinMode && onGstinAutofill && (
        <div className="border-b border-border bg-badge-ai/20 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-badge-ai-foreground">
              <SparklesIcon className="size-3.5" />
              <span>Auto-fill Client from 15-Digit GSTIN</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setGstinMode(false)}
              aria-label="Close GSTIN lookup"
            >
              <XIcon className="size-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Input
              size="sm"
              maxLength={15}
              value={gstinValue}
              onChange={(e) => {
                setGstinValue(e.target.value.toUpperCase());
                setGstinError(null);
              }}
              placeholder="e.g. 27AABCU9603R1ZM"
              className="flex-1 tabular-nums uppercase"
            />
            <Button
              type="button"
              variant="ai-solid"
              size="sm"
              disabled={isLookingUp}
              onClick={() => onRunGstinLookup()}
            >
              {isLookingUp ? "Filling…" : "Fill"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-caption text-muted-foreground">Try:</span>
            {Object.entries(SAMPLE_GSTIN_DIRECTORY).map(([code, meta]) => (
              <Button
                key={code}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setGstinValue(code);
                  onRunGstinLookup(code);
                }}
                className="h-(--control-h-compact) rounded-full px-2.5 text-caption tabular-nums"
              >
                {meta.name.split(" ")[0]} ({code.slice(0, 2)})
              </Button>
            ))}
          </div>
          {gstinError && (
            <p className="text-caption font-medium text-destructive">{gstinError}</p>
          )}
        </div>
      )}

      {/* Quick Row: Walk-in / Cash Customer */}
      {allowWalkIn && (
        <div className="border-b border-border p-1.5">
          <Button
            type="button"
            variant="ghost"
            onClick={onSelectWalkIn}
            className={cn(
              "h-auto w-full justify-between rounded-control px-2.5 py-2 text-left font-normal hover:bg-surface-hover",
              selectedPartyId === "walk-in" && "bg-badge-success/40",
            )}
          >
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 items-center justify-center rounded-full bg-badge-success text-badge-success-foreground">
                <UserIcon className="size-3.5" />
              </div>
              <div className="flex flex-col items-start">
                <span className="text-body font-medium text-foreground">
                  Walk-in / Cash Customer
                </span>
                <span className="text-caption text-muted-foreground">
                  B2C over-the-counter supply
                </span>
              </div>
            </div>
            {selectedPartyId === "walk-in" && (
              <CheckIcon className="size-4 text-success" />
            )}
          </Button>
        </div>
      )}

      {/* Party Directory List */}
      <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
        {filteredParties.length === 0 ? (
          <div className="px-3 py-5 text-center text-caption text-muted-foreground">
            No matching {roleNoun.toLowerCase()}s found.
          </div>
        ) : (
          filteredParties.map((party) => {
            const isSelected = party.id === selectedPartyId;
            return (
              <Button
                key={party.id}
                type="button"
                variant="ghost"
                onClick={() => onSelectParty(party)}
                className={cn(
                  "h-auto w-full justify-between rounded-control px-2.5 py-2 text-left font-normal hover:bg-surface-hover",
                  isSelected && "bg-surface-secondary",
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-caption font-semibold text-foreground">
                    {party.gstin ? (
                      <BuildingIcon className="size-3.5 text-muted-foreground" />
                    ) : (
                      getInitials(party.name)
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="truncate max-w-full text-body font-medium text-foreground">
                      {party.name}
                    </span>
                    <span className="truncate max-w-full text-caption text-muted-foreground tabular-nums">
                      {party.gstin
                        ? `${party.gstin}${party.stateCode ? ` · ${formatStateLabel(party.stateCode)}` : ""}`
                        : party.stateCode
                          ? formatStateLabel(party.stateCode)
                          : "Unregistered / Consumer"}
                    </span>
                  </div>
                </div>
                {isSelected && <CheckIcon className="size-4 shrink-0 text-primary" />}
              </Button>
            );
          })
        )}
      </div>

      {/* Sticky Footer Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-secondary p-2">
        {onOpenCreateParty && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenCreateParty}
            className="h-(--control-h-compact) rounded-control gap-1.5 text-caption font-semibold text-info-foreground hover:bg-surface"
          >
            <PlusIcon className="size-3.5" />
            <span>Create a {roleNoun}</span>
          </Button>
        )}
        {onGstinAutofill && !gstinMode && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setGstinMode(true)}
            className="h-(--control-h-compact) rounded-control gap-1.5 text-caption font-semibold text-badge-ai-foreground hover:bg-badge-ai/30"
          >
            <SparklesIcon className="size-3.5" />
            <span>Auto-fill GSTIN</span>
          </Button>
        )}
      </div>
    </PopoverContent>
  );
}
