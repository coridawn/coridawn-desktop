"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { GstRegistrationType, GstSupplyType } from "@coridawn/contracts";
import { computeChargeGst, computeTdsOrTcs } from "@coridawn/tax";
import type {
  FlowCostCentreAllocationInput,
  FlowLine,
} from "@coridawn/services/transactions/flows";
import type { FlowAccount } from "@coridawn/services/transactions";
import {
  computeDocument,
  numberToIndianWords,
  type DocumentComputedOutput,
} from "@coridawn/services/transactions/document-engine";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import type { TaxRateOption } from "../components/entry-flow/types";
import type { LineExtraMeta } from "../components/entry-flow/sections/items-section";

export interface ChargeItemInput {
  chargeMasterId?: string | null;
  label: string;
  accountId?: string | null;
  amount: string;
  gstHandling?: "follow_principal" | "sac_rate" | "none";
  sacCode?: string | null;
  gstRate?: string;
  affectsLandedCost?: boolean;
  landedCostBasis?: "value" | "qty" | "weight";
  costCentreId?: string | null;
  profitCentreId?: string | null;
  costCentreAllocations?: FlowCostCentreAllocationInput[];
}

export interface UseVoucherCalculationsInput {
  documentType?:
    | "sale"
    | "purchase"
    | "sale-return"
    | "purchase-return"
    | "money-in"
    | "money-out"
    | "transfer"
    | "adjustment";
  supplierStateCode: string;
  placeOfSupplyStateCode: string;
  supplyType?: GstSupplyType;
  supplierRegistrationType?: GstRegistrationType | null;
  recipientRegistrationType?: GstRegistrationType | null;
  party: FlowAccount | null;
  partyAccountId: string;
  defaultLedgerId: string;
  lines: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  discountMode: "percent" | "amount";
  discountValue: string;
  charges: ChargeItemInput[];
  tdsRate: string;
  tdsSectionCode?: string;
  tcsRate: string;
  tcsSectionCode?: string;
  taxInclusive: boolean;
  reverseCharge: boolean;
  autoRoundOff: boolean;
  manualRoundOff?: string;
  amountPaid: string;
}

export interface VoucherCalculationsResult extends DocumentComputedOutput {
  isInterState: boolean;
  effectiveDiscountAmount: string;
  chargeGstTotal: string;
  chargeCgst: string;
  chargeSgst: string;
  chargeIgst: string;
  landedCostTotal: string;
  tdsAmount: string;
  tdsEffectiveRate: string;
  tdsPanMissing: boolean;
  tdsWarning: string | null;
  tcsAmount: string;
  tcsEffectiveRate: string;
  tcsPanMissing: boolean;
  tcsWarning: string | null;
  netPayableTotal: string;
  amountPaid: string;
  balanceDue: string;
  balanceInWords: string;
}

function safeD(val: string | number | null | undefined): Decimal {
  if (val === undefined || val === null || val === "") return new Decimal(0);
  try {
    const clean = String(val)
      .replace(/₹|,|\s+/g, "")
      .trim();
    if (!clean || Number.isNaN(Number(clean))) return new Decimal(0);
    return new Decimal(clean);
  } catch {
    return new Decimal(0);
  }
}

export function computeRoundOff(
  exactTotal: string,
  autoRoundOff: boolean,
  manualRoundOff?: string,
): { roundOff: string; grandTotal: string } {
  const exactD = safeD(exactTotal);
  if (autoRoundOff) {
    const roundedD = exactD.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const diffD = roundedD
      .minus(exactD)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return {
      roundOff: diffD.toFixed(2),
      grandTotal: roundedD.toFixed(2),
    };
  }
  const manualD =
    manualRoundOff && manualRoundOff !== ""
      ? safeD(manualRoundOff).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);
  const grandD = exactD.plus(manualD).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    roundOff: manualD.toFixed(2),
    grandTotal: grandD.toFixed(2),
  };
}

export function useVoucherCalculations(
  input: UseVoucherCalculationsInput,
): VoucherCalculationsResult {
  const {
    documentType = "sale",
    supplierStateCode,
    placeOfSupplyStateCode,
    supplyType = "regular",
    supplierRegistrationType = null,
    recipientRegistrationType = null,
    party,
    partyAccountId,
    defaultLedgerId,
    lines,
    lineMeta,
    stockItems,
    taxRates,
    discountMode,
    discountValue,
    charges,
    tdsRate,
    tdsSectionCode,
    tcsRate,
    tcsSectionCode,
    taxInclusive,
    reverseCharge,
    autoRoundOff,
    manualRoundOff,
    amountPaid,
  } = input;

  return React.useMemo(() => {
    const effSupplier = supplierStateCode || "";
    const effPos = placeOfSupplyStateCode || effSupplier || "";
    const isExportOrSez =
      supplyType === "export_wp" ||
      supplyType === "export_wop" ||
      supplyType === "sez_wp" ||
      supplyType === "sez_wop";
    const isZeroRatedLut =
      supplyType === "export_wop" || supplyType === "sez_wop";
    const isInterState =
      isExportOrSez ||
      (Boolean(effSupplier) && Boolean(effPos) && effSupplier !== effPos);
    const isOutwardDoc =
      documentType === "sale" || documentType === "sale-return";
    const taxDisabledByReg =
      (isOutwardDoc &&
        (supplierRegistrationType === "composition" ||
          supplierRegistrationType === "unregistered")) ||
      (!isOutwardDoc &&
        !reverseCharge &&
        (supplierRegistrationType === "composition" ||
          supplierRegistrationType === "unregistered"));

    // 1. Compute base sum before document discount (needed for % discount calculation)
    const grossAfterLineDisc = lines.reduce((acc, l) => {
      const qty = safeD(l.quantity || "0");
      const rate = safeD(l.rate || "0");
      const disc = safeD(l.discount || "0");
      const lineGross = qty.times(rate);
      const net = lineGross.minus(disc.gt(lineGross) ? lineGross : disc);
      return acc.plus(net.gt(0) ? net : new Decimal(0));
    }, new Decimal(0));

    const rawDiscVal = safeD(discountValue);
    const effectiveDisc =
      discountMode === "percent"
        ? grossAfterLineDisc
            .times(rawDiscVal.gt(100) ? new Decimal(100) : rawDiscVal)
            .dividedBy(100)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : rawDiscVal.gt(grossAfterLineDisc)
          ? grossAfterLineDisc
          : rawDiscVal;

    const chargesTotal = charges.reduce(
      (acc, c) => acc.plus(safeD(c.amount)),
      new Decimal(0),
    );

    const roundOffOverride = autoRoundOff
      ? null
      : manualRoundOff && manualRoundOff !== ""
        ? safeD(manualRoundOff).toFixed(2)
        : "0.00";

    const computed = computeDocument({
      documentType,
      supplierStateCode: effSupplier,
      placeOfSupplyStateCode: effPos,
      supplyType,
      supplierRegistrationType,
      recipientRegistrationType,
      customerGstin: party?.gstin ?? null,
      isReverseCharge: reverseCharge,
      taxInclusive,
      documentDiscount: effectiveDisc.toFixed(2),
      charges: chargesTotal.toFixed(2),
      tdsRate,
      tcsRate,
      roundOffOverride,
      lines: lines.map((l) => {
        const meta = lineMeta[l.key];
        const matchedTax = taxRates.find((t) => t.id === l.taxRateId);
        const matchedStock = stockItems.find(
          (s) =>
            (l.stockItemId && s.id === l.stockItemId) ||
            (l.description &&
              s.name.toLowerCase() === l.description.trim().toLowerCase()),
        );
        const effectiveHsn = meta?.hsnSac || matchedStock?.hsnSac || "";

        return {
          key: l.key,
          itemId: l.stockItemId,
          description: l.description,
          hsnSac: effectiveHsn,
          qty: l.quantity || "0",
          unit: meta?.unit || matchedStock?.baseUnit || "Nos",
          rate: l.rate || "0",
          discountAmt: l.discount || "0",
          taxRateId: l.taxRateId,
          taxRatePct: matchedTax?.rate ?? 0,
          cessRatePct: matchedTax?.cess ?? 0,
          taxRateLabel: matchedTax ? `${matchedTax.rate}% GST` : undefined,
          isTaxInclusive: taxInclusive,
          accountId: l.accountId,
        };
      }),
      availableTaxRates: taxRates.map((t) => ({
        id: t.id,
        rate: t.rate,
        label: `${t.rate}%`,
      })),
      ledgerAccounts: {
        partyAccountId,
        partyName: party?.name,
        salesAccountId: defaultLedgerId,
      },
    });

    // Charge GST under CGST Act Sec. 8(a) (composite follow_principal) or explicit SAC rate
    const principalTaxLines = computed.lines.map((l) => ({
      taxableValue: l.taxableValue,
      gstRatePercent: String(l.taxRatePct ?? 0),
    }));
    let chargeCgstD = new Decimal(0);
    let chargeSgstD = new Decimal(0);
    let chargeIgstD = new Decimal(0);
    let landedCostD = new Decimal(0);
    for (const ch of charges) {
      const chAmt = safeD(ch.amount);
      if (chAmt.lte(0)) continue;
      if (documentType === "purchase" && ch.affectsLandedCost) {
        landedCostD = landedCostD.plus(chAmt);
      }
      const res = computeChargeGst(
        {
          amount: chAmt.toFixed(2),
          gstHandling:
            isZeroRatedLut || taxDisabledByReg
              ? "none"
              : (ch.gstHandling ?? "follow_principal"),
          sacRatePercent:
            isZeroRatedLut || taxDisabledByReg ? "0" : (ch.gstRate ?? "0"),
        },
        principalTaxLines,
        isInterState,
      );
      chargeCgstD = chargeCgstD.plus(res.cgst);
      chargeSgstD = chargeSgstD.plus(res.sgst);
      chargeIgstD = chargeIgstD.plus(res.igst);
    }
    const chargeGstD = chargeCgstD.plus(chargeSgstD).plus(chargeIgstD);

    const totalCgstD = safeD(computed.totals.cgstTotal).plus(chargeCgstD);
    const totalSgstD = safeD(computed.totals.sgstTotal).plus(chargeSgstD);
    const totalIgstD = safeD(computed.totals.igstTotal).plus(chargeIgstD);
    const totalTaxWithChargesD = safeD(computed.totals.totalTax).plus(
      chargeGstD,
    );

    const taxableD = safeD(computed.totals.taxableAmount);
    const partyTaxToBillD =
      documentType === "purchase" && reverseCharge
        ? new Decimal(0)
        : totalTaxWithChargesD;

    const rawBeforeRoundD = taxableD.plus(chargesTotal).plus(partyTaxToBillD);
    const roundResult =
      documentType === "purchase" && reverseCharge
        ? { roundOff: "0.00", grandTotal: rawBeforeRoundD.toFixed(2) }
        : computeRoundOff(
            rawBeforeRoundD.toFixed(2),
            autoRoundOff,
            manualRoundOff,
          );
    const effRoundD = safeD(roundResult.roundOff);
    const billGrandD = safeD(roundResult.grandTotal);

    const tdsComputed = tdsSectionCode
      ? computeTdsOrTcs({
          kind: "tds",
          sectionCode: tdsSectionCode,
          baseAmount: taxableD.toFixed(2),
          overrideRatePercent:
            tdsRate && safeD(tdsRate).gt(0) && tdsSectionCode === "CUSTOM"
              ? tdsRate
              : undefined,
          partyPan: party?.pan ?? null,
          partyGstin: party?.gstin ?? null,
        })
      : null;

    const tcsComputed = tcsSectionCode
      ? computeTdsOrTcs({
          kind: "tcs",
          sectionCode: tcsSectionCode,
          baseAmount: billGrandD.toFixed(2),
          overrideRatePercent:
            tcsRate && safeD(tcsRate).gt(0) && tcsSectionCode === "CUSTOM"
              ? tcsRate
              : undefined,
          partyPan: party?.pan ?? null,
          partyGstin: party?.gstin ?? null,
        })
      : null;

    const tdsPct = tdsComputed
      ? safeD(tdsComputed.ratePercent)
      : safeD(tdsRate);
    const tcsPct = tcsComputed
      ? safeD(tcsComputed.ratePercent)
      : safeD(tcsRate);

    const tdsAmtD = tdsComputed
      ? safeD(tdsComputed.taxAmount)
      : tdsPct.gt(0)
        ? taxableD
            .times(tdsPct)
            .dividedBy(100)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : new Decimal(0);

    const tcsAmtD = tcsComputed
      ? safeD(tcsComputed.taxAmount)
      : tcsPct.gt(0)
        ? billGrandD
            .times(tcsPct)
            .dividedBy(100)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : new Decimal(0);

    const baseGrandD = billGrandD.plus(tcsAmtD).minus(tdsAmtD);

    const netPayableD = baseGrandD.gt(0) ? baseGrandD : new Decimal(0);
    const paidD = safeD(amountPaid);
    const clampedPaidD = paidD.gt(netPayableD) ? netPayableD : paidD;
    const balanceDueD = netPayableD.minus(clampedPaidD);

    const netPayableStr = netPayableD.toFixed(2);
    const balanceDueStr = balanceDueD.toFixed(2);

    return {
      ...computed,
      totals: {
        ...computed.totals,
        cgstTotal: totalCgstD.toFixed(2),
        sgstTotal: totalSgstD.toFixed(2),
        igstTotal: totalIgstD.toFixed(2),
        totalTax: totalTaxWithChargesD.toFixed(2),
        roundOff: effRoundD.toFixed(2),
        tdsAmount: tdsAmtD.toFixed(2),
        tcsAmount: tcsAmtD.toFixed(2),
        grandTotal: netPayableStr,
        amountInWords: numberToIndianWords(netPayableStr),
      },
      isInterState,
      effectiveDiscountAmount: effectiveDisc.toFixed(2),
      chargeGstTotal: chargeGstD.toFixed(2),
      chargeCgst: chargeCgstD.toFixed(2),
      chargeSgst: chargeSgstD.toFixed(2),
      chargeIgst: chargeIgstD.toFixed(2),
      landedCostTotal: landedCostD.toFixed(2),
      tdsAmount: tdsAmtD.toFixed(2),
      tdsEffectiveRate: tdsPct.toFixed(2),
      tdsPanMissing: tdsComputed?.panMissing ?? false,
      tdsWarning: tdsComputed?.warning ?? null,
      tcsAmount: tcsAmtD.toFixed(2),
      tcsEffectiveRate: tcsPct.toFixed(2),
      tcsPanMissing: tcsComputed?.panMissing ?? false,
      tcsWarning: tcsComputed?.warning ?? null,
      netPayableTotal: netPayableStr,
      amountPaid: clampedPaidD.toFixed(2),
      balanceDue: balanceDueStr,
      balanceInWords: numberToIndianWords(balanceDueStr),
    };
  }, [
    amountPaid,
    autoRoundOff,
    charges,
    defaultLedgerId,
    discountMode,
    discountValue,
    documentType,
    lineMeta,
    lines,
    manualRoundOff,
    party?.gstin,
    party?.name,
    party?.pan,
    partyAccountId,
    placeOfSupplyStateCode,
    recipientRegistrationType,
    reverseCharge,
    stockItems,
    supplierRegistrationType,
    supplierStateCode,
    supplyType,
    taxInclusive,
    taxRates,
    tcsRate,
    tcsSectionCode,
    tdsRate,
    tdsSectionCode,
  ]);
}
