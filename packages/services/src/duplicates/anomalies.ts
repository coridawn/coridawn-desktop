import Decimal from "decimal.js";
import { GST_STATE_MAP, validateGstin } from "@coridawn/tax";
import type { DuplicateTierClass } from "./types";

export interface ImportAnomalyItem {
  code: string;
  tier: Exclude<DuplicateTierClass, "LIKELY_DUPLICATE">;
  overridable: boolean;
  field: string;
  message: string;
}

const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const TEN = new Decimal(10);
const TENTH = new Decimal("0.1");

function parseSafeDecimal(
  raw: string | number | null | undefined,
): Decimal | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/[₹,\s]/g, "")
    .trim();
  if (!cleaned) return null;
  try {
    const val = new Decimal(cleaned);
    return val.isFinite() ? val : null;
  } catch {
    return null;
  }
}

function resolveStateCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const leadingDigits = trimmed.match(/^(\d{2})\b/);
  if (leadingDigits && GST_STATE_MAP.has(leadingDigits[1]!)) {
    return leadingDigits[1]!;
  }
  const lower = trimmed.toLowerCase();
  for (const [code, name] of GST_STATE_MAP.entries()) {
    if (name.toLowerCase() === lower || lower.includes(name.toLowerCase())) {
      return code;
    }
  }
  return null;
}

export interface PriceMedianStats {
  globalMedian: Decimal | null;
  globalCount: number;
  byCategory: Map<string, { median: Decimal; count: number }>;
}

function computeMedian(values: Decimal[]): Decimal | null {
  if (values.length < 5) return null;
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return sorted[mid - 1]!.plus(sorted[mid]!).div(2);
}

/**
 * Builds statistical price/rate medians (`sampleSize >= 5`) across existing + batch rows
 * so 10x / 0.1x typo outliers are flagged cleanly without spurious alerts on small sets.
 */
export function buildPriceMedianStats(
  samples: Array<{ category?: string | null; price?: string | number | null }>,
): PriceMedianStats {
  const globalPrices: Decimal[] = [];
  const categoryBuckets = new Map<string, Decimal[]>();

  for (const s of samples) {
    const d = parseSafeDecimal(s.price);
    if (!d || d.lte(ZERO)) continue;
    globalPrices.push(d);
    const cat = s.category?.trim().toLowerCase();
    if (cat) {
      const arr = categoryBuckets.get(cat) ?? [];
      arr.push(d);
      categoryBuckets.set(cat, arr);
    }
  }

  const byCategory = new Map<string, { median: Decimal; count: number }>();
  for (const [cat, vals] of categoryBuckets.entries()) {
    const med = computeMedian(vals);
    if (med) {
      byCategory.set(cat, { median: med, count: vals.length });
    }
  }

  return {
    globalMedian: computeMedian(globalPrices),
    globalCount: globalPrices.length,
    byCategory,
  };
}

export interface DetectAnomaliesInput {
  entityKind: "party" | "stock_item" | "voucher" | "ledger" | "other";
  values: Record<string, string | undefined>;
  medianStats?: PriceMedianStats;
  financialYearStart?: string | null;
  financialYearEnd?: string | null;
  isLockedPeriod?: boolean;
  allowNegativeStock?: boolean;
  referenceNow?: Date;
}

export function detectRowAnomalies(
  input: DetectAnomaliesInput,
): ImportAnomalyItem[] {
  const anomalies: ImportAnomalyItem[] = [];
  const { values, entityKind } = input;

  // 1. GSTIN checksum & state consistency checks
  const rawGstin = (values.gstin ?? values.partyGstin ?? "").trim();
  if (rawGstin) {
    const gstCheck = validateGstin(rawGstin);
    if (!gstCheck.valid) {
      anomalies.push({
        code: "INVALID_GSTIN_CHECKSUM",
        tier: "HARD_BLOCK",
        overridable: false,
        field: values.gstin !== undefined ? "gstin" : "partyGstin",
        message: gstCheck.reason ?? "Invalid GSTIN format or checksum.",
      });
    } else {
      const declaredState = resolveStateCode(
        values.stateCode ?? values.state ?? values.placeOfSupply,
      );
      if (
        declaredState &&
        gstCheck.stateCode &&
        declaredState !== gstCheck.stateCode
      ) {
        const gstStateName =
          GST_STATE_MAP.get(gstCheck.stateCode) ?? gstCheck.stateCode;
        const decStateName = GST_STATE_MAP.get(declaredState) ?? declaredState;
        anomalies.push({
          code: "GSTIN_STATE_MISMATCH",
          tier: "ADVISORY_WARNING",
          overridable: true,
          field: values.placeOfSupply ? "placeOfSupply" : "state",
          message: `GSTIN prefix (${gstCheck.stateCode} ${gstStateName}) conflicts with State / Place of Supply (${declaredState} ${decStateName}).`,
        });
      }
    }
  }

  // 2. Item HSN/SAC, price outlier, margin & negative opening stock checks
  if (entityKind === "stock_item") {
    const hsn = (values.hsnSac ?? values.hsn ?? "").trim();
    const isExempt =
      (values.isExempt ?? "").toLowerCase() === "true" ||
      (values.isNonGst ?? "").toLowerCase() === "true" ||
      (values.gstTaxability ?? "").toLowerCase() === "exempt";

    if (hsn) {
      if (!/^\d{4}(\d{2}(\d{2})?)?$/.test(hsn)) {
        anomalies.push({
          code: "INVALID_HSN_LENGTH",
          tier: "ADVISORY_WARNING",
          overridable: true,
          field: "hsnSac",
          message: `HSN/SAC '${hsn}' should be 4, 6, or 8 numeric digits.`,
        });
      }
    } else if (
      !isExempt &&
      (Object.prototype.hasOwnProperty.call(values, "hsnSac") ||
        Object.prototype.hasOwnProperty.call(values, "hsn") ||
        Boolean(values.gstRate?.trim()))
    ) {
      anomalies.push({
        code: "MISSING_HSN_SAC",
        tier: "ADVISORY_WARNING",
        overridable: true,
        field: "hsnSac",
        message: "Missing HSN/SAC code on taxable item.",
      });
    }

    const selling = parseSafeDecimal(
      values.sellingPrice ?? values.standardSellingPrice ?? values.salePrice,
    );
    const purchase = parseSafeDecimal(
      values.purchasePrice ?? values.standardCost ?? values.costPrice,
    );
    const openingQty = parseSafeDecimal(
      values.openingQty ?? values.openingQuantity,
    );

    if (
      openingQty &&
      openingQty.lt(ZERO) &&
      input.allowNegativeStock === false
    ) {
      anomalies.push({
        code: "NEGATIVE_OPENING_STOCK",
        tier: "HARD_BLOCK",
        overridable: false,
        field: "openingQty",
        message:
          "Negative opening quantity is not allowed under strict stock policy.",
      });
    }

    if (
      selling &&
      purchase &&
      selling.gt(ZERO) &&
      purchase.gt(ZERO) &&
      selling.lt(purchase)
    ) {
      anomalies.push({
        code: "NEGATIVE_MARGIN",
        tier: "ADVISORY_WARNING",
        overridable: true,
        field: "sellingPrice",
        message: `Selling price (₹${selling.toFixed(2)}) is below purchase price (₹${purchase.toFixed(2)}).`,
      });
    }

    const activeRate = selling ?? purchase;
    if (activeRate && activeRate.gt(ZERO) && input.medianStats) {
      const cat = (values.stockGroup ?? values.category ?? "")
        .trim()
        .toLowerCase();
      const catStat = cat ? input.medianStats.byCategory.get(cat) : undefined;
      const median = catStat?.median ?? input.medianStats.globalMedian;
      if (median && median.gt(ZERO)) {
        if (activeRate.gte(median.times(TEN))) {
          const factor = activeRate.div(median).toDecimalPlaces(1).toString();
          anomalies.push({
            code: "RATE_OUTLIER_HIGH",
            tier: "ADVISORY_WARNING",
            overridable: true,
            field: selling ? "sellingPrice" : "purchasePrice",
            message: `Rate ₹${activeRate.toFixed(2)} is ${factor}× higher than typical price (₹${median.toFixed(2)}).`,
          });
        } else if (activeRate.lte(median.times(TENTH))) {
          anomalies.push({
            code: "RATE_OUTLIER_LOW",
            tier: "ADVISORY_WARNING",
            overridable: true,
            field: selling ? "sellingPrice" : "purchasePrice",
            message: `Rate ₹${activeRate.toFixed(2)} is ≤10% of typical price (₹${median.toFixed(2)}).`,
          });
        }
      }
    } else if (selling && selling.eq(ZERO) && input.medianStats?.globalMedian) {
      anomalies.push({
        code: "ZERO_SELLING_RATE",
        tier: "ADVISORY_WARNING",
        overridable: true,
        field: "sellingPrice",
        message: "Selling rate is ₹0.00 — confirm if item is free/unpriced.",
      });
    }
  }

  // 3. Voucher compliance, FY bounds, tax slab & balanced journal checks
  if (entityKind === "voucher") {
    const cgst = parseSafeDecimal(values.cgstAmount ?? values.cgst) ?? ZERO;
    const sgst = parseSafeDecimal(values.sgstAmount ?? values.sgst) ?? ZERO;
    const igst = parseSafeDecimal(values.igstAmount ?? values.igst) ?? ZERO;

    if (igst.gt(ZERO) && (cgst.gt(ZERO) || sgst.gt(ZERO))) {
      anomalies.push({
        code: "MIXED_IGST_CGST_SLAB",
        tier: "ADVISORY_WARNING",
        overridable: true,
        field: "igstAmount",
        message: "Both IGST and CGST/SGST cannot apply on the same tax line.",
      });
    }

    const taxable = parseSafeDecimal(values.taxableAmount ?? values.subTotal);
    const total = parseSafeDecimal(values.totalAmount ?? values.amount);
    if (taxable && total && taxable.gt(ZERO) && total.gt(ZERO)) {
      const taxSum = cgst.plus(sgst).plus(igst);
      if (taxSum.gt(ZERO)) {
        const expectedTotal = taxable.plus(taxSum);
        const diff = total.minus(expectedTotal).abs();
        if (diff.gt(ONE)) {
          anomalies.push({
            code: "TAX_MATH_MISMATCH",
            tier: "ADVISORY_WARNING",
            overridable: true,
            field: "totalAmount",
            message: `Invoice total ₹${total.toFixed(2)} differs from taxable + tax (₹${expectedTotal.toFixed(2)}) by ₹${diff.toFixed(2)}.`,
          });
        }
      }
    }

    const debit = parseSafeDecimal(values.debitTotal ?? values.debit);
    const credit = parseSafeDecimal(values.creditTotal ?? values.credit);
    if (debit && credit && debit.minus(credit).abs().gt(new Decimal("0.01"))) {
      anomalies.push({
        code: "UNBALANCED_JOURNAL",
        tier: "HARD_BLOCK",
        overridable: false,
        field: "debitTotal",
        message: `Unbalanced voucher entries: Dr ₹${debit.toFixed(2)} ≠ Cr ₹${credit.toFixed(2)}.`,
      });
    }

    const vDateStr = (values.voucherDate ?? values.date ?? "").trim();
    if (vDateStr && /^\d{4}-\d{2}-\d{2}$/.test(vDateStr)) {
      const vDate = new Date(`${vDateStr}T00:00:00Z`);
      if (!Number.isNaN(vDate.getTime())) {
        const now = input.referenceNow ?? new Date();
        const futureCutoff = new Date(now.getTime() + 30 * 86_400_000);
        if (vDate > futureCutoff) {
          anomalies.push({
            code: "FUTURE_VOUCHER_DATE",
            tier: "ADVISORY_WARNING",
            overridable: true,
            field: "voucherDate",
            message: `Voucher date ${vDateStr} is more than 30 days in the future.`,
          });
        }
        if (
          (input.financialYearStart && vDateStr < input.financialYearStart) ||
          (input.financialYearEnd && vDateStr > input.financialYearEnd)
        ) {
          anomalies.push({
            code: "OUTSIDE_FINANCIAL_YEAR",
            tier: input.isLockedPeriod ? "HARD_BLOCK" : "ADVISORY_WARNING",
            overridable: !input.isLockedPeriod,
            field: "voucherDate",
            message: input.isLockedPeriod
              ? `Date ${vDateStr} falls inside a locked period.`
              : `Date ${vDateStr} is outside the active Financial Year (${input.financialYearStart ?? ""} to ${input.financialYearEnd ?? ""}).`,
          });
        }
      }
    }
  }

  return anomalies;
}
