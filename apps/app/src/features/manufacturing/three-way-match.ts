import type { ThreeWayMatchStatus } from "@coridawn/services/procurement";
import {
  HUNDRED,
  MfgDecimal,
  ZERO,
  formatMoney,
  formatPct,
  formatQty,
  formatRate,
  toDecimal,
} from "./decimal";

export interface ThreeWayMatchTolerance {
  qtyTolerancePct: string;
  qtyToleranceAbs?: string;
  rateTolerancePct: string;
  rateToleranceAbs?: string;
  taxTolerancePct?: string;
  taxToleranceAbs?: string;
  requireGrnForMatched?: boolean;
}

export interface ThreeWayMatchLineInput {
  lineKey: string;
  itemName: string;
  stockItemId?: string | null;
  purchaseOrderLineId?: string | null;
  grnLineId?: string | null;
  poQty: string;
  /** Already billed qty on prior invoices against this PO/GRN line. */
  priorBilledQty?: string;
  grnAcceptedQty: string;
  grnRejectedQty?: string;
  invoiceQty: string;
  poRate: string;
  invoiceRate: string;
  poGstRate?: string;
  invoiceGstRate?: string;
  poTaxAmount?: string;
  invoiceTaxAmount?: string;
}

export type ThreeWayMatchFlag =
  | "UNLINKED_PO"
  | "MISSING_GRN"
  | "OVER_BILLED_VS_GRN"
  | "OVER_BILLED_VS_PO"
  | "UNDER_BILLED_VS_GRN"
  | "RATE_VARIANCE"
  | "TAX_RATE_MISMATCH"
  | "TAX_AMOUNT_VARIANCE";

export interface ThreeWayMatchLineResult {
  lineKey: string;
  itemName: string;
  status: ThreeWayMatchStatus;
  poQty: string;
  grnAcceptedQty: string;
  invoiceQty: string;
  effectiveQtyVarianceVsGrn: string;
  effectiveQtyVarianceVsPo: string;
  qtyVariancePct: string;
  poRate: string;
  invoiceRate: string;
  rateVariance: string;
  rateVariancePct: string;
  poTaxAmount: string;
  invoiceTaxAmount: string;
  taxVariance: string;
  taxVariancePct: string;
  debitNoteSuggestionAmount: string;
  flags: ThreeWayMatchFlag[];
}

export interface DebitNoteDraftSuggestion {
  status: "draft";
  voucherType: "debit_note";
  totalExcessTaxableAmount: string;
  totalExcessTaxAmount: string;
  totalSuggestedAmount: string;
  reason: string;
}

export interface ThreeWayMatchResult {
  overallStatus: ThreeWayMatchStatus;
  requiresOverride: boolean;
  lines: ThreeWayMatchLineResult[];
  totalPoValue: string;
  totalInvoiceValue: string;
  totalTaxVariance: string;
  debitNoteSuggestion: DebitNoteDraftSuggestion | null;
}

function exceedsTolerance(
  absVariance: InstanceType<typeof MfgDecimal>,
  pctVariance: InstanceType<typeof MfgDecimal>,
  tolPct: InstanceType<typeof MfgDecimal>,
  tolAbs: InstanceType<typeof MfgDecimal>,
): boolean {
  if (absVariance.isZero()) {
    return false;
  }
  const withinPct = pctVariance.lte(tolPct);
  const withinAbs = tolAbs.gt(ZERO) && absVariance.lte(tolAbs);
  return !withinPct && !withinAbs;
}

function safePct(
  absVariance: InstanceType<typeof MfgDecimal>,
  base: InstanceType<typeof MfgDecimal>,
): InstanceType<typeof MfgDecimal> {
  if (absVariance.isZero()) return ZERO;
  if (base.isZero()) return HUNDRED;
  return absVariance.div(base.abs()).mul(HUNDRED);
}

/**
 * Pure Decimal.js PO -> GRN -> Purchase Invoice 3-way matcher with
 * configurable qty, rate, and tax tolerance thresholds.
 */
export function evaluateThreeWayMatch(
  lines: ThreeWayMatchLineInput[],
  tolerance: ThreeWayMatchTolerance,
): ThreeWayMatchResult {
  const qtyTolPct = toDecimal(tolerance.qtyTolerancePct);
  const qtyTolAbs = toDecimal(tolerance.qtyToleranceAbs ?? "0");
  const rateTolPct = toDecimal(tolerance.rateTolerancePct);
  const rateTolAbs = toDecimal(tolerance.rateToleranceAbs ?? "0");
  const taxTolPct = toDecimal(tolerance.taxTolerancePct ?? "0");
  const taxTolAbs = toDecimal(tolerance.taxToleranceAbs ?? "0");
  const requireGrn = tolerance.requireGrnForMatched ?? true;

  let totalPoValue = ZERO;
  let totalInvoiceValue = ZERO;
  let totalTaxVariance = ZERO;
  let totalExcessTaxable = ZERO;
  let totalExcessTax = ZERO;

  let hasUnlinked = false;
  let hasExceeds = false;
  let hasWithinTol = false;

  const results: ThreeWayMatchLineResult[] = lines.map((line) => {
    const flags: ThreeWayMatchFlag[] = [];
    const poQty = toDecimal(line.poQty);
    const priorBilled = toDecimal(line.priorBilledQty ?? "0");
    const grnAccepted = toDecimal(line.grnAcceptedQty);
    const invQty = toDecimal(line.invoiceQty);
    const cumulativeBilled = priorBilled.plus(invQty);

    const poRate = toDecimal(line.poRate);
    const invRate = toDecimal(line.invoiceRate);

    const poGstRate = toDecimal(line.poGstRate ?? "0");
    const invGstRate = toDecimal(line.invoiceGstRate ?? line.poGstRate ?? "0");

    const poLineTaxable = invQty.mul(poRate);
    const invLineTaxable = invQty.mul(invRate);

    const poTax =
      line.poTaxAmount !== undefined
        ? toDecimal(line.poTaxAmount)
        : poLineTaxable.mul(poGstRate).div(HUNDRED);
    const invTax =
      line.invoiceTaxAmount !== undefined
        ? toDecimal(line.invoiceTaxAmount)
        : invLineTaxable.mul(invGstRate).div(HUNDRED);

    totalPoValue = totalPoValue.plus(poLineTaxable);
    totalInvoiceValue = totalInvoiceValue.plus(invLineTaxable);

    const qtyVarVsGrn = cumulativeBilled.minus(grnAccepted);
    const qtyVarVsPo = cumulativeBilled.minus(poQty);
    const baseQty = grnAccepted.gt(ZERO) ? grnAccepted : poQty;
    const qtyVarPct = safePct(qtyVarVsGrn.abs(), baseQty);

    const rateVar = invRate.minus(poRate);
    const rateVarPct = safePct(rateVar.abs(), poRate);

    const taxVar = invTax.minus(poTax);
    const taxVarPct = safePct(taxVar.abs(), poTax);
    totalTaxVariance = totalTaxVariance.plus(taxVar);

    let exceeds = false;
    let withinTol = false;

    const unlinkedPo = !line.purchaseOrderLineId && poQty.isZero();
    const missingGrn = requireGrn && !line.grnLineId && grnAccepted.isZero();

    if (unlinkedPo) {
      flags.push("UNLINKED_PO");
      hasUnlinked = true;
    }
    if (missingGrn) {
      flags.push("MISSING_GRN");
      exceeds = true;
    }

    if (qtyVarVsGrn.gt(ZERO) && !unlinkedPo) {
      flags.push("OVER_BILLED_VS_GRN");
      if (
        exceedsTolerance(qtyVarVsGrn.abs(), qtyVarPct, qtyTolPct, qtyTolAbs)
      ) {
        exceeds = true;
      } else {
        withinTol = true;
      }
    } else if (qtyVarVsGrn.lt(ZERO) && !unlinkedPo) {
      flags.push("UNDER_BILLED_VS_GRN");
    }

    if (qtyVarVsPo.gt(ZERO) && !unlinkedPo) {
      flags.push("OVER_BILLED_VS_PO");
      const poQtyVarPct = safePct(qtyVarVsPo.abs(), poQty);
      if (
        exceedsTolerance(qtyVarVsPo.abs(), poQtyVarPct, qtyTolPct, qtyTolAbs)
      ) {
        exceeds = true;
      } else {
        withinTol = true;
      }
    }

    if (!rateVar.isZero() && !unlinkedPo) {
      flags.push("RATE_VARIANCE");
      if (exceedsTolerance(rateVar.abs(), rateVarPct, rateTolPct, rateTolAbs)) {
        exceeds = true;
      } else {
        withinTol = true;
      }
    }

    if (
      !poGstRate.eq(invGstRate) &&
      line.poGstRate !== undefined &&
      line.invoiceGstRate !== undefined
    ) {
      flags.push("TAX_RATE_MISMATCH");
      exceeds = true;
    }

    if (!taxVar.isZero() && !unlinkedPo) {
      flags.push("TAX_AMOUNT_VARIANCE");
      if (exceedsTolerance(taxVar.abs(), taxVarPct, taxTolPct, taxTolAbs)) {
        exceeds = true;
      } else {
        withinTol = true;
      }
    }

    // Suggest debit note for positive over-billing or positive rate excess
    let lineExcessTaxable = ZERO;
    if (qtyVarVsGrn.gt(ZERO) && !unlinkedPo) {
      lineExcessTaxable = lineExcessTaxable.plus(qtyVarVsGrn.mul(invRate));
    }
    if (rateVar.gt(ZERO) && !unlinkedPo) {
      const rateQty = qtyVarVsGrn.gt(ZERO) ? grnAccepted : invQty;
      lineExcessTaxable = lineExcessTaxable.plus(rateVar.mul(rateQty));
    }
    const lineExcessTax = taxVar.gt(ZERO) && !unlinkedPo ? taxVar : ZERO;
    const suggestionAmt = lineExcessTaxable.plus(lineExcessTax);
    if (suggestionAmt.gt(ZERO) && exceeds) {
      totalExcessTaxable = totalExcessTaxable.plus(lineExcessTaxable);
      totalExcessTax = totalExcessTax.plus(lineExcessTax);
    }

    let status: ThreeWayMatchStatus;
    if (unlinkedPo) {
      status = "unlinked";
    } else if (exceeds) {
      status = "variance_exceeds_tolerance";
      hasExceeds = true;
    } else if (withinTol) {
      status = "variance_within_tolerance";
      hasWithinTol = true;
    } else {
      status = "matched";
    }

    return {
      lineKey: line.lineKey,
      itemName: line.itemName,
      status,
      poQty: formatQty(poQty),
      grnAcceptedQty: formatQty(grnAccepted),
      invoiceQty: formatQty(invQty),
      effectiveQtyVarianceVsGrn: formatQty(qtyVarVsGrn),
      effectiveQtyVarianceVsPo: formatQty(qtyVarVsPo),
      qtyVariancePct: formatPct(qtyVarPct),
      poRate: formatRate(poRate),
      invoiceRate: formatRate(invRate),
      rateVariance: formatRate(rateVar),
      rateVariancePct: formatPct(rateVarPct),
      poTaxAmount: formatMoney(poTax),
      invoiceTaxAmount: formatMoney(invTax),
      taxVariance: formatMoney(taxVar),
      taxVariancePct: formatPct(taxVarPct),
      debitNoteSuggestionAmount: formatMoney(exceeds ? suggestionAmt : ZERO),
      flags,
    };
  });

  let overallStatus: ThreeWayMatchStatus;
  if (hasExceeds) {
    overallStatus = "variance_exceeds_tolerance";
  } else if (hasUnlinked && results.every((r) => r.status === "unlinked")) {
    overallStatus = "unlinked";
  } else if (hasWithinTol) {
    overallStatus = "variance_within_tolerance";
  } else if (hasUnlinked) {
    overallStatus = "unlinked";
  } else {
    overallStatus = "matched";
  }

  const totalSuggested = totalExcessTaxable.plus(totalExcessTax);
  const debitNoteSuggestion: DebitNoteDraftSuggestion | null =
    hasExceeds && totalSuggested.gt(ZERO)
      ? {
          status: "draft",
          voucherType: "debit_note",
          totalExcessTaxableAmount: formatMoney(totalExcessTaxable),
          totalExcessTaxAmount: formatMoney(totalExcessTax),
          totalSuggestedAmount: formatMoney(totalSuggested),
          reason:
            "Draft debit note suggested for 3-way match quantity/rate/tax variance exceeding tolerance.",
        }
      : null;

  return {
    overallStatus,
    requiresOverride: hasExceeds,
    lines: results,
    totalPoValue: formatMoney(totalPoValue),
    totalInvoiceValue: formatMoney(totalInvoiceValue),
    totalTaxVariance: formatMoney(totalTaxVariance),
    debitNoteSuggestion,
  };
}
