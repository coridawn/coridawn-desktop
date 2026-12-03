import Decimal from "decimal.js";
import { parseTallyQuantity } from "@indisoftpro/kernel";

export type IntegritySeverity = "critical" | "warning";

export interface IntegrityAnomaly {
  code: string;
  severity: IntegritySeverity;
  entityType: string;
  sourceName: string;
  tallyGuid?: string;
  message: string;
  suggestedFix?: string;
}

export interface RowIntegrityVerdict {
  code:
    | "UNIT_CONCAT_SUSPECT"
    | "ALT_UNIT_RATIO_MISMATCH"
    | "VALUATION_MISMATCH"
    | "SIGN_CONVERSION_ANOMALY"
    | "ITEM_TYPE_CONFLICT"
    | "MISSING_REQUIRED_TAX_META"
    | "VOUCHER_INVENTORY_LEDGER_MISMATCH";
  severity: IntegritySeverity;
  detail: string;
}

export interface BatchReconciliationReport {
  generatedAt: string;
  entityCounts: Record<
    string,
    {
      total: number;
      valid: number;
      invalid: number;
      noop: number;
      conflict: number;
    }
  >;
  stockSummary: {
    totalItems: number;
    goodsCount: number;
    serviceCount: number;
    itemsWithAltUnits: number;
    itemsWithHsn: number;
    itemsWithGstRate: number;
    itemsWithValidUnits: number;
    hsnCoveragePct: string;
    unitCoveragePct: string;
    openingQtyByUnit: Record<string, string>;
    totalOpeningQty: string;
    totalOpeningValue: string;
    inStockCount: number;
    outOfStockCount: number;
  };
  ledgerSummary: {
    totalLedgers: number;
    ledgersWithParentGroup: number;
    openingDebits: string;
    openingCredits: string;
    openingDifference: string;
  };
  voucherSummary: {
    totalVouchers: number;
    balancedVouchers: number;
    unbalancedVouchers: number;
    totalDebit: string;
    totalCredit: string;
    totalInventoryLines: number;
    totalInventoryValue: string;
    byType: Record<string, number>;
  };
  guardrailStatus: "passed" | "warnings_only" | "blocked";
  criticalFailures: number;
  warningCount: number;
  anomalies: IntegrityAnomaly[];
}

const VALID_GST_SLABS = [
  new Decimal("0"),
  new Decimal("0.1"),
  new Decimal("0.25"),
  new Decimal("1"),
  new Decimal("1.5"),
  new Decimal("3"),
  new Decimal("5"),
  new Decimal("6"),
  new Decimal("7.5"),
  new Decimal("12"),
  new Decimal("14"),
  new Decimal("18"),
  new Decimal("28"),
  new Decimal("40"),
];

function isValidGstSlab(val: Decimal): boolean {
  return VALID_GST_SLABS.some((s) => s.equals(val));
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function rawObjOf(p: Record<string, unknown>): Record<string, unknown> | null {
  return p.raw && typeof p.raw === "object"
    ? (p.raw as Record<string, unknown>)
    : null;
}

function parseSafeDecimal(v: unknown, fallback = "0"): Decimal | null {
  if (v === undefined || v === null || v === "") return new Decimal(fallback);
  try {
    const d = new Decimal(String(v).trim());
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

function stripZeroFrac(rawNum: string): string {
  try {
    const d = new Decimal(rawNum);
    return d.isInteger() ? d.toFixed(0) : d.toString().replace(".", "");
  } catch {
    return "";
  }
}

function isConcatSuspicion(
  parsedQty: Decimal,
  rawQtyText: string | undefined,
  altQtyStr?: string,
): boolean {
  if (rawQtyText) {
    const reparsed = parseTallyQuantity(rawQtyText);
    if (reparsed) {
      const pDec = new Decimal(reparsed.quantity);
      if (parsedQty.minus(pDec).abs().gt("0.01")) {
        return true;
      }
      if (reparsed.alternateQty) {
        const glued = `${stripZeroFrac(reparsed.quantity)}${stripZeroFrac(reparsed.alternateQty)}`;
        if (
          glued.length >= 2 &&
          parsedQty.isInteger() &&
          parsedQty.toFixed(0) === glued &&
          !pDec.equals(parsedQty)
        ) {
          return true;
        }
      }
    }
  }
  if (altQtyStr) {
    try {
      const altDec = new Decimal(altQtyStr);
      if (
        altDec.gt(0) &&
        parsedQty.gt(0) &&
        altDec.isInteger() &&
        parsedQty.isInteger()
      ) {
        const pStr = parsedQty.toFixed(0);
        const aStr = altDec.toFixed(0);
        if (pStr.endsWith(aStr) && pStr.length > aStr.length) {
          const prefix = pStr.slice(0, pStr.length - aStr.length);
          const prefixDec = new Decimal(prefix);
          if (prefixDec.gt(0) && parsedQty.div(prefixDec).gt(5)) {
            return true;
          }
        }
      }
    } catch {
      // ignore non-numeric
    }
  }
  return false;
}

export function evaluateStockItemIntegrity(
  name: string,
  p: Record<string, unknown>,
): RowIntegrityVerdict | null {
  const qty = parseSafeDecimal(p.openingQuantity ?? p.openingQty, "0");
  const rate = parseSafeDecimal(p.openingRate, "0");
  const val = parseSafeDecimal(p.openingValue, "0");
  if (!qty || !rate || !val) {
    return {
      code: "VALUATION_MISMATCH",
      severity: "critical",
      detail: `Stock item "${name}" has unparseable numeric opening stock values.`,
    };
  }

  const rawObj = rawObjOf(p);
  const rawOpenBal =
    rawObj && typeof rawObj.OPENINGBALANCE === "string"
      ? rawObj.OPENINGBALANCE
      : undefined;
  const altQtyRaw = asStr(p.openingAlternateQty);

  if (
    p.openingQuantityOverridden !== true &&
    isConcatSuspicion(qty, rawOpenBal, altQtyRaw || undefined)
  ) {
    return {
      code: "UNIT_CONCAT_SUSPECT",
      severity: "critical",
      detail: `Suspected unit-boundary digit concatenation on "${name}" (parsed qty ${qty.toFixed(4)} vs raw "${rawOpenBal ?? ""}").`,
    };
  }

  // Alternate unit math consistency
  if (p.altUnitMathValid === false) {
    return {
      code: "ALT_UNIT_RATIO_MISMATCH",
      severity: "critical",
      detail: `Alternate unit conversion math failed on "${name}".`,
    };
  }
  const numDec = parseSafeDecimal(p.altUnitNumerator, "0");
  const denomDec = parseSafeDecimal(p.altUnitDenominator, "1");
  const directConvDec = parseSafeDecimal(p.altConversion, "0");
  const ratio =
    numDec && numDec.gt(0) && denomDec && denomDec.gt(0)
      ? numDec.div(denomDec)
      : directConvDec;
  if (altQtyRaw && qty.gt(0) && ratio && ratio.gt(0)) {
    const altDec = new Decimal(altQtyRaw);
    if (altDec.gt(0)) {
      const tol = Decimal.max(new Decimal("0.05"), qty.times("0.02"));
      const okForward = altDec.times(ratio).minus(qty).abs().lte(tol);
      const okReverse = qty.times(ratio).minus(altDec).abs().lte(tol);
      if (!okForward && !okReverse) {
        return {
          code: "ALT_UNIT_RATIO_MISMATCH",
          severity: "critical",
          detail: `Stock item "${name}" has inconsistent primary (${qty.toFixed(4)}) vs alternate (${altDec.toFixed(4)}) unit ratio.`,
        };
      }
    }
  }

  // Valuation check: qty * rate ≈ |value|
  const valAbs = val.abs();
  if (qty.gt(0) && rate.gt(0) && valAbs.gt(0)) {
    const expectedPrimary = qty.times(rate);
    const tol = Decimal.max(new Decimal("2.00"), valAbs.times("0.02"));
    const primaryMatches = expectedPrimary.minus(valAbs).abs().lte(tol);
    const rateUnit = asStr(p.openingRateUnit).toLowerCase();
    const altUnit = asStr(p.altUnit || p.openingAlternateUnit).toLowerCase();
    let altMatches = false;
    if (rateUnit && altUnit && rateUnit === altUnit && altQtyRaw) {
      const altDec = parseSafeDecimal(altQtyRaw, "0");
      if (altDec && altDec.gt(0)) {
        altMatches = altDec.times(rate).minus(valAbs).abs().lte(tol);
      }
    }
    if (!primaryMatches && !altMatches) {
      return {
        code: "VALUATION_MISMATCH",
        severity: "critical",
        detail: `Opening valuation mismatch on "${name}": ${qty.toFixed(4)} × ₹${rate.toFixed(2)} = ₹${expectedPrimary.toFixed(2)} != ₹${valAbs.toFixed(2)}.`,
      };
    }
  }

  // Batch splits sum check
  if (Array.isArray(p.openings) && p.openings.length > 0 && qty.gt(0)) {
    let sumBatchQty = new Decimal(0);
    let sumBatchVal = new Decimal(0);
    for (const op of p.openings as Array<Record<string, unknown>>) {
      const oq = parseSafeDecimal(op.quantity, "0");
      const ov = parseSafeDecimal(op.value, "0");
      if (!oq || !ov) {
        return {
          code: "VALUATION_MISMATCH",
          severity: "critical",
          detail: `Invalid batch opening quantity or value on "${name}".`,
        };
      }
      sumBatchQty = sumBatchQty.plus(oq);
      sumBatchVal = sumBatchVal.plus(ov.abs());
    }
    const qtyTol = Decimal.max(new Decimal("0.05"), qty.times("0.01"));
    if (sumBatchQty.minus(qty).abs().gt(qtyTol)) {
      return {
        code: "VALUATION_MISMATCH",
        severity: "critical",
        detail: `Batch allocations sum (${sumBatchQty.toFixed(4)}) does not match item opening quantity (${qty.toFixed(4)}) on "${name}".`,
      };
    }
    if (valAbs.gt(0) && sumBatchVal.gt(0)) {
      const valTol = Decimal.max(new Decimal("2.00"), valAbs.times("0.02"));
      if (sumBatchVal.minus(valAbs).abs().gt(valTol)) {
        return {
          code: "VALUATION_MISMATCH",
          severity: "critical",
          detail: `Batch allocations value sum (₹${sumBatchVal.toFixed(2)}) does not match item opening value (₹${valAbs.toFixed(2)}) on "${name}".`,
        };
      }
    }
  }

  // Service vs physical item check
  const hsn = asStr(p.hsnSac ?? p.hsnCode);
  const baseUnit = asStr(p.baseUnit);
  if (
    p.itemType === "service" &&
    (qty.gt(0) ||
      (baseUnit !== "" &&
        baseUnit.toLowerCase() !== "not applicable" &&
        !/^99\d{2,6}$/.test(hsn)))
  ) {
    return {
      code: "ITEM_TYPE_CONFLICT",
      severity: "critical",
      detail: `Physical stock item "${name}" (${baseUnit || qty.toFixed(2)}) was marked as Service.`,
    };
  }

  // GST rate validity
  if (p.gstRate !== undefined && p.gstRate !== null && p.gstRate !== "") {
    const gstDec = parseSafeDecimal(p.gstRate);
    if (!gstDec || gstDec.isNegative() || !isValidGstSlab(gstDec)) {
      return {
        code: "MISSING_REQUIRED_TAX_META",
        severity: "critical",
        detail: `Invalid GST rate "${String(p.gstRate)}" on "${name}". Expected standard GST slab (0, 0.25, 3, 5, 12, 18, 28, 40).`,
      };
    }
  }

  return null;
}

export function evaluateVoucherIntegrity(
  name: string,
  p: Record<string, unknown>,
): RowIntegrityVerdict | null {
  const rawInv = p.stockEntries ?? p.inventoryEntries;
  const invEntries = Array.isArray(rawInv)
    ? (rawInv as Array<Record<string, unknown>>)
    : [];

  for (const inv of invEntries) {
    const qty = parseSafeDecimal(inv.quantity, "0");
    const rate = parseSafeDecimal(inv.rate, "0");
    const amt = parseSafeDecimal(inv.amount, "0");
    if (!qty || !rate || !amt) {
      return {
        code: "VALUATION_MISMATCH",
        severity: "critical",
        detail: `Voucher "${name}" has invalid inventory line math.`,
      };
    }
    const altQtyStr = asStr(inv.alternateQty);
    if (isConcatSuspicion(qty.abs(), undefined, altQtyStr || undefined)) {
      return {
        code: "UNIT_CONCAT_SUSPECT",
        severity: "critical",
        detail: `Voucher "${name}" inventory line "${asStr(inv.item ?? inv.stockItemName)}" has suspected unit-concatenated quantity (${qty.toFixed(4)}).`,
      };
    }

    const qAbs = qty.abs();
    const rAbs = rate.abs();
    const aAbs = amt.abs();
    const discountPct = parseSafeDecimal(inv.discount, "0") ?? new Decimal(0);
    if (qAbs.gt(0) && rAbs.gt(0) && aAbs.gt(0) && discountPct.eq(0)) {
      const expected = qAbs.times(rAbs);
      const tol = Decimal.max(new Decimal("2.00"), aAbs.times("0.05"));
      const altUnit = asStr(inv.alternateUnit).toLowerCase();
      const rateUnit = asStr(inv.rateUnit).toLowerCase();
      let altOk = false;
      if (altUnit && rateUnit && altUnit === rateUnit && altQtyStr) {
        const aq = parseSafeDecimal(altQtyStr, "0")?.abs();
        if (aq && aq.gt(0)) {
          altOk = aq.times(rAbs).minus(aAbs).abs().lte(tol);
        }
      }
      if (!expected.minus(aAbs).abs().lte(tol) && !altOk) {
        return {
          code: "VALUATION_MISMATCH",
          severity: "critical",
          detail: `Voucher "${name}" item "${asStr(inv.item ?? inv.stockItemName)}" line amount (₹${aAbs.toFixed(2)}) disagrees with ${qAbs.toFixed(4)} × ₹${rAbs.toFixed(2)}.`,
        };
      }
    }
  }

  return null;
}

export function buildBatchReconciliationReport(
  items: ReadonlyArray<{
    entityType: string;
    tallyGuid: string;
    sourceName: string;
    operation?: string;
    validationStatus?: string;
    reasonCode?: string | null;
    reasonDetail?: string | null;
    stagedPayload?: unknown;
  }>,
  openingDifference: string,
): BatchReconciliationReport {
  const entityCounts: BatchReconciliationReport["entityCounts"] = {};
  const openingQtyByUnit: Record<string, Decimal> = {};
  const voucherByType: Record<string, number> = {};
  const anomalies: IntegrityAnomaly[] = [];

  let totalItems = 0;
  let goodsCount = 0;
  let serviceCount = 0;
  let itemsWithAltUnits = 0;
  let itemsWithHsn = 0;
  let itemsWithGstRate = 0;
  let itemsWithValidUnits = 0;
  let totalOpeningQty = new Decimal(0);
  let totalOpeningValue = new Decimal(0);
  let inStockCount = 0;
  let outOfStockCount = 0;

  let totalLedgers = 0;
  let ledgersWithParentGroup = 0;
  let openingDebits = new Decimal(0);
  let openingCredits = new Decimal(0);

  let totalVouchers = 0;
  let balancedVouchers = 0;
  let unbalancedVouchers = 0;
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  let totalInventoryLines = 0;
  let totalInventoryValue = new Decimal(0);

  let criticalFailures = 0;
  let warningCount = 0;

  for (const item of items) {
    const bucket = (entityCounts[item.entityType] ??= {
      total: 0,
      valid: 0,
      invalid: 0,
      noop: 0,
      conflict: 0,
    });
    bucket.total += 1;
    if (item.validationStatus === "valid") bucket.valid += 1;
    else if (item.validationStatus === "invalid") bucket.invalid += 1;
    else if (item.validationStatus === "noop") bucket.noop += 1;
    else if (item.validationStatus === "conflict") bucket.conflict += 1;

    if (isBridgeItemSkipped(item)) {
      continue;
    }

    if (
      item.validationStatus === "invalid" ||
      item.validationStatus === "conflict"
    ) {
      criticalFailures += 1;
      if (anomalies.length < 100) {
        anomalies.push({
          code: item.reasonCode ?? "VALIDATION_FAILED",
          severity: "critical",
          entityType: item.entityType,
          sourceName: item.sourceName,
          tallyGuid: item.tallyGuid,
          message: item.reasonDetail ?? "Validation failure",
        });
      }
    }

    const p =
      item.stagedPayload && typeof item.stagedPayload === "object"
        ? (item.stagedPayload as Record<string, unknown>)
        : {};

    if (item.entityType === "stock_item") {
      totalItems += 1;
      const baseUnit = asStr(p.baseUnit);
      const hsn = asStr(p.hsnSac ?? p.hsnCode);
      const qtyCheck =
        parseSafeDecimal(p.openingQuantity ?? p.openingQty, "0") ??
        new Decimal(0);
      const valCheck = (
        parseSafeDecimal(p.openingValue, "0") ?? new Decimal(0)
      ).abs();
      const hasStockFootprint =
        Boolean(
          (baseUnit && baseUnit.toLowerCase() !== "not applicable") ||
          asStr(p.altUnit),
        ) ||
        !qtyCheck.isZero() ||
        !valCheck.isZero();
      const isService =
        !hasStockFootprint &&
        (p.itemType === "service" ||
          asStr(p.gstSupplyType).toLowerCase().includes("serv") ||
          /^99\d{2,6}$/.test(hsn));
      if (isService) serviceCount += 1;
      else goodsCount += 1;

      if (baseUnit) itemsWithValidUnits += 1;
      if (asStr(p.altUnit)) itemsWithAltUnits += 1;

      if (hsn) {
        itemsWithHsn += 1;
      } else if (!isService) {
        warningCount += 1;
        if (anomalies.length < 100) {
          anomalies.push({
            code: "MISSING_HSN_SAC",
            severity: "warning",
            entityType: "stock_item",
            sourceName: item.sourceName,
            tallyGuid: item.tallyGuid,
            message: `Stock item "${item.sourceName}" has no HSN/SAC code.`,
            suggestedFix: "Add HSN code in StockItem or parent StockGroup.",
          });
        }
      }

      if (p.gstRate !== undefined && p.gstRate !== null && p.gstRate !== "") {
        itemsWithGstRate += 1;
      }

      if (!isService) {
        const qty =
          parseSafeDecimal(p.openingQuantity ?? p.openingQty, "0") ??
          new Decimal(0);
        const val = (
          parseSafeDecimal(p.openingValue, "0") ?? new Decimal(0)
        ).abs();
        totalOpeningQty = totalOpeningQty.plus(qty);
        totalOpeningValue = totalOpeningValue.plus(val);
        const uKey = baseUnit || "Unassigned";
        openingQtyByUnit[uKey] = (
          openingQtyByUnit[uKey] ?? new Decimal(0)
        ).plus(qty);
        if (qty.gt(0)) inStockCount += 1;
        else outOfStockCount += 1;
      }
    } else if (item.entityType === "account") {
      totalLedgers += 1;
      if (asStr(p.parent)) ledgersWithParentGroup += 1;
      const ob = parseSafeDecimal(p.openingBalance, "0") ?? new Decimal(0);
      if (ob.isNegative()) openingDebits = openingDebits.plus(ob.abs());
      else openingCredits = openingCredits.plus(ob.abs());
    } else if (item.entityType === "voucher") {
      totalVouchers += 1;
      const vType = asStr(p.typeName || p.voucherType || "Journal");
      voucherByType[vType] = (voucherByType[vType] ?? 0) + 1;

      const entries = Array.isArray(p.ledgerEntries)
        ? (p.ledgerEntries as Array<Record<string, unknown>>)
        : [];
      let vDr = new Decimal(0);
      let vCr = new Decimal(0);
      for (const e of entries) {
        const amt = parseSafeDecimal(e.amount, "0")?.abs() ?? new Decimal(0);
        if (e.isDeemedPositive) vDr = vDr.plus(amt);
        else vCr = vCr.plus(amt);
      }
      totalDebit = totalDebit.plus(vDr);
      totalCredit = totalCredit.plus(vCr);
      if (vDr.minus(vCr).abs().lt("0.01")) balancedVouchers += 1;
      else unbalancedVouchers += 1;

      const rawInv = p.stockEntries ?? p.inventoryEntries;
      const invs = Array.isArray(rawInv)
        ? (rawInv as Array<Record<string, unknown>>)
        : [];
      totalInventoryLines += invs.length;
      for (const inv of invs) {
        totalInventoryValue = totalInventoryValue.plus(
          parseSafeDecimal(inv.amount, "0")?.abs() ?? new Decimal(0),
        );
      }
    }
  }

  const openingQtyByUnitFormatted: Record<string, string> = {};
  for (const [k, d] of Object.entries(openingQtyByUnit)) {
    openingQtyByUnitFormatted[k] = d.toFixed(4);
  }

  const hsnCoveragePct =
    totalItems > 0
      ? new Decimal(itemsWithHsn).div(totalItems).times(100).toFixed(1)
      : "100.0";
  const unitCoveragePct =
    goodsCount > 0
      ? new Decimal(Math.min(itemsWithValidUnits, goodsCount))
          .div(goodsCount)
          .times(100)
          .toFixed(1)
      : "100.0";

  return {
    generatedAt: new Date().toISOString(),
    entityCounts,
    stockSummary: {
      totalItems,
      goodsCount,
      serviceCount,
      itemsWithAltUnits,
      itemsWithHsn,
      itemsWithGstRate,
      itemsWithValidUnits,
      hsnCoveragePct,
      unitCoveragePct,
      openingQtyByUnit: openingQtyByUnitFormatted,
      totalOpeningQty: totalOpeningQty.toFixed(4),
      totalOpeningValue: totalOpeningValue.toFixed(2),
      inStockCount,
      outOfStockCount,
    },
    ledgerSummary: {
      totalLedgers,
      ledgersWithParentGroup,
      openingDebits: openingDebits.toFixed(2),
      openingCredits: openingCredits.toFixed(2),
      openingDifference,
    },
    voucherSummary: {
      totalVouchers,
      balancedVouchers,
      unbalancedVouchers,
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
      totalInventoryLines,
      totalInventoryValue: totalInventoryValue.toFixed(2),
      byType: voucherByType,
    },
    guardrailStatus:
      criticalFailures > 0
        ? "blocked"
        : warningCount > 0
          ? "warnings_only"
          : "passed",
    criticalFailures,
    warningCount,
    anomalies,
  };
}

/** Reason code marking a staged item explicitly skipped/excluded by an operator. */
export const BRIDGE_SKIPPED_REASON_CODE = "SKIPPED_BY_USER";

/** True when a staged item has been skipped/excluded from batch commit. */
export function isBridgeItemSkipped(item: {
  validationStatus?: string | null;
  reasonCode?: string | null;
  diffSummary?: unknown;
}): boolean {
  if (item.validationStatus !== "noop") return false;
  if (item.reasonCode === BRIDGE_SKIPPED_REASON_CODE) return true;
  if (item.diffSummary && typeof item.diffSummary === "object") {
    return (item.diffSummary as Record<string, unknown>).skipped === true;
  }
  return false;
}

/** Returns any Tier-1 non-blocking warning attached to an otherwise `valid` staged item. */
export function getBridgeItemWarning(item: {
  entityType: string;
  validationStatus: string;
  sourceName: string;
  stagedPayload: unknown;
}): { code: "MISSING_HSN_SAC"; message: string } | null {
  if (item.validationStatus !== "valid" || item.entityType !== "stock_item") {
    return null;
  }
  const p =
    item.stagedPayload && typeof item.stagedPayload === "object"
      ? (item.stagedPayload as Record<string, unknown>)
      : {};
  const hsn = asStr(p.hsnSac ?? p.hsnCode);
  if (hsn) return null;

  const baseUnit = asStr(p.baseUnit);
  const qtyCheck =
    parseSafeDecimal(p.openingQuantity ?? p.openingQty, "0") ?? new Decimal(0);
  const valCheck = (
    parseSafeDecimal(p.openingValue, "0") ?? new Decimal(0)
  ).abs();
  const hasStockFootprint =
    Boolean(
      (baseUnit && baseUnit.toLowerCase() !== "not applicable") ||
      asStr(p.altUnit),
    ) ||
    !qtyCheck.isZero() ||
    !valCheck.isZero();
  const isService =
    !hasStockFootprint &&
    (p.itemType === "service" ||
      asStr(p.gstSupplyType).toLowerCase().includes("serv"));
  if (isService) return null;

  return {
    code: "MISSING_HSN_SAC",
    message: `Stock item "${item.sourceName}" has no HSN/SAC code.`,
  };
}

/** Recomputes item counts, batch readiness status, and Tier 1 report after inline fixes or conflict resolutions. */
export function computeBatchReadinessFromRows(
  allItems: ReadonlyArray<{
    entityType: string;
    tallyGuid: string;
    sourceName: string;
    operation?: string;
    validationStatus: string;
    reasonCode: string | null;
    reasonDetail: string | null;
    diffSummary?: unknown;
    stagedPayload: unknown;
  }>,
  openingDifference: string,
  existingSummary: unknown,
): {
  validItems: number;
  quarantinedItems: number;
  conflictItems: number;
  noopItems: number;
  skippedItems: number;
  warningItems: number;
  nextBatchStatus: "needs_fixes" | "ready_for_approval";
  integrityReport: BatchReconciliationReport;
  summary: Record<string, unknown>;
} {
  const validItems = allItems.filter(
    (i) => i.validationStatus === "valid",
  ).length;
  const quarantinedItems = allItems.filter(
    (i) => i.validationStatus === "invalid",
  ).length;
  const conflictItems = allItems.filter(
    (i) => i.validationStatus === "conflict",
  ).length;
  const noopItems = allItems.filter(
    (i) => i.validationStatus === "noop",
  ).length;
  const skippedItems = allItems.filter((i) => isBridgeItemSkipped(i)).length;
  const warningItems = allItems.filter(
    (i) => getBridgeItemWarning(i) !== null,
  ).length;
  const integrityReport = buildBatchReconciliationReport(
    allItems,
    openingDifference,
  );
  const nextBatchStatus =
    quarantinedItems > 0 ||
    conflictItems > 0 ||
    integrityReport.criticalFailures > 0
      ? "needs_fixes"
      : "ready_for_approval";
  const prev =
    existingSummary && typeof existingSummary === "object"
      ? (existingSummary as Record<string, unknown>)
      : {};
  return {
    validItems,
    quarantinedItems,
    conflictItems,
    noopItems,
    skippedItems,
    warningItems,
    nextBatchStatus,
    integrityReport,
    summary: {
      ...prev,
      skippedItems,
      warningItems,
      integrityReport,
    },
  };
}

/** Pre-flight Tier 1 guardrail executed before outbound TallyPrime writeback XML is enqueued. */
export function assertOutboundWritebackPayloadSafe(input: {
  entityType: "account" | "stock_item" | "voucher";
  name: string;
  action: "Create" | "Alter" | "Cancel";
  payload: Record<string, unknown>;
}): void {
  if (!input.name.trim()) {
    throw new Error("OUTBOUND_GUARDRAIL: Entity name cannot be empty.");
  }
  if (input.entityType === "stock_item") {
    const verdict = evaluateStockItemIntegrity(input.name, input.payload);
    if (verdict && verdict.severity === "critical") {
      throw new Error(
        `OUTBOUND_GUARDRAIL [${verdict.code}]: ${verdict.detail}`,
      );
    }
    const baseUnit = asStr(input.payload.baseUnit);
    if (!baseUnit) {
      throw new Error(
        `OUTBOUND_GUARDRAIL: Stock item "${input.name}" requires a valid base unit.`,
      );
    }
    const hsn = asStr(input.payload.hsnSac ?? input.payload.hsnCode);
    if (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn.replace(/\s+/g, ""))) {
      throw new Error(
        `OUTBOUND_GUARDRAIL [INVALID_HSN_SAC]: HSN/SAC "${hsn}" must be 4, 6, or 8 digits.`,
      );
    }
  } else if (input.entityType === "voucher" && input.action !== "Cancel") {
    const entries = Array.isArray(input.payload.ledgerEntries)
      ? (input.payload.ledgerEntries as Array<Record<string, unknown>>)
      : [];
    if (entries.length < 2) {
      throw new Error(
        "OUTBOUND_GUARDRAIL [EMPTY_VOUCHER_LINES]: Outbound voucher requires at least 2 ledger entries.",
      );
    }
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const l of entries) {
      dr = dr.plus(parseSafeDecimal(l.debit, "0")?.abs() ?? new Decimal(0));
      cr = cr.plus(parseSafeDecimal(l.credit, "0")?.abs() ?? new Decimal(0));
    }
    if (dr.minus(cr).abs().gte("0.01")) {
      throw new Error(
        `OUTBOUND_GUARDRAIL [UNBALANCED_VOUCHER]: Debit ${dr.toFixed(2)} != Credit ${cr.toFixed(2)}.`,
      );
    }
    const verdict = evaluateVoucherIntegrity(input.name, input.payload);
    if (verdict && verdict.severity === "critical") {
      throw new Error(
        `OUTBOUND_GUARDRAIL [${verdict.code}]: ${verdict.detail}`,
      );
    }
  }
}
