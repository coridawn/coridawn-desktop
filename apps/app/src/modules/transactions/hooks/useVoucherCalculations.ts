"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import {
  computeDocument,
  numberToIndianWords,
  type DocumentComputedOutput,
} from "@indisoftpro/services/transactions/document-engine";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import type { TaxRateOption } from "../components/entry-flow/types";
import type { LineExtraMeta } from "../components/entry-flow/sections/items-section";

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
  party: FlowAccount | null;
  partyAccountId: string;
  defaultLedgerId: string;
  lines: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  discountMode: "percent" | "amount";
  discountValue: string;
  charges: Array<{ label: string; amount: string }>;
  tdsRate: string;
  tcsRate: string;
  taxInclusive: boolean;
  reverseCharge: boolean;
  autoRoundOff: boolean;
  manualRoundOff?: string;
  amountPaid: string;
}

export interface VoucherCalculationsResult extends DocumentComputedOutput {
  isInterState: boolean;
  effectiveDiscountAmount: string;
  tdsAmount: string;
  tcsAmount: string;
  netPayableTotal: string;
  amountPaid: string;
  balanceDue: string;
  balanceInWords: string;
}

function safeD(val: string | number | null | undefined): Decimal {
  if (val === undefined || val === null || val === "") return new Decimal(0);
  try {
    const clean = String(val).replace(/₹|,|\s+/g, "").trim();
    if (!clean || Number.isNaN(Number(clean))) return new Decimal(0);
    return new Decimal(clean);
  } catch {
    return new Decimal(0);
  }
}

export function useVoucherCalculations(
  input: UseVoucherCalculationsInput,
): VoucherCalculationsResult {
  const {
    documentType = "sale",
    supplierStateCode,
    placeOfSupplyStateCode,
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
    tcsRate,
    taxInclusive,
    reverseCharge,
    autoRoundOff,
    manualRoundOff,
    amountPaid,
  } = input;

  return React.useMemo(() => {
    const effSupplier = supplierStateCode || "27";
    const effPos = placeOfSupplyStateCode || effSupplier || "27";
    const isInterState = effSupplier !== effPos;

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
        const effectiveHsn =
          meta?.hsnSac ||
          matchedStock?.hsnSac ||
          (l.description?.toLowerCase().includes("pump") ? "8413" : "");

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

    const taxableD = safeD(computed.totals.taxableAmount);
    const tdsPct = safeD(tdsRate);
    const tcsPct = safeD(tcsRate);

    const tdsAmtD = tdsPct.gt(0)
      ? taxableD.times(tdsPct).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

    const preTcsTotal = safeD(computed.totals.taxableAmount)
      .plus(safeD(computed.totals.totalTax))
      .plus(safeD(computed.totals.charges));

    const tcsAmtD = tcsPct.gt(0)
      ? preTcsTotal.times(tcsPct).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

    const baseGrandD = safeD(computed.totals.grandTotal)
      .plus(tcsAmtD)
      .minus(tdsAmtD);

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
        tdsAmount: tdsAmtD.toFixed(2),
        tcsAmount: tcsAmtD.toFixed(2),
        grandTotal: netPayableStr,
        amountInWords: numberToIndianWords(netPayableStr),
      },
      isInterState,
      effectiveDiscountAmount: effectiveDisc.toFixed(2),
      tdsAmount: tdsAmtD.toFixed(2),
      tcsAmount: tcsAmtD.toFixed(2),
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
    partyAccountId,
    placeOfSupplyStateCode,
    reverseCharge,
    stockItems,
    supplierStateCode,
    taxInclusive,
    taxRates,
    tcsRate,
    tdsRate,
  ]);
}
