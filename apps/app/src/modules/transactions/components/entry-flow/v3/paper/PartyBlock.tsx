"use client";

import * as React from "react";
import type { FlowAccount } from "@coridawn/services/transactions";
import { Button } from "@coridawn/ui/components/ui/button";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  HelpCircleIcon,
  RefreshCwIcon,
  TruckIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import { useOptionalShell } from "@/components/shell/shell-context";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InlineCombobox,
  InlineEntityCombobox,
  InlineTextarea,
  PolarisActionPill,
  type EntityOption,
  type GstinAutofillPayload,
} from "@/components/voucher/inline-fields";
import { INDIAN_STATES } from "../../indian-states";
import type { VoucherBlueprint } from "../blueprints/types";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";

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
  templateId?: string;
  onGstinAutofill?: (payload: GstinAutofillPayload) => void;
  aiFilledParty?: boolean;
  aiFilledPoS?: boolean;
  /** Render crisp tactile input styling for Voucher Studio Edit mode. */
  workspaceMode?: boolean;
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
  templateId = "modern-gst-a4",
  onGstinAutofill,
  aiFilledParty = false,
  aiFilledPoS = false,
  workspaceMode = false,
  className,
}: PartyBlockProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const shell = useOptionalShell();
  const isFounderSimple = shell ? shell.isFounderSimple : true;

  const entities: EntityOption[] = React.useMemo(
    () =>
      parties.map((p) => ({
        id: p.id,
        name: p.name,
        gstin: p.gstin,
        stateCode: p.stateCode,
        balance: p.balance,
        gstinStatus: p.gstinStatus,
        gstTaxpayerType: p.gstTaxpayerType,
        gstRegistrationType: p.gstRegistrationType,
        itcRiskStatus: p.gstReturnStatus?.itcRiskStatus ?? null,
      })),
    [parties],
  );

  const stateOptions = React.useMemo(
    () =>
      INDIAN_STATES.map((s) => ({
        value: s.code,
        label: `${s.code} - ${s.name}`,
        hint: s.code === companyStateCode ? "Intra-State" : "Inter-State",
        keywords: `${s.name} ${s.code}`,
      })),
    [companyStateCode],
  );

  if (blueprint.partyRole === "none") {
    return null;
  }

  const effectiveCompanyState = companyStateCode || "";
  const effectivePoS = placeOfSupplyStateCode || effectiveCompanyState;
  const isInterState = Boolean(
    effectivePoS &&
    effectiveCompanyState &&
    effectivePoS !== effectiveCompanyState,
  );

  const isThermal = isThermalTemplate(canonicalTemplate);
  const blockTitle =
    canonicalTemplate === "minimal-service-proforma"
      ? "Prepared For"
      : canonicalTemplate === "classic-tally-gst"
        ? "Buyer (Bill To)"
        : isThermal
          ? "Customer"
          : blueprint.partyLabel || "Billed To";

  if (isThermal) {
    return (
      <section
        data-testid="paper-party-block"
        data-template-party={canonicalTemplate}
        className={cn(
          "flex flex-col gap-1.5 border-b border-solid border-paper-border pb-2.5 text-caption tabular-nums",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-caption text-paper-muted">{blockTitle}:</span>
          <InlineEntityCombobox
            id="party-picker-button"
            label={blockTitle}
            entities={entities}
            selectedId={selectedPartyId}
            onSelect={onSelectPartyId}
            onCreateClient={onOpenCreateParty}
            onGstinAutofill={onGstinAutofill}
            allowWalkIn
            allowOwner
            invalid={isInvalid || Boolean(error)}
            aiFilled={aiFilledParty}
          />
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="text-caption text-paper-muted">PoS:</span>
          <InlineCombobox
            id="place-of-supply-select"
            ariaLabel="Place of supply"
            value={effectivePoS}
            options={stateOptions}
            onChange={onPlaceOfSupplyChange}
            valueClassName="tabular-nums text-caption"
            align="end"
            aiFilled={aiFilledPoS}
          />
        </div>
        {error && (
          <p className="text-caption font-medium text-destructive">{error}</p>
        )}
      </section>
    );
  }

  return (
    <section
      data-testid="paper-party-block"
      data-template-party={canonicalTemplate}
      className={cn(
        "flex flex-col gap-2.5 print:gap-1",
        canonicalTemplate === "classic-tally-gst" &&
          "border border-paper-foreground p-3 print:p-2",
        className,
      )}
    >
      {/* Top Row: Label + Repeat last sale */}
      <div className="flex items-center justify-between gap-1">
        <span
          className={cn(
            workspaceMode
              ? "text-xs font-medium text-foreground/80"
              : "text-label text-paper-label",
          )}
        >
          {blockTitle}
        </span>
        {canRepeatLastSale && onRepeatLastSale && (
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={onRepeatLastSale}
            className="h-6 gap-1 px-2 text-caption text-info-foreground hover:bg-info-soft/60 voucher-no-print"
          >
            <RefreshCwIcon className="size-3" />
            <span>Repeat last sale</span>
          </Button>
        )}
      </div>

      {/* FreshBooks 3-state inline Party / Client Combobox */}
      <div
        data-print-empty={!selectedPartyId ? "true" : undefined}
        className={cn(
          workspaceMode &&
            "flex min-h-9 items-center rounded-lg bg-card px-2.5 shadow-input focus-within:shadow-input-focus",
        )}
      >
        <InlineEntityCombobox
          id="party-picker-button"
          label={blockTitle}
          placeholder={
            blueprint.partyRole === "supplier"
              ? "Select a Supplier or Enter GSTIN"
              : "Select a Client or Enter GSTIN"
          }
          entities={entities}
          selectedId={selectedPartyId}
          onSelect={onSelectPartyId}
          onCreateClient={onOpenCreateParty}
          onGstinAutofill={onGstinAutofill}
          allowWalkIn
          allowOwner
          invalid={isInvalid || Boolean(error)}
          aiFilled={aiFilledParty}
        />
      </div>

      {error && (
        <p className="text-caption font-medium text-destructive">{error}</p>
      )}

      {/* Editable Billing Address */}
      {selectedPartyId && (
        <InlineTextarea
          ariaLabel="Billing address"
          value={billingAddress}
          placeholder="Add billing street address, city & PIN..."
          onChange={onBillingAddressChange}
          minRows={2}
          maxRows={4}
          valueClassName="text-caption leading-relaxed text-paper-muted"
        />
      )}

      {/* Place of Supply & Dynamic Supply Type Badge */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="inline-flex items-center gap-1 text-caption text-paper-muted">
          <span>Place of Supply:</span>
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  aria-label="What is Place of Supply?"
                  className="size-4 rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground voucher-no-print"
                >
                  <HelpCircleIcon className="size-3" aria-hidden="true" />
                </Button>
              }
            />
            <PopoverPopup
              align="start"
              className="w-64 p-2.5 text-xs leading-relaxed text-foreground"
            >
              The buyer&apos;s state determines GST type: same state splits into
              CGST + SGST; a different state uses IGST.
            </PopoverPopup>
          </Popover>
        </span>
        <InlineCombobox
          id="place-of-supply-select"
          ariaLabel="Place of supply"
          value={effectivePoS}
          options={stateOptions}
          onChange={onPlaceOfSupplyChange}
          searchPlaceholder="Search state or code..."
          valueClassName={cn(
            "text-xs font-medium text-foreground",
            workspaceMode &&
              "rounded-md bg-surface-secondary/70 px-2 py-0.5 hover:bg-surface-hover",
          )}
          aiFilled={aiFilledPoS}
        />
        <Badge
          variant={isInterState ? "info-light" : "success-light"}
          className="text-badge print:hidden"
        >
          {isFounderSimple
            ? isInterState
              ? "Different state → IGST"
              : "Same state → CGST + SGST"
            : isInterState
              ? "Inter-State · IGST"
              : "Intra-State · CGST + SGST"}
        </Badge>
        <span className="hidden print:inline text-caption text-paper-muted">
          · {isInterState ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)"}
        </span>
      </div>

      {/* Ship To / Consignee Address (Optional Chip + Inline Editor) */}
      {blueprint.hasShipTo && (
        <div className="pt-0.5">
          {hasShipTo ? (
            <div className="rounded-control border border-paper-border/80 bg-paper-accent/40 p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-paper-foreground">
                  <TruckIcon className="size-3.5 text-paper-muted" />
                  <span>
                    {canonicalTemplate === "classic-tally-gst"
                      ? "Consignee (Ship To)"
                      : "Ship To"}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={() => onToggleShipTo(false)}
                  aria-label="Remove shipping address"
                  className="text-paper-muted hover:text-paper-foreground voucher-no-print"
                >
                  <XIcon className="size-3.5" />
                </Button>
              </div>
              <InlineTextarea
                ariaLabel="Shipping address"
                value={shippingAddress}
                placeholder="Enter consignee / delivery address..."
                onChange={onShippingAddressChange}
                minRows={2}
                maxRows={4}
                valueClassName="text-caption leading-relaxed text-paper-muted"
              />
            </div>
          ) : (
            <div className="voucher-no-print print:hidden">
              <PolarisActionPill
                icon={<TruckIcon className="size-3.5" />}
                label="Add Shipping Address"
                onClick={() => onToggleShipTo(true)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
