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
  const reorder = parseNonNegativeDecimal(input.reorderLevel);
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
