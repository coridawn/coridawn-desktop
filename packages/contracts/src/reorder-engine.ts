import Decimal from "decimal.js";

export interface ReorderPolicyInput {
  reorderLevel?: string | null;
  minOrderQty?: string | null;
  maxOrderQty?: string | null;
}

export interface ReorderValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface ReorderPrimaryAltUnitInput {
  altUnitSymbol: string;
  baseUnitSymbol?: string | null;
  /** 1 alternate unit = factor * base unit (factor > 0) */
  factor: string;
}

export interface ReorderSuggestionInput {
  currentAvailableStock: string | null | undefined;
  reorderLevel: string | null | undefined;
  minOrderQty?: string | null | undefined;
  maxOrderQty?: string | null | undefined;
  baseUnitLabel?: string | null | undefined;
  primaryAltConversion?: ReorderPrimaryAltUnitInput | null | undefined;
}

export type ReorderHealthStatus =
  | "unconfigured"
  | "healthy"
  | "reorder_required"
  | "out_of_stock";

export interface ReorderSuggestionResult {
  status: ReorderHealthStatus;
  needsReorder: boolean;
  currentAvailableStock: string;
  reorderLevel: string | null;
  minOrderQty: string | null;
  maxOrderQty: string | null;
  shortfallQty: string;
  suggestedOrderQty: string;
  moqApplied: boolean;
  capApplied: boolean;
  capExceeded: boolean;
  altUnitQty: string | null;
  altUnitLabel: string | null;
  altUnitHint: string | null;
}

function parseNonNegativeDecimal(
  raw: string | null | undefined,
): Decimal | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const d = new Decimal(trimmed);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function validateReorderPolicy(
  policy: ReorderPolicyInput,
): ReorderValidationResult {
  const errors: Record<string, string> = {};

  const reorder = parseNonNegativeDecimal(policy.reorderLevel);
  const minQty = parseNonNegativeDecimal(policy.minOrderQty);
  const maxQty = parseNonNegativeDecimal(policy.maxOrderQty);

  if (policy.reorderLevel && policy.reorderLevel.trim() && !reorder) {
    errors.reorderLevel = "Enter a valid number for reorder level.";
  } else if (reorder && reorder.lt(0)) {
    errors.reorderLevel = "Reorder level cannot be negative.";
  }

  if (policy.minOrderQty && policy.minOrderQty.trim() && !minQty) {
    errors.reorderMinOrderQty = "Enter a valid number for min order quantity.";
  } else if (minQty && minQty.lt(0)) {
    errors.reorderMinOrderQty = "Min order quantity cannot be negative.";
  }

  if (policy.maxOrderQty && policy.maxOrderQty.trim() && !maxQty) {
    errors.reorderMaxOrderQty = "Enter a valid number for max order quantity.";
  } else if (maxQty && maxQty.lt(0)) {
    errors.reorderMaxOrderQty = "Max order quantity cannot be negative.";
  }

  if (minQty && maxQty && maxQty.gt(0) && maxQty.lt(minQty)) {
    errors.reorderMaxOrderQty =
      "Max order quantity must be greater than or equal to min order quantity.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Pure Decimal.js Suggested Order calculator (zero floating-point arithmetic):
 * - Healthy when `reorderLevel <= 0` or `currentAvailableStock > reorderLevel`
 * - Triggered when `reorderLevel > 0` and `currentAvailableStock <= reorderLevel`
 * - `shortfall = max(0, reorderLevel - currentAvailableStock)` (equals 0 when stock == reorderLevel,
 *   unless MOQ floor raises it so the team orders at least MOQ!)
 * - Floored by `minOrderQty` (if > 0)
 * - Capped by `maxOrderQty` (if > 0), setting `capExceeded = true` when uncapped order > maxOrderQty
 */
export function computeReorderSuggestion(
  input: ReorderSuggestionInput,
): ReorderSuggestionResult {
  const available =
    parseNonNegativeDecimal(input.currentAvailableStock) ?? new Decimal(0);
  const reorder = parseNonNegativeDecimal(
    input.reorderLevel == null ? null : String(input.reorderLevel),
  );
  const minOrder = parseNonNegativeDecimal(input.minOrderQty);
  const maxOrder = parseNonNegativeDecimal(input.maxOrderQty);

  const effectiveReorder = reorder && reorder.gt(0) ? reorder : null;
  const effectiveMin = minOrder && minOrder.gt(0) ? minOrder : null;
  const effectiveMax = maxOrder && maxOrder.gt(0) ? maxOrder : null;

  if (!effectiveReorder) {
    return {
      status: "unconfigured",
      needsReorder: false,
      currentAvailableStock: available.toFixed(4),
      reorderLevel: null,
      minOrderQty: effectiveMin ? effectiveMin.toFixed(4) : null,
      maxOrderQty: effectiveMax ? effectiveMax.toFixed(4) : null,
      shortfallQty: "0.0000",
      suggestedOrderQty: "0.0000",
      moqApplied: false,
      capApplied: false,
      capExceeded: false,
      altUnitQty: null,
      altUnitLabel: null,
      altUnitHint: null,
    };
  }

  if (available.gt(effectiveReorder)) {
    return {
      status: "healthy",
      needsReorder: false,
      currentAvailableStock: available.toFixed(4),
      reorderLevel: effectiveReorder.toFixed(4),
      minOrderQty: effectiveMin ? effectiveMin.toFixed(4) : null,
      maxOrderQty: effectiveMax ? effectiveMax.toFixed(4) : null,
      shortfallQty: "0.0000",
      suggestedOrderQty: "0.0000",
      moqApplied: false,
      capApplied: false,
      capExceeded: false,
      altUnitQty: null,
      altUnitLabel: null,
      altUnitHint: null,
    };
  }

  const shortfall = Decimal.max(0, effectiveReorder.minus(available));
  const afterMoq = effectiveMin
    ? Decimal.max(shortfall, effectiveMin)
    : shortfall;
  const moqApplied = Boolean(effectiveMin && afterMoq.gt(shortfall));

  const capExceeded = Boolean(effectiveMax && afterMoq.gt(effectiveMax));
  const suggested = effectiveMax
    ? Decimal.min(afterMoq, effectiveMax)
    : afterMoq;

  let altUnitQty: string | null = null;
  let altUnitLabel: string | null = null;
  let altUnitHint: string | null = null;
  if (input.primaryAltConversion && suggested.gt(0)) {
    const factor = parseNonNegativeDecimal(input.primaryAltConversion.factor);
    if (factor && factor.gt(0)) {
      const altCount = suggested
        .div(factor)
        .toDecimalPlaces(2, Decimal.ROUND_CEIL);
      altUnitQty = altCount.toString();
      altUnitLabel = input.primaryAltConversion.altUnitSymbol;
      const baseSym =
        input.primaryAltConversion.baseUnitSymbol ??
        input.baseUnitLabel ??
        "Unit";
      altUnitHint = `≈ ${altUnitQty} ${altUnitLabel} (1 ${altUnitLabel} = ${factor.toString()} ${baseSym})`;
    }
  }

  return {
    status: available.lte(0) ? "out_of_stock" : "reorder_required",
    needsReorder: true,
    currentAvailableStock: available.toFixed(4),
    reorderLevel: effectiveReorder.toFixed(4),
    minOrderQty: effectiveMin ? effectiveMin.toFixed(4) : null,
    maxOrderQty: effectiveMax ? effectiveMax.toFixed(4) : null,
    shortfallQty: shortfall.toFixed(4),
    suggestedOrderQty: suggested.toFixed(4),
    moqApplied,
    capApplied: capExceeded,
    capExceeded,
    altUnitQty,
    altUnitLabel,
    altUnitHint,
  };
}

export type StockAvailabilityStatus =
  | "out_of_stock"
  | "low_stock"
  | "healthy"
  | "unconfigured";

export interface StockStatusClassification {
  status: StockAvailabilityStatus;
  /** True iff not a service, reorderLevel > 0, and 0 < qty <= reorderLevel. */
  isLowStock: boolean;
  /** True iff not a service and qty <= 0. */
  isOutOfStock: boolean;
  /** True iff not a service, reorderLevel > 0, and qty <= reorderLevel (includes out_of_stock). */
  needsReorder: boolean;
}

/**
 * Single authoritative low-stock and out-of-stock classifier shared across
 * Items page, Stock page, valuation, and reorder APIs:
 *   low = 0 < qty <= reorder_level
 *   out = qty <= 0
 */
export function classifyStockStatus(input: {
  quantity: string | number | null | undefined;
  reorderLevel: string | number | null | undefined;
  isService?: boolean;
}): StockStatusClassification {
  if (input.isService) {
    return {
      status: "unconfigured",
      isLowStock: false,
      isOutOfStock: false,
      needsReorder: false,
    };
  }
  let qty = new Decimal(0);
  try {
    const rawQty = String(input.quantity ?? "0").trim();
    if (rawQty) qty = new Decimal(rawQty);
  } catch {
    qty = new Decimal(0);
  }
  if (!qty.isFinite()) qty = new Decimal(0);

  const reorder = parseNonNegativeDecimal(
    input.reorderLevel == null ? null : String(input.reorderLevel),
  );
  const hasReorder = Boolean(reorder && reorder.gt(0));
  const out = qty.lte(0);
  const low = Boolean(hasReorder && !out && qty.lte(reorder!));
  const needsReorder = Boolean(hasReorder && qty.lte(reorder!));
  const status: StockAvailabilityStatus = out
    ? "out_of_stock"
    : low
      ? "low_stock"
      : hasReorder
        ? "healthy"
        : "unconfigured";

  return {
    status,
    isLowStock: low,
    isOutOfStock: out,
    needsReorder,
  };
}

export function isLowStockStatus(input: {
  quantity: string | number | null | undefined;
  reorderLevel: string | number | null | undefined;
  isService?: boolean;
}): boolean {
  return classifyStockStatus(input).isLowStock;
}

export function isOutOfStockStatus(input: {
  quantity: string | number | null | undefined;
  reorderLevel: string | number | null | undefined;
  isService?: boolean;
}): boolean {
  return classifyStockStatus(input).isOutOfStock;
}

export interface ImportedReorderValidationResult {
  valid: boolean;
  normalizedValue: string | null;
  needsReview: boolean;
  error: string | null;
  warning: string | null;
}

/**
 * Validates that an imported reorder level is expressed in the item's base unit
 * and flags implausible values (> 100x trailing 12-month monthly usage) for review.
 */
export function validateImportedReorderLevel(input: {
  reorderLevel: string | number | null | undefined;
  baseUnitSymbol?: string | null;
  altUnitSymbols?: ReadonlyArray<string | null | undefined>;
  trailing12MonthMonthlyUsage?: string | number | null | undefined;
}): ImportedReorderValidationResult {
  const raw = String(input.reorderLevel ?? "").trim();
  if (!raw) {
    return {
      valid: true,
      normalizedValue: null,
      needsReview: false,
      error: null,
      warning: null,
    };
  }

  // Extract optional unit suffix if user pasted "50 BOX" instead of bare base-unit number
  const match = raw.match(
    /^([+-]?(?:\d+\.?\d*|\.\d+))\s*([A-Za-z][A-Za-z0-9._/-]*)?$/,
  );
  if (!match) {
    return {
      valid: false,
      normalizedValue: null,
      needsReview: true,
      error: `Reorder level "${raw}" must be a non-negative number in the base unit${input.baseUnitSymbol ? ` (${input.baseUnitSymbol})` : ""}.`,
      warning: null,
    };
  }

  let qtyDec: Decimal;
  try {
    qtyDec = new Decimal(match[1]!);
  } catch {
    return {
      valid: false,
      normalizedValue: null,
      needsReview: true,
      error: `Invalid reorder level "${raw}".`,
      warning: null,
    };
  }
  if (!qtyDec.isFinite() || qtyDec.isNegative()) {
    return {
      valid: false,
      normalizedValue: null,
      needsReview: true,
      error: `Reorder level "${raw}" cannot be negative.`,
      warning: null,
    };
  }

  const suffixUnit = match[2]?.trim().toLowerCase() ?? "";
  const baseNorm = input.baseUnitSymbol?.trim().toLowerCase() ?? "";
  if (suffixUnit && baseNorm && suffixUnit !== baseNorm) {
    const altMatch = (input.altUnitSymbols ?? []).some(
      (u) => u && u.trim().toLowerCase() === suffixUnit,
    );
    return {
      valid: false,
      normalizedValue: null,
      needsReview: true,
      error: altMatch
        ? `Reorder level unit "${match[2]}" is an alternate unit; enter reorder level in base unit "${input.baseUnitSymbol}".`
        : `Reorder level unit "${match[2]}" does not match base unit "${input.baseUnitSymbol}".`,
      warning: null,
    };
  }

  const normalizedValue = qtyDec.toFixed(4);
  let warning: string | null = null;
  let needsReview = false;
  const usageDec = parseNonNegativeDecimal(
    input.trailing12MonthMonthlyUsage == null
      ? null
      : String(input.trailing12MonthMonthlyUsage),
  );
  if (usageDec && usageDec.gt(0) && qtyDec.gt(usageDec.times(100))) {
    needsReview = true;
    warning = `Reorder level (${qtyDec.toString()} ${input.baseUnitSymbol ?? "units"}) exceeds 100x trailing 12-month monthly usage (${usageDec.toString()}); flagged for review.`;
  }

  return {
    valid: true,
    normalizedValue,
    needsReview,
    error: null,
    warning,
  };
}
