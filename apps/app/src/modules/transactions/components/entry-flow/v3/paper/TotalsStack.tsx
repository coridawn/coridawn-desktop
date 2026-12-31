"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { amountToWordsINR } from "@coridawn/i18n";
import { TDS_TCS_RULES } from "@coridawn/tax";
import type { ChargeMasterRow } from "@coridawn/services/charges";
import { Button } from "@coridawn/ui/components/ui/button";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { PlusIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InlineCurrencyInput,
  InlineNumberInput,
  PolarisActionPill,
} from "@/components/voucher/inline-fields";
import { DuplicateNameWarning } from "@/components/patterns/duplicate-name-warning";
import { createChargeMasterAction } from "@/app/(shell)/charges/actions";
import { formatInr } from "../../indian-states";
import type { ChargeItemInput } from "../../../../hooks/useVoucherCalculations";
import type { FlowPreview } from "@coridawn/services/transactions";
import type { DocumentComputedOutput } from "@coridawn/services/transactions/document-engine";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";

export interface TotalsStackProps {
  subtotal: string;
  preview: FlowPreview | null;
  computedTotals?: DocumentComputedOutput["totals"];
  discount: string;
  onDiscountChange: (disc: string) => void;
  discountMode?: "amount" | "percent";
  onDiscountModeChange?: (mode: "amount" | "percent") => void;
  effectiveDiscountAmount?: string;
  charges: ChargeItemInput[];
  onChargesChange: (c: ChargeItemInput[]) => void;
  availableCharges?: ChargeMasterRow[];
  onChargeCreated?: (c: ChargeMasterRow) => void;
  chargeLedgerOptions?: Array<{ id: string; name: string }>;
  isPurchaseFlow?: boolean;
  tdsRate: string;
  onTdsRateChange: (rate: string) => void;
  tdsSectionCode?: string;
  onTdsSectionChange?: (code: string) => void;
  tdsEffectiveRate?: string;
  tdsPanMissing?: boolean;
  tdsWarning?: string | null;
  tcsRate: string;
  onTcsRateChange: (rate: string) => void;
  tcsSectionCode?: string;
  onTcsSectionChange?: (code: string) => void;
  tcsEffectiveRate?: string;
  tcsPanMissing?: boolean;
  tcsWarning?: string | null;
  landedCostTotal?: string;
  roundOff: string;
  onRoundOffChange: (ro: string) => void;
  autoRoundOff?: boolean;
  onAutoRoundOffChange?: (enabled: boolean) => void;
  workspaceMode?: boolean;
  total: string;
  isInterState?: boolean;
  taxInclusive?: boolean;
  reverseCharge?: boolean;
  amountPaid?: string;
  onAmountPaidChange?: (amt: string) => void;
  settlementMode?: "on_credit" | "paid_full" | "partly_paid";
  onSettlementModeChange?: (
    mode: "on_credit" | "paid_full" | "partly_paid",
  ) => void;
  settlementCashAccountId?: string;
  onSettlementCashAccountChange?: (accountId: string) => void;
  cashAccounts?: Array<{ id: string; name: string }>;
  settlementLabel?: string;
  balanceDue?: string;
  balanceInWords?: string;
  templateId?: string;
  aiFilledDiscount?: boolean;
  className?: string;
}

export function TotalsStack({
  subtotal,
  preview,
  computedTotals,
  discount,
  onDiscountChange,
  discountMode = "amount",
  onDiscountModeChange,
  effectiveDiscountAmount,
  charges,
  onChargesChange,
  availableCharges = [],
  onChargeCreated,
  chargeLedgerOptions = [],
  isPurchaseFlow = false,
  tdsRate,
  onTdsRateChange,
  tdsSectionCode = "",
  onTdsSectionChange,
  tdsEffectiveRate,
  tdsPanMissing = false,
  tdsWarning = null,
  tcsRate,
  onTcsRateChange,
  tcsSectionCode = "",
  onTcsSectionChange,
  tcsEffectiveRate,
  tcsPanMissing = false,
  tcsWarning = null,
  landedCostTotal,
  roundOff,
  onRoundOffChange,
  autoRoundOff = true,
  onAutoRoundOffChange,
  workspaceMode = false,
  total,
  isInterState = false,
  taxInclusive = false,
  reverseCharge = false,
  amountPaid = "0.00",
  onAmountPaidChange,
  settlementMode,
  onSettlementModeChange,
  settlementCashAccountId,
  onSettlementCashAccountChange,
  cashAccounts = [],
  settlementLabel = "Payment received now",
  balanceDue,
  balanceInWords,
  templateId = "modern-gst-a4",
  aiFilledDiscount = false,
  className,
}: TotalsStackProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const isThermal = isThermalTemplate(canonicalTemplate);
  const isClassic = canonicalTemplate === "classic-tally-gst";

  const hasInitialDiscount = Number(discount || 0) > 0;
  const [showDiscount, setShowDiscount] = React.useState(hasInitialDiscount);
  const [showCharges, setShowCharges] = React.useState(charges.length > 0);
  const [showTds, setShowTds] = React.useState(Number(tdsRate || 0) > 0);
  const [showTcs, setShowTcs] = React.useState(Number(tcsRate || 0) > 0);

  React.useEffect(() => {
    if (Number(discount || 0) > 0) setShowDiscount(true);
  }, [discount]);

  React.useEffect(() => {
    if (charges.length > 0) setShowCharges(true);
  }, [charges.length]);

  const taxStats = React.useMemo(() => {
    if (computedTotals) {
      return {
        cgst: Number(computedTotals.cgstTotal || 0),
        sgst: Number(computedTotals.sgstTotal || 0),
        igst: Number(computedTotals.igstTotal || 0),
        totalTax: Number(computedTotals.totalTax || 0),
      };
    }

    if (!preview?.lines) {
      return { cgst: 0, sgst: 0, igst: 0, totalTax: 0 };
    }

    let cgst = new Decimal(0);
    let sgst = new Decimal(0);
    let igst = new Decimal(0);

    for (const line of preview.lines) {
      const name = (line.ledgerName || "").toUpperCase();
      const cr = new Decimal(line.credit || "0");
      if (name.includes("CGST")) cgst = cgst.plus(cr);
      else if (name.includes("SGST")) sgst = sgst.plus(cr);
      else if (name.includes("IGST")) igst = igst.plus(cr);
    }

    const totalTax = cgst.plus(sgst).plus(igst);
    return {
      cgst: cgst.toNumber(),
      sgst: sgst.toNumber(),
      igst: igst.toNumber(),
      totalTax: totalTax.toNumber(),
    };
  }, [computedTotals, preview]);

  const netDiscountValue = React.useMemo(() => {
    if (effectiveDiscountAmount !== undefined) {
      return Number(effectiveDiscountAmount || 0);
    }
    const raw = Number(discount || 0);
    if (discountMode === "percent") {
      try {
        return new Decimal(subtotal || "0")
          .times(new Decimal(discount || "0"))
          .div(100)
          .toDecimalPlaces(2)
          .toNumber();
      } catch {
        return 0;
      }
    }
    return raw;
  }, [effectiveDiscountAmount, discount, discountMode, subtotal]);

  const computedTotalNum = Number(total || 0);
  const paidNum = Number(amountPaid || 0);
  const dueNum =
    balanceDue !== undefined
      ? Number(balanceDue || 0)
      : Math.max(0, computedTotalNum - paidNum);

  const amountWordsText = React.useMemo(() => {
    if (balanceInWords) return balanceInWords;
    try {
      return amountToWordsINR(String(dueNum.toFixed(2)));
    } catch {
      return "Indian Rupees Zero Only";
    }
  }, [balanceInWords, dueNum]);

  const [chargeDialogOpen, setChargeDialogOpen] = React.useState(false);
  const [newChargeName, setNewChargeName] = React.useState("");
  const [newChargeLedgerId, setNewChargeLedgerId] = React.useState(
    () => chargeLedgerOptions[0]?.id ?? "",
  );
  const [newChargeGstHandling, setNewChargeGstHandling] = React.useState<
    "follow_principal" | "sac_rate" | "none"
  >("follow_principal");
  const [newChargeSac, setNewChargeSac] = React.useState("996511");
  const [newChargeRate, setNewChargeRate] = React.useState("18.00");
  const [newChargeLanded, setNewChargeLanded] = React.useState(isPurchaseFlow);
  const [newChargeBasis, setNewChargeBasis] = React.useState<
    "value" | "qty" | "weight"
  >("value");
  const [chargeCreateError, setChargeCreateError] = React.useState<
    string | null
  >(null);
  const [creatingCharge, setCreatingCharge] = React.useState(false);

  const tdsRules = React.useMemo(
    () => TDS_TCS_RULES.filter((r) => r.kind === "tds" && !r.isRepealed),
    [],
  );
  const tcsRules = React.useMemo(
    () => TDS_TCS_RULES.filter((r) => r.kind === "tcs"),
    [],
  );

  const handleAddCharge = () => {
    setShowCharges(true);
    const first = availableCharges[0];
    onChargesChange([
      ...charges,
      first
        ? {
            chargeMasterId: first.id,
            label: first.name,
            accountId: first.accountId,
            amount: "0.00",
            gstHandling: first.gstHandling,
            sacCode: first.sacCode,
            gstRate: first.gstRate,
            affectsLandedCost: first.affectsLandedCost,
            landedCostBasis: first.landedCostBasis,
          }
        : {
            label: "Freight & Forwarding",
            amount: "0.00",
            gstHandling: "follow_principal",
            gstRate: "18.00",
            affectsLandedCost: isPurchaseFlow,
            landedCostBasis: "value",
          },
    ]);
  };

  async function handleSaveNewCharge() {
    if (!newChargeName.trim()) {
      setChargeCreateError("Give the charge a name.");
      return;
    }
    const ledgerId = newChargeLedgerId || chargeLedgerOptions[0]?.id;
    if (!ledgerId) {
      setChargeCreateError("Select a linked ledger account.");
      return;
    }
    setCreatingCharge(true);
    setChargeCreateError(null);
    const res = await createChargeMasterAction({
      name: newChargeName.trim(),
      direction: isPurchaseFlow ? "purchase" : "both",
      accountId: ledgerId,
      gstHandling: newChargeGstHandling,
      sacCode: newChargeSac.trim() || null,
      gstRate: newChargeRate.trim() || "0.00",
      affectsLandedCost: newChargeLanded,
      landedCostBasis: newChargeBasis,
    });
    setCreatingCharge(false);
    if (!res.ok) {
      setChargeCreateError(res.error);
      return;
    }
    onChargeCreated?.(res.data);
    setShowCharges(true);
    onChargesChange([
      ...charges,
      {
        chargeMasterId: res.data.id,
        label: res.data.name,
        accountId: res.data.accountId,
        amount: "0.00",
        gstHandling: res.data.gstHandling,
        sacCode: res.data.sacCode,
        gstRate: res.data.gstRate,
        affectsLandedCost: res.data.affectsLandedCost,
        landedCostBasis: res.data.landedCostBasis,
      },
    ]);
    setNewChargeName("");
    setChargeDialogOpen(false);
  }

  const handleRequestDeposit = () => {
    if (!onAmountPaidChange || computedTotalNum <= 0) return;
    const deposit = new Decimal(computedTotalNum)
      .div(2)
      .toDecimalPlaces(2)
      .toFixed(2);
    onAmountPaidChange(deposit);
  };

  // 1. Thermal POS Tabular Totals
  if (isThermal) {
    return (
      <section
        data-testid="paper-totals-stack"
        data-template-totals={canonicalTemplate}
        data-print-keep=""
        className={cn(
          "w-full border-t border-solid border-paper-border pt-2.5 tabular-nums text-caption space-y-1.5",
          className,
        )}
      >
        <div className="flex justify-between tabular-nums">
          <span className="text-paper-muted">Subtotal</span>
          <span>{formatInr(subtotal)}</span>
        </div>

        {netDiscountValue > 0 && (
          <div className="flex justify-between tabular-nums text-success-foreground">
            <span>Discount</span>
            <span>-{formatInr(netDiscountValue.toFixed(2))}</span>
          </div>
        )}

        {isInterState || taxStats.igst > 0 ? (
          <div className="flex justify-between tabular-nums">
            <span className="text-paper-muted">IGST</span>
            <span>{formatInr(taxStats.igst.toFixed(2))}</span>
          </div>
        ) : (
          <>
            <div className="flex justify-between tabular-nums">
              <span className="text-paper-muted">CGST</span>
              <span>{formatInr(taxStats.cgst.toFixed(2))}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-paper-muted">SGST</span>
              <span>{formatInr(taxStats.sgst.toFixed(2))}</span>
            </div>
          </>
        )}

        {Number(roundOff || 0) !== 0 && (
          <div className="flex justify-between tabular-nums">
            <span className="text-paper-muted">Round Off</span>
            <span>{formatInr(roundOff)}</span>
          </div>
        )}

        <div className="flex justify-between border-y border-solid border-paper-border py-1.5 text-body font-bold tabular-nums">
          <span>TOTAL DUE</span>
          <span data-testid="totals-amount-due">
            {formatInr(dueNum.toFixed(2))}
          </span>
        </div>
      </section>
    );
  }

  // 2. Modern FreshBooks A4 / Classic Statutory GST / Minimal Service Proforma
  return (
    <section
      data-testid="paper-totals-stack"
      data-template-totals={canonicalTemplate}
      data-print-keep=""
      className={cn(
        "flex flex-col gap-3 print:gap-1.5",
        isClassic
          ? "w-full border border-paper-foreground p-4 print:p-2 bg-paper-accent/30"
          : "w-full max-w-sm ml-auto",
        className,
      )}
    >
      <div className="space-y-2 print:space-y-0.5 text-table">
        {/* Subtotal */}
        <div className="flex items-center justify-between gap-4">
          <span className="text-paper-muted font-medium">Subtotal</span>
          <span
            data-testid="totals-subtotal"
            className="pr-2 font-semibold tabular-nums text-paper-foreground"
          >
            {formatInr(subtotal)}
          </span>
        </div>

        {/* Unified Optional Modifiers Pill Strip (workspace mode) */}
        {workspaceMode && (
          <div className="flex flex-wrap items-center gap-1.5 py-0.5 voucher-no-print">
            {!showDiscount && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                shape="control"
                id="add-discount-trigger"
                onClick={() => setShowDiscount(true)}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <PlusIcon className="size-3" aria-hidden="true" />
                <span>Discount</span>
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              shape="control"
              onClick={handleAddCharge}
              className="h-7 gap-1 px-2.5 text-xs font-medium"
            >
              <PlusIcon className="size-3" aria-hidden="true" />
              <span>Charge</span>
            </Button>
            {!showTds && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                shape="control"
                onClick={() => setShowTds(true)}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <PlusIcon className="size-3" aria-hidden="true" />
                <span>TDS</span>
              </Button>
            )}
            {!showTcs && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                shape="control"
                onClick={() => setShowTcs(true)}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <PlusIcon className="size-3" aria-hidden="true" />
                <span>TCS</span>
              </Button>
            )}
          </div>
        )}

        {/* Editable discount row (% / ₹ toggle) */}
        {showDiscount ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-caption font-medium text-paper-muted">
                Discount
              </span>
              {onDiscountModeChange && (
                <div className="inline-flex rounded-control border border-paper-border bg-paper p-0.5 voucher-no-print">
                  <Button
                    type="button"
                    variant={
                      discountMode === "percent" ? "secondary" : "tertiary"
                    }
                    size="sm"
                    onClick={() => onDiscountModeChange("percent")}
                    className="h-5 px-1.5 text-caption"
                  >
                    %
                  </Button>
                  <Button
                    type="button"
                    variant={
                      discountMode === "amount" ? "secondary" : "tertiary"
                    }
                    size="sm"
                    onClick={() => onDiscountModeChange("amount")}
                    className="h-5 px-1.5 text-caption"
                  >
                    ₹
                  </Button>
                </div>
              )}
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => {
                  onDiscountChange("0");
                  setShowDiscount(false);
                }}
                aria-label="Remove discount"
                className="text-paper-muted hover:text-destructive voucher-no-print"
              >
                <XIcon className="size-3" />
              </Button>
            </div>

            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap shrink-0">
              {discountMode === "percent" ? (
                <InlineNumberInput
                  id="voucher-discount-input"
                  ariaLabel="Discount percentage"
                  value={discount}
                  onChange={onDiscountChange}
                  align="right"
                  valueClassName="tabular-nums text-caption font-semibold text-success-foreground"
                  aiFilled={aiFilledDiscount}
                />
              ) : (
                <InlineCurrencyInput
                  id="voucher-discount-input"
                  ariaLabel="Discount amount"
                  value={discount}
                  onChange={onDiscountChange}
                  align="right"
                  valueClassName="tabular-nums text-caption font-semibold text-success-foreground"
                  aiFilled={aiFilledDiscount}
                />
              )}
              {discountMode === "percent" && (
                <span className="whitespace-nowrap shrink-0 text-caption tabular-nums text-paper-muted">
                  (-{formatInr(netDiscountValue.toFixed(2))})
                </span>
              )}
            </div>
          </div>
        ) : !workspaceMode ? (
          <div className="flex items-center justify-between voucher-no-print">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              id="add-discount-trigger"
              onClick={() => setShowDiscount(true)}
              className="h-auto px-0 text-caption font-medium text-info-foreground"
            >
              Add a Discount
            </Button>
          </div>
        ) : null}

        {/* Dynamic GST Breakdown: Intra-state CGST + SGST vs Inter-state IGST */}
        {reverseCharge ? (
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-paper-muted">
              <span>GST (Reverse Charge)</span>
              <Badge variant="warning-light" className="text-badge">
                RCM
              </Badge>
            </span>
            <span
              data-testid="totals-tax"
              className="pr-2 tabular-nums text-paper-foreground"
            >
              {formatInr("0.00")}
            </span>
          </div>
        ) : isInterState || taxStats.igst > 0 ? (
          <div className="flex items-center justify-between gap-4">
            <span className="text-paper-muted">
              IGST {taxInclusive && "(Inclusive)"}
            </span>
            <span
              data-testid="totals-tax"
              className="pr-2 tabular-nums text-paper-foreground"
            >
              {formatInr(taxStats.igst.toFixed(2))}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-paper-muted">
                CGST {taxInclusive && "(Inclusive)"}
              </span>
              <span
                data-testid="totals-cgst"
                className="pr-2 tabular-nums text-paper-foreground"
              >
                {formatInr(taxStats.cgst.toFixed(2))}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-paper-muted">
                SGST {taxInclusive && "(Inclusive)"}
              </span>
              <span
                data-testid="totals-sgst"
                className="pr-2 tabular-nums text-paper-foreground"
              >
                {formatInr(taxStats.sgst.toFixed(2))}
              </span>
            </div>
          </>
        )}

        {/* Additional Charges (Ledger-backed Charge Master) */}
        {showCharges &&
          charges.map((ch, idx) => {
            const chargeItems = [
              ...availableCharges.map((c) => ({ value: c.id, label: c.name })),
              { value: "__new__", label: "+ New ledger-backed charge..." },
            ];
            const selectedChargeLabel =
              availableCharges.find((c) => c.id === ch.chargeMasterId)?.name ||
              ch.label ||
              undefined;
            return (
              <div key={idx} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <Select
                      items={chargeItems}
                      value={ch.chargeMasterId ?? "__custom__"}
                      onValueChange={(val) => {
                        if (val === "__new__") {
                          setChargeDialogOpen(true);
                          return;
                        }
                        const chosen = availableCharges.find(
                          (c) => c.id === val,
                        );
                        if (!chosen) return;
                        const next = charges.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                chargeMasterId: chosen.id,
                                label: chosen.name,
                                accountId: chosen.accountId,
                                gstHandling: chosen.gstHandling,
                                sacCode: chosen.sacCode,
                                gstRate: chosen.gstRate,
                                affectsLandedCost: chosen.affectsLandedCost,
                                landedCostBasis: chosen.landedCostBasis,
                              }
                            : item,
                        );
                        onChargesChange(next);
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        className="text-xs w-full max-w-44"
                      >
                        <SelectValue placeholder="Select charge">
                          {selectedChargeLabel}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {availableCharges.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="__new__">
                          + New ledger-backed charge...
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      onClick={() => {
                        const next = charges.filter((_, i) => i !== idx);
                        onChargesChange(next);
                        if (next.length === 0) setShowCharges(false);
                      }}
                      aria-label="Remove charge"
                      className="text-paper-muted hover:text-destructive voucher-no-print"
                    >
                      <XIcon className="size-3" />
                    </Button>
                  </div>

                  <InlineCurrencyInput
                    ariaLabel={`Charge ${idx + 1} amount`}
                    value={ch.amount}
                    onChange={(val) => {
                      const next = charges.map((item, i) =>
                        i === idx ? { ...item, amount: val } : item,
                      );
                      onChargesChange(next);
                    }}
                    align="right"
                    valueClassName="tabular-nums text-table"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground voucher-no-print">
                  <Badge variant="outline" className="text-xs">
                    {ch.gstHandling === "sac_rate"
                      ? `SAC ${ch.sacCode || "—"} (${ch.gstRate || "0"}%)`
                      : ch.gstHandling === "none"
                        ? "No GST"
                        : "Composite GST"}
                  </Badge>
                  {isPurchaseFlow && ch.affectsLandedCost && (
                    <Badge variant="info-light" className="text-xs">
                      Landed ({ch.landedCostBasis || "value"})
                    </Badge>
                  )}
                </div>
              </div>
            );
          })}

        {isPurchaseFlow && Number(landedCostTotal || 0) > 0 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground voucher-no-print">
            <span>Capitalized into Stock valuation</span>
            <span className="tabular-nums font-medium">
              {formatInr(landedCostTotal || "0.00")}
            </span>
          </div>
        )}

        {/* Statutory TDS / TCS rows (ITA 2025 Sec. 393 / 394) */}
        {(showTds || Boolean(tdsSectionCode)) && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0 flex-1 text-caption text-paper-muted">
                <Select
                  items={tdsRules.map((r) => ({
                    value: r.code,
                    label: r.label,
                  }))}
                  value={tdsSectionCode || ""}
                  onValueChange={(val) => {
                    if (!val) return;
                    const rule = tdsRules.find((r) => r.code === val);
                    onTdsSectionChange?.(val);
                    if (rule) onTdsRateChange(rule.ratePercent);
                  }}
                >
                  <SelectTrigger
                    aria-label="TDS section"
                    size="sm"
                    className="text-xs w-full max-w-48"
                  >
                    <SelectValue placeholder="Choose TDS section (Sec. 393)" />
                  </SelectTrigger>
                  <SelectContent>
                    {tdsRules.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={() => {
                    onTdsSectionChange?.("");
                    onTdsRateChange("0");
                    setShowTds(false);
                  }}
                  aria-label="Remove TDS"
                  className="text-paper-muted hover:text-destructive voucher-no-print"
                >
                  <XIcon className="size-3" />
                </Button>
              </div>
              <span className="tabular-nums text-caption font-medium text-paper-foreground">
                {tdsEffectiveRate ?? tdsRate ?? "0.00"}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs voucher-no-print">
              <Badge variant={tdsPanMissing ? "warning-light" : "outline"}>
                {isPurchaseFlow
                  ? "TDS Payable (Duties & Taxes)"
                  : "TDS Receivable (Asset)"}
              </Badge>
              {tdsWarning && (
                <Badge variant="warning-light">{tdsWarning}</Badge>
              )}
            </div>
          </div>
        )}

        {(showTcs || Boolean(tcsSectionCode)) && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0 flex-1 text-caption text-paper-muted">
                <Select
                  items={tcsRules.map((r) => ({
                    value: r.code,
                    label: r.label,
                  }))}
                  value={tcsSectionCode || ""}
                  onValueChange={(val) => {
                    if (!val) return;
                    const rule = tcsRules.find((r) => r.code === val);
                    onTcsSectionChange?.(val);
                    if (rule) onTcsRateChange(rule.ratePercent);
                  }}
                >
                  <SelectTrigger
                    aria-label="TCS section"
                    size="sm"
                    className="text-xs w-full max-w-48"
                  >
                    <SelectValue placeholder="Choose TCS section (Sec. 394)" />
                  </SelectTrigger>
                  <SelectContent>
                    {tcsRules.map((r) => (
                      <SelectItem
                        key={r.code}
                        value={r.code}
                        disabled={Boolean(r.isRepealed)}
                      >
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={() => {
                    onTcsSectionChange?.("");
                    onTcsRateChange("0");
                    setShowTcs(false);
                  }}
                  aria-label="Remove TCS"
                  className="text-paper-muted hover:text-destructive voucher-no-print"
                >
                  <XIcon className="size-3" />
                </Button>
              </div>
              <span className="tabular-nums text-caption font-medium text-paper-foreground">
                {tcsEffectiveRate ?? tcsRate ?? "0.00"}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs voucher-no-print">
              <Badge variant={tcsPanMissing ? "warning-light" : "outline"}>
                {isPurchaseFlow
                  ? "TCS Receivable (Asset)"
                  : "TCS Payable (Liability)"}
              </Badge>
              {tcsWarning && (
                <Badge variant="warning-light">{tcsWarning}</Badge>
              )}
            </div>
          </div>
        )}

        {/* Inline New Charge Master Dialog */}
        <Dialog open={chargeDialogOpen} onOpenChange={setChargeDialogOpen}>
          <DialogPopup className="max-w-md">
            <DialogHeader>
              <DialogTitle>New ledger-backed charge</DialogTitle>
              <DialogDescription>
                Link freight, packing, or handling to a real ledger with
                composite or SAC GST rules.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3 py-2">
              {chargeCreateError && (
                <p role="alert" className="text-xs text-destructive">
                  {chargeCreateError}
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-charge-name">Charge name</Label>
                <Input
                  id="new-charge-name"
                  value={newChargeName}
                  onChange={(e) => setNewChargeName(e.target.value)}
                  placeholder="e.g. Coolie & Cartage"
                />
                <DuplicateNameWarning entity="charge" name={newChargeName} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-charge-ledger">Linked ledger account</Label>
                <Select
                  items={chargeLedgerOptions.map((a) => ({
                    value: a.id,
                    label: a.name,
                  }))}
                  value={newChargeLedgerId || chargeLedgerOptions[0]?.id || ""}
                  onValueChange={(v) => v && setNewChargeLedgerId(v)}
                >
                  <SelectTrigger id="new-charge-ledger">
                    <SelectValue placeholder="Choose ledger" />
                  </SelectTrigger>
                  <SelectContent>
                    {chargeLedgerOptions.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>GST treatment (CGST Sec. 8 / 15)</Label>
                <Select
                  value={newChargeGstHandling}
                  onValueChange={(v) =>
                    v &&
                    setNewChargeGstHandling(
                      v as "follow_principal" | "sac_rate" | "none",
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="follow_principal">
                      Follow principal items (Composite)
                    </SelectItem>
                    <SelectItem value="sac_rate">Explicit SAC rate</SelectItem>
                    <SelectItem value="none">No GST / Reimbursement</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {newChargeGstHandling === "sac_rate" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="new-charge-sac">SAC code</Label>
                    <Input
                      id="new-charge-sac"
                      value={newChargeSac}
                      onChange={(e) => setNewChargeSac(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="new-charge-rate">GST %</Label>
                    <Input
                      id="new-charge-rate"
                      value={newChargeRate}
                      onChange={(e) => setNewChargeRate(e.target.value)}
                    />
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <Label htmlFor="new-charge-landed" className="text-sm">
                  Capitalize into Purchase Landed Cost
                </Label>
                <Switch
                  id="new-charge-landed"
                  checked={newChargeLanded}
                  onCheckedChange={setNewChargeLanded}
                />
              </div>
              {newChargeLanded && (
                <div className="flex flex-col gap-1.5">
                  <Label>Allocate landed cost across items by</Label>
                  <Select
                    value={newChargeBasis}
                    onValueChange={(v) =>
                      v && setNewChargeBasis(v as "value" | "qty" | "weight")
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="value">Item Value (₹)</SelectItem>
                      <SelectItem value="qty">Item Quantity</SelectItem>
                      <SelectItem value="weight">Item Weight</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setChargeDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={creatingCharge}
                onClick={handleSaveNewCharge}
                loading={creatingCharge}
              >
                Save charge
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>

        {/* Optional adjustment links (print/classic mode; workspace mode renders unified pill strip below Subtotal) */}
        {!workspaceMode && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 voucher-no-print">
            <PolarisActionPill
              icon={<PlusIcon className="size-3" />}
              label="Add Charge"
              onClick={handleAddCharge}
              className="rounded-none px-0 py-0 hover:bg-transparent hover:underline"
            />
            {!showTds && (
              <PolarisActionPill
                icon={<PlusIcon className="size-3" />}
                label="TDS"
                onClick={() => setShowTds(true)}
                className="rounded-none px-0 py-0 hover:bg-transparent hover:underline"
              />
            )}
            {!showTcs && (
              <PolarisActionPill
                icon={<PlusIcon className="size-3" />}
                label="TCS"
                onClick={() => setShowTcs(true)}
                className="rounded-none px-0 py-0 hover:bg-transparent hover:underline"
              />
            )}
          </div>
        )}

        {/* Round-off */}
        <div className="flex items-center justify-between gap-4 border-t border-paper-border pt-2">
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-caption text-paper-muted">
              Round-off
            </span>
            {onAutoRoundOffChange && (
              <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground voucher-no-print">
                <Switch
                  checked={autoRoundOff}
                  onCheckedChange={(checked) =>
                    onAutoRoundOffChange(Boolean(checked))
                  }
                  aria-label="Auto round-off"
                />
                <span>Auto</span>
              </label>
            )}
          </div>
          {autoRoundOff && onAutoRoundOffChange ? (
            <span
              data-testid="totals-round-off"
              className="pr-2 text-caption font-medium tabular-nums text-paper-muted"
            >
              {(() => {
                const d = new Decimal(roundOff || "0");
                if (d.isZero()) return formatInr("0.00");
                return d.isNegative()
                  ? `-${formatInr(d.abs().toFixed(2))}`
                  : `+${formatInr(d.toFixed(2))}`;
              })()}
            </span>
          ) : (
            <InlineCurrencyInput
              ariaLabel="Round-off adjustment"
              value={roundOff || "0.00"}
              onChange={(val) => {
                onAutoRoundOffChange?.(false);
                onRoundOffChange(val);
              }}
              align="right"
              valueClassName="tabular-nums text-caption text-paper-muted"
            />
          )}
        </div>

        {/* Total & Settlement */}
        {workspaceMode ? (
          <div className="flex flex-col gap-1 rounded-xl border border-border/70 bg-surface-secondary/75 px-3.5 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="whitespace-nowrap text-sm font-semibold text-foreground">
                Total (INR)
              </span>
              <span
                data-testid="totals-grand-total"
                className="text-xl font-bold tabular-nums text-foreground"
              >
                {formatInr(total)}
              </span>
            </div>
            <p
              data-testid="totals-amount-in-words"
              className="text-right text-xs italic leading-snug text-muted-foreground"
            >
              {amountWordsText}
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 font-semibold text-paper-foreground">
            <span className="whitespace-nowrap">Total</span>
            <span
              data-testid="totals-grand-total"
              className="pr-2 tabular-nums"
            >
              {formatInr(total)}
            </span>
          </div>
        )}

        {/* Settlement control ("Payment received now" — hidden on print) */}
        {onSettlementModeChange && workspaceMode ? (
          <div className="voucher-no-print flex flex-col gap-2.5 pt-1">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {settlementLabel}
              </span>
              <div
                role="group"
                aria-label={settlementLabel}
                className="grid grid-cols-3 gap-1 rounded-xl border border-border/60 bg-surface-secondary p-1"
              >
                {(
                  [
                    { value: "on_credit", label: "On credit" },
                    { value: "paid_full", label: "Paid in full" },
                    { value: "partly_paid", label: "Partial" },
                  ] as const
                ).map((opt) => {
                  const active = (settlementMode ?? "on_credit") === opt.value;
                  return (
                    <Button
                      key={opt.value}
                      type="button"
                      size="sm"
                      variant="tertiary"
                      aria-pressed={active}
                      onClick={() => onSettlementModeChange(opt.value)}
                      className={cn(
                        "h-8 rounded-lg px-2 text-xs",
                        active
                          ? "bg-card font-semibold text-foreground shadow-100 hover:bg-card"
                          : "font-medium text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            {settlementMode && settlementMode !== "on_credit" && (
              <div className="flex flex-col gap-2 rounded-lg bg-surface-secondary/50 p-2.5">
                {cashAccounts.length > 0 && onSettlementCashAccountChange && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      Deposit / Pay via
                    </span>
                    <Select
                      items={cashAccounts.map((ca) => ({
                        value: ca.id,
                        label: ca.name,
                      }))}
                      value={
                        settlementCashAccountId || cashAccounts[0]?.id || ""
                      }
                      onValueChange={(val) => {
                        if (val) onSettlementCashAccountChange(val);
                      }}
                    >
                      <SelectTrigger
                        className="h-8 w-40 bg-card text-xs"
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

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    Amount Paid
                  </span>
                  {onAmountPaidChange ? (
                    <InlineCurrencyInput
                      id="voucher-amount-paid-input"
                      ariaLabel="Amount paid"
                      value={amountPaid || "0.00"}
                      onChange={onAmountPaidChange}
                      align="right"
                      valueClassName="tabular-nums text-sm font-medium"
                    />
                  ) : (
                    <span className="text-sm font-medium tabular-nums text-foreground">
                      {formatInr(amountPaid)}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border pt-1.5">
                  <span className="text-xs font-medium text-foreground">
                    Balance Due
                  </span>
                  <span
                    data-testid="totals-amount-due"
                    className="text-sm font-semibold tabular-nums text-foreground"
                  >
                    {formatInr(dueNum.toFixed(2))}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {onSettlementModeChange && (
              <div className="voucher-no-print flex flex-col gap-2 rounded-md border border-paper-border bg-muted/30 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption font-medium text-paper-muted">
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
                      className="h-7 w-36 text-xs"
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
                {settlementMode &&
                  settlementMode !== "on_credit" &&
                  cashAccounts.length > 0 &&
                  onSettlementCashAccountChange && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-caption text-paper-muted">
                        Deposit / Pay via
                      </span>
                      <Select
                        items={cashAccounts.map((ca) => ({
                          value: ca.id,
                          label: ca.name,
                        }))}
                        value={
                          settlementCashAccountId || cashAccounts[0]?.id || ""
                        }
                        onValueChange={(val) => {
                          if (val) onSettlementCashAccountChange(val);
                        }}
                      >
                        <SelectTrigger
                          className="h-7 w-36 text-xs"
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
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <span className="whitespace-nowrap text-paper-muted">
                Amount Paid
              </span>
              {onAmountPaidChange ? (
                <InlineCurrencyInput
                  id="voucher-amount-paid-input"
                  ariaLabel="Amount paid"
                  value={amountPaid || "0.00"}
                  onChange={onAmountPaidChange}
                  align="right"
                  valueClassName="tabular-nums text-table"
                />
              ) : (
                <span className="pr-2 tabular-nums text-paper-muted">
                  {formatInr(amountPaid)}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Amount due (classic/print mode; workspace mode renders inside Total card above) */}
      {!workspaceMode && (
        <>
          <div className="flex items-center justify-between gap-4 border-t-3 border-double border-paper-border py-2.5 print:py-1">
            <span className="whitespace-nowrap text-body font-semibold text-info-foreground">
              Amount Due (INR)
            </span>
            <span
              data-testid="totals-amount-due"
              className="pr-2 text-heading font-bold tabular-nums text-paper-foreground"
            >
              {formatInr(dueNum.toFixed(2))}
            </span>
          </div>

          {/* Request a Deposit quick link */}
          {onAmountPaidChange && paidNum === 0 && computedTotalNum > 0 && (
            <div className="flex justify-end voucher-no-print">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={handleRequestDeposit}
                className="h-auto px-0 text-caption font-medium text-info-foreground"
              >
                Request a Deposit (50%)
              </Button>
            </div>
          )}

          {/* Amount in Words */}
          <p
            data-testid="totals-amount-in-words"
            className="text-right text-caption italic leading-snug text-paper-muted"
          >
            {amountWordsText}
          </p>
        </>
      )}
    </section>
  );
}
