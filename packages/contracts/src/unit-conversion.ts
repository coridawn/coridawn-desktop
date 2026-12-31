import Decimal from "decimal.js";
import { ensureMoneyDecimalConfig } from "./money";

export interface UnitConversionEntry {
  altUnitId: string;
  altUnitSymbol?: string | null;
  factor: string;
  role?: "both" | "purchase" | "sales" | "packaging" | string | null;
}

export interface UnitBreakdownPart {
  unitSymbol: string;
  factor: string;
  quantity: string;
  role?: string | null;
}

function parsePositiveDecimal(raw: string, fallback = "1"): Decimal {
  ensureMoneyDecimalConfig();
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return new Decimal(fallback);
  const d = new Decimal(trimmed);
  if (!d.isFinite() || d.lte(0)) {
    throw new Error(
      `Conversion factor must be a positive number (got "${raw}").`,
    );
  }
  return d;
}

function parseQtyDecimal(raw: string): Decimal {
  ensureMoneyDecimalConfig();
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return new Decimal(0);
  const d = new Decimal(trimmed);
  return d.isFinite() ? d : new Decimal(0);
}

/**
 * Converts an entered transaction quantity in an alternate unit into base-unit quantity.
 * Convention: `1 alternate unit = conversionFactor × base unit`.
 */
export function computeBaseQuantity(
  enteredQty: string,
  conversionFactor: string,
): Decimal {
  const qty = parseQtyDecimal(enteredQty);
  const factor = parsePositiveDecimal(conversionFactor);
  return qty.mul(factor).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/**
 * Converts a canonical base-unit rate into the equivalent rate per alternate unit.
 * Lossless against repeated unit switches because callers always pass canonical baseRate.
 */
export function computeUnitRateFromBase(
  baseRate: string,
  conversionFactor: string,
): Decimal {
  const rate = parseQtyDecimal(baseRate);
  const factor = parsePositiveDecimal(conversionFactor);
  return rate.mul(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Converts an alternate-unit rate back into the canonical base-unit cost/rate (6dp).
 */
export function computeBaseRateFromUnit(
  unitRate: string,
  conversionFactor: string,
): Decimal {
  const rate = parseQtyDecimal(unitRate);
  const factor = parsePositiveDecimal(conversionFactor);
  return rate.div(factor).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/**
 * Validates item alternate-unit conversion rows:
 * - No self-conversion (altUnitId === baseUnitId)
 * - No duplicate altUnitId entries
 * - Factor strictly > 0, finite, and at most 6 decimal places
 */
export function validateItemUnitConversions(
  baseUnitId: string,
  rows: ReadonlyArray<{ altUnitId: string; factor: string }>,
): { valid: boolean; errors: string[] } {
  ensureMoneyDecimalConfig();
  const errors: string[] = [];
  const seen = new Set<string>();

  rows.forEach((row, idx) => {
    const label = `Conversion row ${idx + 1}`;
    const altId = (row.altUnitId ?? "").trim();
    if (!altId) {
      errors.push(`${label}: choose an alternate unit.`);
      return;
    }
    if (baseUnitId && altId === baseUnitId) {
      errors.push(
        `${label}: alternate unit cannot be the same as the base unit.`,
      );
    }
    if (seen.has(altId)) {
      errors.push(`${label}: duplicate alternate unit entry.`);
    }
    seen.add(altId);

    const rawFactor = (row.factor ?? "").trim();
    if (!rawFactor) {
      errors.push(`${label}: conversion factor is required.`);
      return;
    }
    try {
      const f = new Decimal(rawFactor);
      if (!f.isFinite() || f.lte(0)) {
        errors.push(`${label}: conversion factor must be greater than zero.`);
      } else if (f.decimalPlaces() > 6) {
        errors.push(
          `${label}: conversion factor supports up to 6 decimal places.`,
        );
      }
    } catch {
      errors.push(
        `${label}: conversion factor must be a valid decimal number.`,
      );
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Formats equivalent quantities in each configured alternate unit from a base quantity.
 * Convention: `1 ALT = factor × BASE` => `altQty = baseQty / factor`.
 */
export function formatMultiUnitBreakdown(
  baseQty: string,
  baseUnitSymbol: string,
  conversions: ReadonlyArray<{
    unitSymbol: string;
    factor: string;
    role?: string | null;
  }>,
): {
  primary: string;
  equivalents: UnitBreakdownPart[];
} {
  ensureMoneyDecimalConfig();
  const qty = parseQtyDecimal(baseQty);
  const cleanQty = qty.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString();
  const primary = `${cleanQty} ${baseUnitSymbol || "Nos"}`;

  const equivalents: UnitBreakdownPart[] = [];
  for (const conv of conversions) {
    const sym = (conv.unitSymbol ?? "").trim();
    if (!sym || sym.toLowerCase() === (baseUnitSymbol ?? "").toLowerCase()) {
      continue;
    }
    try {
      const f = new Decimal((conv.factor ?? "").trim());
      if (!f.isFinite() || f.lte(0)) continue;
      const altQty = qty
        .div(f)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toString();
      equivalents.push({
        unitSymbol: sym,
        factor: f.toString(),
        quantity: altQty,
        role: conv.role ?? null,
      });
    } catch {
      // Ignore malformed conversion row when formatting display breakdown.
    }
  }

  return { primary, equivalents };
}

/**
 * Formats a conversion ratio accurately using convention: `1 ALT = factor BASE`.
 */
export function formatConversionRatioLabel(
  altUnitSymbol: string,
  factor: string,
  baseUnitSymbol: string,
): string {
  ensureMoneyDecimalConfig();
  try {
    const f = new Decimal((factor ?? "").trim());
    const cleanFactor = f.isFinite() ? f.toString() : factor;
    return `1 ${altUnitSymbol} = ${cleanFactor} ${baseUnitSymbol}`;
  } catch {
    return `1 ${altUnitSymbol} = ${factor} ${baseUnitSymbol}`;
  }
}
