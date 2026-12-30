import Decimal from "decimal.js";
import { ITEM_UNIT_ROLE_LABELS, type ItemUnitRole } from "./masters-hierarchy";
import { normalizeItemUnitRole } from "./hierarchy-utils";

export interface WorkbookUnitConversionRow {
  rowNumber?: number;
  itemKey: string;
  altUnitSymbol: string;
  baseUnitSymbol: string;
  factor: string;
  role?: ItemUnitRole;
}

export interface WorkbookOpeningAllocationRow {
  id?: string;
  rowNumber?: number;
  itemKey: string;
  godownName: string;
  batchName?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  quantity: string;
  unitSymbol?: string | null;
  rate: string;
}

export interface ResolvedWorkbookOpeningAllocation {
  godownName: string;
  batchName: string | null;
  manufacturingDate: string | null;
  expiryDate: string | null;
  quantity: string;
  baseQuantity: string;
  unitSymbol: string | null;
  rate: string;
  baseRate: string;
}

export interface OpeningReconciliationResult {
  effectiveQty: string;
  effectiveRate: string;
  effectiveValue: string;
  allocationsBaseTotal: string;
  allocationsCount: number;
  godownCount: number;
  source: "none" | "items_summary" | "opening_sheet" | "conflict";
  status:
    "none" | "summary_only" | "rolled_up" | "matched" | "mismatch" | "invalid";
  resolvedAllocations: ResolvedWorkbookOpeningAllocation[];
  duplicatePairs: string[];
  errors: string[];
  warnings: string[];
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const RECONCILIATION_TOLERANCE = new Decimal("0.01");

/** Normalizes spreadsheet human role labels (e.g. "Purchase only") to canonical ItemUnitRole. */
export function normalizeImportUnitRoleLabel(
  raw: string | null | undefined,
): ItemUnitRole {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (!cleaned) return "both";
  if (
    cleaned === "purchase" ||
    cleaned === "purchase only" ||
    cleaned.startsWith("purchase")
  ) {
    return "purchase";
  }
  if (
    cleaned === "sales" ||
    cleaned === "sales only" ||
    cleaned.startsWith("sales only") ||
    cleaned === "sale" ||
    cleaned === "sale only"
  ) {
    return "sales";
  }
  if (cleaned === "packaging" || cleaned.startsWith("pack")) {
    return "packaging";
  }
  if (
    cleaned === "both" ||
    cleaned.includes("sales & purchase") ||
    cleaned.includes("purchase & sales")
  ) {
    return "both";
  }
  return normalizeItemUnitRole(cleaned);
}

export function formatImportUnitRoleLabel(role: ItemUnitRole): string {
  return ITEM_UNIT_ROLE_LABELS[role] ?? ITEM_UNIT_ROLE_LABELS.both;
}

function safeDecimal(raw: string | null | undefined, fallback = "0"): Decimal {
  const cleaned = (raw ?? "").trim().replace(/[₹$,\s]/g, "");
  if (!cleaned) return new Decimal(fallback);
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

export interface ImportedUnitValidationCandidate {
  altUnitSymbol: string;
  factor: string;
  role: ItemUnitRole;
}

export interface ImportedUnitValidationResult {
  ok: boolean;
  conversions: ImportedUnitValidationCandidate[];
  unitFactorsBySymbol: Map<string, string>;
  errors: string[];
}

/**
 * Validates imported item unit configuration:
 * - Alternate units cannot duplicate Base unit or each other
 * - Factor > 0 with at most 6 decimals
 * - Default Purchase / Sales units must match Base unit or a role-compatible alternate unit
 */
export function validateImportedItemUnits(params: {
  rowLabel?: string;
  isService: boolean;
  baseUnitSymbol: string;
  inlineConversions: ReadonlyArray<{
    altUnitSymbol?: string | null;
    factor?: string | null;
    role?: string | null;
  }>;
  sheetConversions?: ReadonlyArray<WorkbookUnitConversionRow>;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnit?: string | null;
}): ImportedUnitValidationResult {
  const prefix = params.rowLabel ? `${params.rowLabel}: ` : "";
  const baseUpper = params.baseUnitSymbol.trim().toUpperCase();
  const errors: string[] = [];
  const conversions: ImportedUnitValidationCandidate[] = [];
  const seenAlt = new Set<string>();
  const unitFactorsBySymbol = new Map<string, string>();
  if (baseUpper) unitFactorsBySymbol.set(baseUpper, "1");

  const combined = [
    ...params.inlineConversions.map((c) => ({
      alt: (c.altUnitSymbol ?? "").trim(),
      fac: (c.factor ?? "").trim(),
      role: normalizeImportUnitRoleLabel(c.role),
    })),
    ...(params.sheetConversions ?? []).map((c) => ({
      alt: c.altUnitSymbol.trim(),
      fac: c.factor.trim(),
      role: c.role ?? "both",
    })),
  ];

  for (const entry of combined) {
    if (!entry.alt && !entry.fac) continue;
    if (!entry.alt || !entry.fac) {
      errors.push(
        `${prefix}Alternate unit and conversion factor must both be provided together.`,
      );
      continue;
    }
    const altUpper = entry.alt.toUpperCase();
    if (altUpper === baseUpper) {
      errors.push(
        `${prefix}Alternate unit "${entry.alt}" cannot be the same as Base unit "${params.baseUnitSymbol}".`,
      );
      continue;
    }
    if (seenAlt.has(altUpper)) {
      errors.push(
        `${prefix}Duplicate alternate unit "${entry.alt}" on the same item.`,
      );
      continue;
    }
    let factorDec: Decimal;
    try {
      factorDec = new Decimal(entry.fac);
    } catch {
      errors.push(
        `${prefix}Alternate unit "${entry.alt}" has invalid factor "${entry.fac}".`,
      );
      continue;
    }
    if (
      !factorDec.isFinite() ||
      factorDec.lte(0) ||
      factorDec.decimalPlaces() > 6
    ) {
      errors.push(
        `${prefix}Factor for alternate unit "${entry.alt}" must be > 0 with at most 6 decimal places.`,
      );
      continue;
    }
    seenAlt.add(altUpper);
    const normalizedFactor = factorDec.toFixed(6);
    conversions.push({
      altUnitSymbol: altUpper,
      factor: normalizedFactor,
      role: entry.role,
    });
    unitFactorsBySymbol.set(altUpper, normalizedFactor);
  }

  if (!params.isService) {
    const defPur = (params.defaultPurchaseUnit ?? "").trim().toUpperCase();
    if (defPur && defPur !== baseUpper) {
      const matched = conversions.find((c) => c.altUnitSymbol === defPur);
      if (!matched) {
        errors.push(
          `${prefix}Default purchase unit "${params.defaultPurchaseUnit}" is not the Base unit or an alternate unit on this item.`,
        );
      } else if (matched.role !== "both" && matched.role !== "purchase") {
        errors.push(
          `${prefix}Default purchase unit "${params.defaultPurchaseUnit}" has role "${formatImportUnitRoleLabel(matched.role)}" and cannot be used as Purchase unit.`,
        );
      }
    }

    const defSales = (params.defaultSalesUnit ?? "").trim().toUpperCase();
    if (defSales && defSales !== baseUpper) {
      const matched = conversions.find((c) => c.altUnitSymbol === defSales);
      if (!matched) {
        errors.push(
          `${prefix}Default sales unit "${params.defaultSalesUnit}" is not the Base unit or an alternate unit on this item.`,
        );
      } else if (matched.role !== "both" && matched.role !== "sales") {
        errors.push(
          `${prefix}Default sales unit "${params.defaultSalesUnit}" has role "${formatImportUnitRoleLabel(matched.role)}" and cannot be used as Sales unit.`,
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    conversions,
    unitFactorsBySymbol,
    errors,
  };
}

/**
 * Reconciles `Items` summary opening stock with `Opening Stock` detailed rows
 * using Rules A, B, and C, alternate unit conversion to Base Units, duplicate
 * (godown, batch) detection, batch/expiry requirements, and expired warnings.
 */
export function reconcileItemOpeningStock(params: {
  rowLabel?: string;
  isService: boolean;
  baseUnitSymbol: string;
  summaryQty?: string | null;
  summaryRate?: string | null;
  summaryGodown?: string | null;
  summaryBatch?: string | null;
  summaryMfgDate?: string | null;
  summaryExpiryDate?: string | null;
  allocations: ReadonlyArray<WorkbookOpeningAllocationRow>;
  unitFactorsBySymbol: Map<string, string>;
  batchTracking: boolean;
  expiryTracking: boolean;
  todayIso?: string;
}): OpeningReconciliationResult {
  const prefix = params.rowLabel ? `${params.rowLabel}: ` : "";
  const baseUpper = params.baseUnitSymbol.trim().toUpperCase();
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const summaryQtyDec = safeDecimal(params.summaryQty, "0");
  const summaryRateDec = safeDecimal(params.summaryRate, "0");
  const hasSummaryQty = summaryQtyDec.gt(0);
  const hasAllocations = params.allocations.length > 0;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (params.isService) {
    if (hasSummaryQty || hasAllocations) {
      errors.push(
        `${prefix}Service items cannot hold opening stock allocations.`,
      );
      return {
        effectiveQty: "0.0000",
        effectiveRate: "0.00",
        effectiveValue: "0.00",
        allocationsBaseTotal: "0.0000",
        allocationsCount: 0,
        godownCount: 0,
        source: "conflict",
        status: "invalid",
        resolvedAllocations: [],
        duplicatePairs: [],
        errors,
        warnings,
      };
    }
    return {
      effectiveQty: "0.0000",
      effectiveRate: "0.00",
      effectiveValue: "0.00",
      allocationsBaseTotal: "0.0000",
      allocationsCount: 0,
      godownCount: 0,
      source: "none",
      status: "none",
      resolvedAllocations: [],
      duplicatePairs: [],
      errors,
      warnings,
    };
  }

  // Rule B / None when Opening Stock sheet has no allocations for this item
  if (!hasAllocations) {
    if (!hasSummaryQty) {
      return {
        effectiveQty: "0.0000",
        effectiveRate: summaryRateDec.toFixed(2),
        effectiveValue: "0.00",
        allocationsBaseTotal: "0.0000",
        allocationsCount: 0,
        godownCount: 0,
        source: "none",
        status: "none",
        resolvedAllocations: [],
        duplicatePairs: [],
        errors,
        warnings,
      };
    }

    const godownName = (params.summaryGodown ?? "").trim();
    const batchName = (params.summaryBatch ?? "").trim() || null;
    const mfgDate = (params.summaryMfgDate ?? "").trim() || null;
    const expiryDate = (params.summaryExpiryDate ?? "").trim() || null;

    if (params.batchTracking && !batchName) {
      errors.push(
        `${prefix}Batch tracking is enabled: provide "Opening batch" or allocate batches on the Opening Stock sheet.`,
      );
    }
    if (params.expiryTracking && !expiryDate) {
      errors.push(
        `${prefix}Expiry tracking is enabled: provide "Expiry date" or allocate batches on the Opening Stock sheet.`,
      );
    }
    if (mfgDate && !ISO_DATE_REGEX.test(mfgDate)) {
      errors.push(
        `${prefix}Mfg date "${mfgDate}" must be in YYYY-MM-DD format.`,
      );
    }
    if (expiryDate && !ISO_DATE_REGEX.test(expiryDate)) {
      errors.push(
        `${prefix}Expiry date "${expiryDate}" must be in YYYY-MM-DD format.`,
      );
    }
    if (
      mfgDate &&
      expiryDate &&
      ISO_DATE_REGEX.test(mfgDate) &&
      ISO_DATE_REGEX.test(expiryDate) &&
      expiryDate < mfgDate
    ) {
      errors.push(
        `${prefix}Expiry date (${expiryDate}) cannot be earlier than Mfg date (${mfgDate}).`,
      );
    }
    if (
      expiryDate &&
      ISO_DATE_REGEX.test(expiryDate) &&
      expiryDate < todayIso
    ) {
      warnings.push(
        `${prefix}Opening batch "${batchName ?? "Default"}" is already expired (${expiryDate}).`,
      );
    }

    const qtyFixed = summaryQtyDec.toFixed(4);
    const rateFixed = summaryRateDec.toFixed(2);
    const valFixed = summaryQtyDec.mul(summaryRateDec).toFixed(2);

    return {
      effectiveQty: qtyFixed,
      effectiveRate: rateFixed,
      effectiveValue: valFixed,
      allocationsBaseTotal: qtyFixed,
      allocationsCount: 1,
      godownCount: godownName ? 1 : 0,
      source: "items_summary",
      status: errors.length > 0 ? "invalid" : "summary_only",
      resolvedAllocations: [
        {
          godownName,
          batchName,
          manufacturingDate: mfgDate,
          expiryDate,
          quantity: qtyFixed,
          baseQuantity: qtyFixed,
          unitSymbol: baseUpper || null,
          rate: rateFixed,
          baseRate: rateFixed,
        },
      ],
      duplicatePairs: [],
      errors,
      warnings,
    };
  }

  // Opening Stock sheet has rows (Rule A or Rule C)
  const seenPairs = new Map<string, number>();
  const duplicatePairs: string[] = [];
  const distinctGodowns = new Set<string>();
  const resolvedAllocations: ResolvedWorkbookOpeningAllocation[] = [];
  let totalBaseQty = new Decimal(0);
  let totalValue = new Decimal(0);

  for (let i = 0; i < params.allocations.length; i += 1) {
    const raw = params.allocations[i]!;
    const allocLabel = raw.rowNumber
      ? `Opening Stock row ${raw.rowNumber}`
      : `Opening allocation #${i + 1}`;
    const gName = raw.godownName.trim();
    const bName = (raw.batchName ?? "").trim() || null;
    const mfg = (raw.manufacturingDate ?? "").trim() || null;
    const exp = (raw.expiryDate ?? "").trim() || null;
    const unitUpper = (raw.unitSymbol ?? "").trim().toUpperCase();

    if (!gName) {
      errors.push(`${prefix}${allocLabel}: Godown is required.`);
    } else {
      distinctGodowns.add(gName.toLowerCase());
    }

    const rawQty = safeDecimal(raw.quantity, "NaN");
    if (!rawQty.isFinite() || rawQty.lte(0)) {
      errors.push(`${prefix}${allocLabel}: Quantity must be greater than 0.`);
      continue;
    }

    const rawRate = raw.rate.trim()
      ? safeDecimal(raw.rate, "NaN")
      : summaryRateDec;
    if (!rawRate.isFinite() || rawRate.lt(0)) {
      errors.push(`${prefix}${allocLabel}: Rate must be >= 0.`);
      continue;
    }

    let factor = new Decimal(1);
    if (unitUpper && unitUpper !== baseUpper) {
      const matchedFactor = params.unitFactorsBySymbol.get(unitUpper);
      if (!matchedFactor) {
        errors.push(
          `${prefix}${allocLabel}: Unit "${raw.unitSymbol}" is not configured as Base or Alternate unit for this item.`,
        );
        continue;
      }
      factor = new Decimal(matchedFactor);
    }

    if (params.batchTracking && !bName) {
      errors.push(
        `${prefix}${allocLabel}: Batch tracking is enabled so Batch number is required.`,
      );
    }
    if (params.expiryTracking && !exp) {
      errors.push(
        `${prefix}${allocLabel}: Expiry tracking is enabled so Expiry date is required.`,
      );
    }
    if (mfg && !ISO_DATE_REGEX.test(mfg)) {
      errors.push(
        `${prefix}${allocLabel}: Mfg date "${mfg}" must use YYYY-MM-DD.`,
      );
    }
    if (exp && !ISO_DATE_REGEX.test(exp)) {
      errors.push(
        `${prefix}${allocLabel}: Expiry date "${exp}" must use YYYY-MM-DD.`,
      );
    }
    if (
      mfg &&
      exp &&
      ISO_DATE_REGEX.test(mfg) &&
      ISO_DATE_REGEX.test(exp) &&
      exp < mfg
    ) {
      errors.push(
        `${prefix}${allocLabel}: Expiry date (${exp}) cannot be earlier than Mfg date (${mfg}).`,
      );
    }
    if (exp && ISO_DATE_REGEX.test(exp) && exp < todayIso) {
      warnings.push(
        `${prefix}${allocLabel}: Batch "${bName ?? "Default"}" is already expired (${exp}).`,
      );
    }

    const pairKey = `${gName.toLowerCase()}::${(bName ?? "").toLowerCase()}`;
    if (gName) {
      const count = (seenPairs.get(pairKey) ?? 0) + 1;
      seenPairs.set(pairKey, count);
      if (count === 2) {
        duplicatePairs.push(`${gName}${bName ? ` / ${bName}` : ""}`);
      }
    }

    const baseQty = rawQty.mul(factor);
    const baseRate = factor.gt(0) ? rawRate.div(factor) : rawRate;
    const rowValue = rawQty.mul(rawRate);
    totalBaseQty = totalBaseQty.plus(baseQty);
    totalValue = totalValue.plus(rowValue);

    resolvedAllocations.push({
      godownName: gName,
      batchName: bName,
      manufacturingDate: mfg,
      expiryDate: exp,
      quantity: rawQty.toFixed(4),
      baseQuantity: baseQty.toFixed(4),
      unitSymbol: unitUpper || baseUpper || null,
      rate: rawRate.toFixed(2),
      baseRate: baseRate.toFixed(2),
    });
  }

  if (duplicatePairs.length > 0) {
    errors.push(
      `${prefix}Duplicate Opening Stock rows for (${duplicatePairs.join(", ")}). Use unique batch numbers per godown or merge duplicate rows.`,
    );
  }

  const weightedRate = totalBaseQty.gt(0)
    ? totalValue.div(totalBaseQty)
    : summaryRateDec;
  const allocTotalFixed = totalBaseQty.toFixed(4);
  const weightedRateFixed = weightedRate.toFixed(2);
  const totalValueFixed = totalValue.toFixed(2);

  if (hasSummaryQty) {
    const diff = totalBaseQty.minus(summaryQtyDec).abs();
    if (diff.gt(RECONCILIATION_TOLERANCE)) {
      errors.push(
        `${prefix}Opening quantity mismatch: Items sheet has ${summaryQtyDec.toFixed(4)} ${params.baseUnitSymbol}, but Opening Stock sheet sums to ${allocTotalFixed} ${params.baseUnitSymbol}.`,
      );
      return {
        effectiveQty: allocTotalFixed,
        effectiveRate: weightedRateFixed,
        effectiveValue: totalValueFixed,
        allocationsBaseTotal: allocTotalFixed,
        allocationsCount: resolvedAllocations.length,
        godownCount: distinctGodowns.size,
        source: "conflict",
        status: "mismatch",
        resolvedAllocations,
        duplicatePairs,
        errors,
        warnings,
      };
    }
    return {
      effectiveQty: allocTotalFixed,
      effectiveRate: weightedRateFixed,
      effectiveValue: totalValueFixed,
      allocationsBaseTotal: allocTotalFixed,
      allocationsCount: resolvedAllocations.length,
      godownCount: distinctGodowns.size,
      source: "opening_sheet",
      status: errors.length > 0 ? "invalid" : "matched",
      resolvedAllocations,
      duplicatePairs,
      errors,
      warnings,
    };
  }

  // Rule A: Items summary Qty blank/0 -> roll up from Opening Stock sheet
  return {
    effectiveQty: allocTotalFixed,
    effectiveRate: weightedRateFixed,
    effectiveValue: totalValueFixed,
    allocationsBaseTotal: allocTotalFixed,
    allocationsCount: resolvedAllocations.length,
    godownCount: distinctGodowns.size,
    source: "opening_sheet",
    status: errors.length > 0 ? "invalid" : "rolled_up",
    resolvedAllocations,
    duplicatePairs,
    errors,
    warnings,
  };
}

/** Merges duplicate (godown, batch) workbook allocations by summing Base Quantities and weighted-averaging rate. */
export function mergeDuplicateWorkbookAllocations(
  allocations: ReadonlyArray<WorkbookOpeningAllocationRow>,
  baseUnitSymbol: string,
  unitFactorsBySymbol: Map<string, string>,
): WorkbookOpeningAllocationRow[] {
  const baseUpper = baseUnitSymbol.trim().toUpperCase();
  const buckets = new Map<
    string,
    {
      row: WorkbookOpeningAllocationRow;
      totalBaseQty: Decimal;
      totalValue: Decimal;
    }
  >();

  for (const r of allocations) {
    const gName = r.godownName.trim();
    const bName = (r.batchName ?? "").trim();
    const key = `${gName.toLowerCase()}::${bName.toLowerCase()}`;
    const qty = safeDecimal(r.quantity, "0");
    const rate = safeDecimal(r.rate, "0");
    const unitUpper = (r.unitSymbol ?? "").trim().toUpperCase();
    const factor =
      unitUpper && unitUpper !== baseUpper
        ? safeDecimal(unitFactorsBySymbol.get(unitUpper), "1")
        : new Decimal(1);
    const baseQty = qty.mul(factor);
    const rowValue = qty.mul(rate);

    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        row: {
          ...r,
          godownName: gName,
          batchName: bName || null,
          unitSymbol: baseUpper || null,
        },
        totalBaseQty: baseQty,
        totalValue: rowValue,
      });
    } else {
      existing.totalBaseQty = existing.totalBaseQty.plus(baseQty);
      existing.totalValue = existing.totalValue.plus(rowValue);
      if (!existing.row.manufacturingDate && r.manufacturingDate) {
        existing.row.manufacturingDate = r.manufacturingDate;
      }
      if (!existing.row.expiryDate && r.expiryDate) {
        existing.row.expiryDate = r.expiryDate;
      }
    }
  }

  return Array.from(buckets.values()).map(
    ({ row, totalBaseQty, totalValue }) => {
      const avgRate = totalBaseQty.gt(0)
        ? totalValue.div(totalBaseQty)
        : new Decimal(0);
      return {
        ...row,
        quantity: totalBaseQty.toFixed(4),
        rate: avgRate.toFixed(2),
        unitSymbol: baseUpper || null,
      };
    },
  );
}

/** Finds Opening Stock rows whose Item Name / SKU matches no item row on the Items sheet. */
export function findOrphanOpeningAllocations(
  knownItemKeys: Set<string>,
  allocations: ReadonlyArray<WorkbookOpeningAllocationRow>,
): WorkbookOpeningAllocationRow[] {
  return allocations.filter((a) => {
    const k = a.itemKey.trim().toLowerCase();
    return k.length > 0 && !knownItemKeys.has(k);
  });
}
