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
} from "@/modules/transactions/components/entry-flow/indian-states";
import { validateGstin } from "@indisoftpro/tax";
import { InlineTextarea } from "./InlineTextarea";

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
  gstinStatus?: string | null;
  gstTaxpayerType?: string | null;
  gstRegistrationType?: string | null;
  itcRiskStatus?: string | null;
  section?: string;
  groupName?: string | null;
}

export interface GstinAutofillPayload {
  gstin: string;
  name: string;
  legalName?: string;
  pan?: string | null;
  stateCode: string;
  address: string;
  gstinStatus?: string | null;
  gstTaxpayerType?: string | null;
  gstConstitution?: string | null;
  gstRegistrationType?: string | null;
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
  allowOwner?: boolean;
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
  allowOwner = true,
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
  const hasExternalLayout =
    entities !== undefined && onBillingAddressChange === undefined;
  const showBillingEditor = typeof onBillingAddressChange === "function";
  const showShipToControls = Boolean(
    allowShipTo &&
    typeof onToggleShipTo === "function" &&
    typeof onShippingAddressChange === "function",
  );

  const isWalkIn = activeSelectedId === "walk-in";
  const selectedParty = React.useMemo(
    () =>
      isWalkIn || activeSelectedId === "owner"
        ? null
        : (resolvedParties.find((p) => p.id === activeSelectedId) ?? null),
    [isWalkIn, resolvedParties, activeSelectedId],
  );
  const isOwner =
    activeSelectedId === "owner" ||
    selectedParty?.name === "Owner / Proprietor";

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
    const seenNames = new Set<string>();
    const directory = resolvedParties.filter((p) => {
      const lower = p.name.trim().toLowerCase();
      if (allowOwner && lower === "owner / proprietor") return false;
      if (
        allowWalkIn &&
        (lower === "walk-in / cash customer" || lower === "walk-in customer")
      ) {
        return false;
      }
      if (seenNames.has(lower)) return false;
      seenNames.add(lower);
      return true;
    });
    const q = searchQuery.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.gstin && p.gstin.toLowerCase().includes(q)) ||
        (p.stateCode && p.stateCode.toLowerCase().includes(q)) ||
        (p.section && p.section.toLowerCase().includes(q)) ||
        (p.groupName && p.groupName.toLowerCase().includes(q)),
    );
  }, [allowOwner, allowWalkIn, resolvedParties, searchQuery]);

  const handleRunGstinLookup = async (rawInput?: string) => {
    const candidate = (rawInput ?? gstinValue).trim().toUpperCase();
    const check = validateGstin(candidate);
    if (!candidate || !check.valid || !check.stateCode) {
      setGstinError(check.reason || "Enter a valid 15-character GSTIN.");
      return;
    }

    setGstinError(null);
    setIsLookingUp(true);
    try {
      const stateName =
        check.stateName ??
        INDIAN_STATES.find((s) => s.code === check.stateCode)?.name ??
        `State ${check.stateCode}`;
      const existing = resolvedParties.find(
        (p) => p.gstin?.trim().toUpperCase() === candidate,
      );

      let livePayload: Partial<GstinAutofillPayload> = {};
      try {
        const res = await fetch("/api/gstin/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gstin: candidate, includeTrack: true }),
        });
        if (res.ok) {
          const live = (await res.json()) as {
            legalName?: string | null;
            tradeName?: string | null;
            pan?: string | null;
            stateCode?: string | null;
            address?: string | null;
            status?: string | null;
            taxpayerType?: string | null;
            constitution?: string | null;
            isComposition?: boolean;
          };
          livePayload = {
            legalName: live.legalName || live.tradeName || undefined,
            name: live.legalName || live.tradeName || undefined,
            pan: live.pan || undefined,
            stateCode: live.stateCode || check.stateCode,
            address: live.address || stateName,
            gstinStatus: live.status || undefined,
            gstTaxpayerType: live.taxpayerType || undefined,
            gstConstitution: live.constitution || undefined,
            gstRegistrationType: live.isComposition ? "composition" : "regular",
          };
        }
      } catch {
        // Offline / unauthenticated fallback keeps local checksum-derived autofill working.
      }

      const resolvedName =
        existing?.name ??
        livePayload.legalName ??
        `GSTIN Party (${candidate.slice(2, 12)})`;
      const payload: GstinAutofillPayload = {
        gstin: candidate,
        name: resolvedName,
        legalName: resolvedName,
        pan: livePayload.pan ?? check.pan ?? null,
        stateCode: livePayload.stateCode ?? check.stateCode,
        address: livePayload.address ?? stateName,
        gstinStatus: livePayload.gstinStatus ?? null,
        gstTaxpayerType: livePayload.gstTaxpayerType ?? null,
        gstConstitution: livePayload.gstConstitution ?? null,
        gstRegistrationType: livePayload.gstRegistrationType ?? null,
        creditPeriodDays: 30,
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
            <span className="text-th tracking-wider text-paper-muted">
              {label}
            </span>
          )}
          {aiFilled && (
            <Badge
              variant="ai-light"
              radius="full"
              className="voucher-no-print"
            >
              <SparklesIcon className="size-3" />
              <span>AI Auto-filled</span>
            </Badge>
          )}
        </div>
      )}

      {/* Selected Party Details (Clean FreshBooks Resting Typography) */}
      {selectedParty || isWalkIn || isOwner ? (
        <div
          className={cn(
            "flex flex-col gap-1.5 rounded-control transition-colors",
            aiFilled &&
              "bg-badge-ai/20 p-1.5 -m-1.5 ring-1 ring-badge-ai-border/70",
          )}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-badge-info text-caption font-semibold text-badge-info-foreground">
              {isWalkIn ? (
                <UserIcon className="size-3.5" />
              ) : isOwner ? (
                <BuildingIcon className="size-3.5" />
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
                      variant="tertiary"
                      data-testid="party-selector-trigger"
                      className={cn(
                        "h-auto min-h-0 max-w-full justify-start whitespace-normal rounded-control border-0 bg-transparent px-1.5 py-0.5 -mx-1.5 text-left text-heading-sm text-paper-foreground shadow-none transition-colors hover:bg-paper-accent/70 hover:ring-1 hover:ring-dashed hover:ring-border-strong",
                        open && "bg-surface shadow-input-focus",
                      )}
                    />
                  }
                >
                  <span className="wrap-break-word text-left">
                    {isWalkIn
                      ? "Walk-in / Cash Customer"
                      : isOwner
                        ? "Owner / Proprietor"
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
                  isOwnerSelected={isOwner}
                  roleNoun={roleNoun}
                  allowWalkIn={allowWalkIn}
                  allowOwner={allowOwner}
                  onSelectWalkIn={() => {
                    handleSelectId("walk-in");
                    setOpen(false);
                  }}
                  onSelectOwner={() => {
                    handleSelectId("owner");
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
              ) : isOwner ? (
                <span className="text-caption text-paper-muted">
                  Business owner capital / drawings account
                </span>
              ) : (
                <>
                  {selectedParty?.gstin && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-caption text-paper-muted tabular-nums">
                        GSTIN {selectedParty.gstin}
                      </span>
                      {selectedParty.gstinStatus &&
                        [
                          "cancelled",
                          "canceled",
                          "suspended",
                          "inactive",
                        ].includes(selectedParty.gstinStatus.toLowerCase()) && (
                          <Badge
                            variant="destructive-light"
                            className="text-xs"
                          >
                            GSTIN {selectedParty.gstinStatus}
                          </Badge>
                        )}
                      {(selectedParty.gstRegistrationType?.toLowerCase() ===
                        "composition" ||
                        selectedParty.gstTaxpayerType
                          ?.toLowerCase()
                          .includes("composition")) && (
                        <Badge variant="warning-light" className="text-xs">
                          Composition · No ITC
                        </Badge>
                      )}
                      {selectedParty.itcRiskStatus === "itc_at_risk" && (
                        <Badge variant="destructive-light" className="text-xs">
                          ITC at Risk (GSTR-1 Pending)
                        </Badge>
                      )}
                    </div>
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
              variant="tertiary"
              size="sm"
              onClick={() => setOpen(true)}
              className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
            >
              Change {roleNoun}
            </Button>
            {handleCreateParty && !isWalkIn && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => handleCreateParty("")}
                className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                + New {roleNoun}
              </Button>
            )}
            <Button
              type="button"
              variant="tertiary"
              size="sm"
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
                variant="tertiary"
                size="sm"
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
        <div
          data-print-empty="true"
          className="flex flex-col items-start gap-1.5 voucher-no-print print:hidden"
        >
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <Button
                  id={id}
                  type="button"
                  variant="tertiary"
                  data-testid="party-selector-trigger"
                  aria-invalid={resolvedInvalid || Boolean(error)}
                  className={cn(
                    "gap-1 text-caption font-medium text-info-foreground",
                    resolvedInvalid || Boolean(error)
                      ? "bg-badge-critical/35 text-destructive ring-1 ring-destructive"
                      : "text-info-foreground hover:bg-paper-accent",
                    open && "bg-surface text-foreground shadow-input-focus",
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
              isOwnerSelected={isOwner}
              roleNoun={roleNoun}
              allowWalkIn={allowWalkIn}
              allowOwner={allowOwner}
              onSelectWalkIn={() => {
                handleSelectId("walk-in");
                setOpen(false);
              }}
              onSelectOwner={() => {
                handleSelectId("owner");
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
            {canRepeatLastSale && onRepeatLastSale && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={onRepeatLastSale}
                className="h-auto p-0 text-caption font-medium text-info-foreground no-underline hover:underline"
              >
                Repeat last sale
              </Button>
            )}
          </div>

          {(resolvedInvalid || error) && (
            <span
              id="party-error-msg"
              className="text-caption font-medium text-destructive"
            >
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
  isOwnerSelected: boolean;
  roleNoun: string;
  allowWalkIn: boolean;
  allowOwner: boolean;
  onSelectWalkIn: () => void;
  onSelectOwner: () => void;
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
  isOwnerSelected,
  roleNoun,
  allowWalkIn,
  allowOwner,
  onSelectWalkIn,
  onSelectOwner,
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
      className="w-96 max-w-none rounded-popover border-0 gap-0 bg-popover p-0 overflow-hidden text-popover-foreground shadow-popover"
    >
      {/* Search Header */}
      <div className="relative h-9 border-b border-border">
        <div className="flex items-center justify-center size-9 absolute pointer-events-none">
          <SearchIcon className="size-4 text-muted-foreground" />
        </div>
        <Input
          ref={searchRef}
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          unstyled
          placeholder={`Search ${roleNoun.toLowerCase()} by name or GSTIN`}
          className="h-full ps-9 pe-3 py-2 [&>input]:text-label"
        />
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
              variant="tertiary"
              size="icon"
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
              placeholder="15-character GSTIN"
              className="flex-1 tabular-nums uppercase"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isLookingUp}
              onClick={() => onRunGstinLookup()}
            >
              {isLookingUp ? "Validating…" : "Verify & Fill"}
            </Button>
          </div>
          <p className="text-caption text-muted-foreground">
            Validates the 15-character GSTIN Mod-36 checksum, extracts PAN &amp;
            state code, and pre-fills party details.
          </p>
          {gstinError && (
            <p className="text-caption font-medium text-destructive">
              {gstinError}
            </p>
          )}
        </div>
      )}

      {/* Quick Rows: Walk-in / Cash Customer & Owner */}
      {(allowWalkIn || allowOwner) && (
        <div className="border-b border-border p-1.5 space-y-0.5">
          {allowWalkIn && (
            <Button
              type="button"
              variant="tertiary"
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
          )}
          {allowOwner && (
            <Button
              type="button"
              variant="tertiary"
              onClick={onSelectOwner}
              className={cn(
                "h-auto w-full justify-between rounded-control px-2.5 py-2 text-left font-normal hover:bg-surface-hover",
                isOwnerSelected && "bg-badge-info/40",
              )}
            >
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-full bg-badge-info text-badge-info-foreground">
                  <BuildingIcon className="size-3.5" />
                </div>
                <div className="flex flex-col items-start">
                  <span className="text-body font-medium text-foreground">
                    Owner / Proprietor
                  </span>
                  <span className="text-caption text-muted-foreground">
                    Business owner capital &amp; drawings account
                  </span>
                </div>
              </div>
              {isOwnerSelected && <CheckIcon className="size-4 text-success" />}
            </Button>
          )}
        </div>
      )}

      {/* Party / Ledger Directory List */}
      <div className="max-h-60 overflow-y-auto p-1.5 flex flex-col gap-0.5">
        {filteredParties.length === 0 ? (
          <div className="px-3 py-5 text-center text-caption text-muted-foreground">
            No matching {roleNoun.toLowerCase()}s found.
          </div>
        ) : (
          filteredParties.map((party, idx) => {
            const isSelected = party.id === selectedPartyId;
            const prevSection =
              idx > 0 ? filteredParties[idx - 1]?.section : undefined;
            const showSectionHeader = Boolean(
              party.section &&
              party.section !== prevSection &&
              filteredParties.some(
                (p) => p.section && p.section !== party.section,
              ),
            );
            return (
              <React.Fragment key={party.id}>
                {showSectionHeader && (
                  <div className="px-2.5 pt-2 pb-0.5 text-xs font-medium text-muted-foreground">
                    {party.section}
                  </div>
                )}
                <Button
                  type="button"
                  variant="tertiary"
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
                            : party.groupName
                              ? party.groupName
                              : "Unregistered / Consumer"}
                      </span>
                    </div>
                  </div>
                  {isSelected && (
                    <CheckIcon className="size-4 shrink-0 text-primary" />
                  )}
                </Button>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Sticky Footer Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-secondary p-2">
        {onOpenCreateParty && (
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={onOpenCreateParty}
            className="h-control-compact rounded-control gap-1.5 text-caption font-semibold text-info-foreground hover:bg-surface"
          >
            <PlusIcon className="size-3.5" />
            <span>Create a {roleNoun}</span>
          </Button>
        )}
      </div>
    </PopoverContent>
  );
}
