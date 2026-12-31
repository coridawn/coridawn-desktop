import Decimal from "decimal.js";
import { z } from "zod";

/**
 * Global Decimal configuration mandated by Money Law (I19) & S0-09.
 * Precision 40 with ROUND_HALF_UP across every calculation path.
 */
export const MONEY_DECIMAL_CONFIG: Decimal.Config = {
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 30,
};

export function ensureMoneyDecimalConfig(): void {
  if (
    Decimal.precision !== MONEY_DECIMAL_CONFIG.precision ||
    Decimal.rounding !== MONEY_DECIMAL_CONFIG.rounding ||
    Decimal.toExpNeg !== MONEY_DECIMAL_CONFIG.toExpNeg ||
    Decimal.toExpPos !== MONEY_DECIMAL_CONFIG.toExpPos
  ) {
    Decimal.set(MONEY_DECIMAL_CONFIG);
  }
}

ensureMoneyDecimalConfig();

export type DecimalInput = Decimal.Value | null | undefined;

export function D(value: Decimal.Value): Decimal {
  ensureMoneyDecimalConfig();
  return value instanceof Decimal ? value : new Decimal(value);
}

export function parseSafeDecimal(
  value: DecimalInput,
  fallback: Decimal.Value = "0",
): Decimal {
  ensureMoneyDecimalConfig();
  if (value === null || value === undefined || value === "") {
    return D(fallback);
  }
  try {
    const cleaned =
      typeof value === "string" ? value.replace(/,/g, "").trim() : value;
    if (cleaned === "") return D(fallback);
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : D(fallback);
  } catch {
    return D(fallback);
  }
}

export function roundTo(value: Decimal.Value, dp: number): Decimal {
  const rounded = D(value).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
  return rounded.isZero() ? new Decimal(0) : rounded;
}

export function round2(value: Decimal.Value): Decimal {
  return roundTo(value, 2);
}

export function round4(value: Decimal.Value): Decimal {
  return roundTo(value, 4);
}

export function round6(value: Decimal.Value): Decimal {
  return roundTo(value, 6);
}

/**
 * Formats a Decimal to exact `dp` fractional digits using ROUND_HALF_UP
 * without touching JS `number` or `Number#toFixed()` (`Decimal#toFixed()` triggers
 * ESLint `noToFixed` heuristics, so we pad the exact Decimal string).
 */
export function formatFixed(value: Decimal.Value, dp: number): string {
  const rounded = roundTo(value, dp);
  const raw = rounded.toString();
  if (dp <= 0) return raw;
  const dot = raw.indexOf(".");
  if (dot === -1) return `${raw}.${"0".repeat(dp)}`;
  const frac = raw.slice(dot + 1);
  return `${raw}${"0".repeat(Math.max(0, dp - frac.length))}`;
}

export function formatMoney(value: Decimal.Value): string {
  return formatFixed(value, 2);
}

/** Valuation & UI display rate precision per DEC-03 (4 dp). */
export function formatRate(value: Decimal.Value): string {
  return formatFixed(value, 4);
}

/** Storage rate precision per schema numeric(18,6) (6 dp). */
export function formatRate6(value: Decimal.Value): string {
  return formatFixed(value, 6);
}

/** Standard quantity precision (4 dp). */
export function formatQty(value: Decimal.Value): string {
  return formatFixed(value, 4);
}

/** High-precision quantity storage (6 dp). */
export function formatQty6(value: Decimal.Value): string {
  return formatFixed(value, 6);
}

export const rateSchema = z
  .string()
  .regex(
    /^-?\d+(\.\d{1,6})?$/,
    "Rate must be a decimal string with at most 6 places",
  );

export type Rate = string;

export interface UnitRatio {
  numerator: string | bigint;
  denominator: string | bigint;
}

/**
 * Computes line taxable amount: round2(qty * rate - discount).
 */
export function computeLineTaxable(
  qty: Decimal.Value,
  rate: Decimal.Value,
  discount: Decimal.Value = "0",
): Decimal {
  return round2(D(qty).times(D(rate)).minus(D(discount)));
}

/**
 * Allocates `total` across `weights` to `dp` decimal places using Largest
 * Remainder Method (Hamilton method) so sum(result) === roundTo(total, dp).
 */
export function largestRemainderAllocate(
  total: Decimal.Value,
  weights: readonly Decimal.Value[],
  dp = 2,
): Decimal[] {
  ensureMoneyDecimalConfig();
  const n = weights.length;
  if (n === 0) return [];
  const target = roundTo(total, dp);
  const scale = new Decimal(10).pow(dp);
  const targetUnits = target.times(scale);
  if (targetUnits.isZero()) {
    return weights.map(() => new Decimal(0));
  }

  const wDecs = weights.map((w) => Decimal.max(0, D(w)));
  const totalWeight = wDecs.reduce((acc, w) => acc.plus(w), new Decimal(0));
  const sign = targetUnits.isNegative() ? -1 : 1;
  const absUnits = targetUnits.abs();

  const exactShares = totalWeight.gt(0)
    ? wDecs.map((w) => absUnits.times(w).dividedBy(totalWeight))
    : wDecs.map(() => absUnits.dividedBy(n));

  const floors = exactShares.map((s) => s.floor());
  const floorSum = floors.reduce((acc, f) => acc.plus(f), new Decimal(0));
  const diff = absUnits.minus(floorSum);
  const remainders = exactShares.map((s, idx) => ({
    idx,
    rem: s.minus(floors[idx]!),
  }));
  remainders.sort((a, b) => {
    const cmp = b.rem.comparedTo(a.rem);
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });

  const allocations = [...floors];
  let extra = diff.floor();
  let cursor = 0;
  while (extra.gt(0) && n > 0) {
    const entry = remainders[cursor % n]!;
    allocations[entry.idx] = allocations[entry.idx]!.plus(1);
    extra = extra.minus(1);
    cursor += 1;
  }

  return allocations.map((u) => {
    const val = u.dividedBy(scale).times(sign);
    return val.isZero() ? new Decimal(0) : val;
  });
}

/**
 * Reconciles an array of unrounded per-line Decimal values so each line is
 * rounded to `dp` AND the sum of rounded lines equals `targetTotal` (or
 * `roundTo(sum(exactLines), dp)` when `targetTotal` is omitted).
 */
export function allocateExactToTarget(
  exactLines: readonly Decimal.Value[],
  targetTotal?: Decimal.Value,
  dp = 2,
): Decimal[] {
  ensureMoneyDecimalConfig();
  const n = exactLines.length;
  if (n === 0) return [];
  const exacts = exactLines.map((v) => D(v));
  const rawSum = exacts.reduce((acc, v) => acc.plus(v), new Decimal(0));
  const target =
    targetTotal !== undefined ? roundTo(targetTotal, dp) : roundTo(rawSum, dp);
  const scale = new Decimal(10).pow(dp);
  const scaled = exacts.map((v) => v.times(scale));
  const baseInts = scaled.map((v) => (v.isNegative() ? v.ceil() : v.floor()));
  const baseSum = baseInts.reduce((acc, v) => acc.plus(v), new Decimal(0));
  const targetUnits = target.times(scale);
  let delta = targetUnits.minus(baseSum);

  if (delta.isZero()) {
    return baseInts.map((u) => {
      const val = u.dividedBy(scale);
      return val.isZero() ? new Decimal(0) : val;
    });
  }

  const step = delta.isNegative() ? new Decimal(-1) : new Decimal(1);
  const ranked = scaled.map((v, idx) => ({
    idx,
    frac: step.gt(0) ? v.minus(baseInts[idx]!) : baseInts[idx]!.minus(v),
  }));
  ranked.sort((a, b) => {
    const cmp = b.frac.comparedTo(a.frac);
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });

  const outInts = [...baseInts];
  let cursor = 0;
  while (!delta.isZero() && n > 0) {
    const entry = ranked[cursor % n]!;
    outInts[entry.idx] = outInts[entry.idx]!.plus(step);
    delta = delta.minus(step);
    cursor += 1;
  }

  return outInts.map((u) => {
    const val = u.dividedBy(scale);
    return val.isZero() ? new Decimal(0) : val;
  });
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

/**
 * Reduces a numerator/denominator pair (integers or terminating decimals) into
 * coprime positive BigInt integers for exact rational unit conversions (I13).
 */
export function reduceUnitRatio(
  numerator: Decimal.Value | bigint,
  denominator: Decimal.Value | bigint,
): { numerator: bigint; denominator: bigint } {
  ensureMoneyDecimalConfig();
  const numStr =
    typeof numerator === "bigint"
      ? numerator.toString()
      : D(numerator).toString();
  const denStr =
    typeof denominator === "bigint"
      ? denominator.toString()
      : D(denominator).toString();
  const numDec = D(numStr);
  const denDec = D(denStr);
  if (numDec.lte(0) || denDec.lte(0)) {
    throw new Error(
      "Unit conversion ratio numerator and denominator must be > 0",
    );
  }
  const numFrac = numStr.includes(".")
    ? numStr.length - numStr.indexOf(".") - 1
    : 0;
  const denFrac = denStr.includes(".")
    ? denStr.length - denStr.indexOf(".") - 1
    : 0;
  const pow = Math.max(numFrac, denFrac);
  const scale = new Decimal(10).pow(pow);
  const nInt = BigInt(
    numDec.times(scale).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(),
  );
  const dInt = BigInt(
    denDec.times(scale).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(),
  );
  const g = gcdBigInt(nInt, dInt);
  return {
    numerator: nInt / g,
    denominator: dInt / g,
  };
}

/**
 * Exact unit conversion (I13 / D5):
 * Given `qty * (numerator / denominator)` computed at Decimal precision 40.
 * Never truncates an irrational fraction like 1/3 to 0.333333 before multiplying.
 */
export function convertUnitRatio(
  qty: Decimal.Value,
  numerator: Decimal.Value | bigint,
  denominator: Decimal.Value | bigint,
): {
  converted: Decimal;
  roundTrip: Decimal;
  exact: boolean;
  remainderFromInput: Decimal;
} {
  ensureMoneyDecimalConfig();
  const q = D(qty);
  const n =
    typeof numerator === "bigint" ? D(numerator.toString()) : D(numerator);
  const d =
    typeof denominator === "bigint"
      ? D(denominator.toString())
      : D(denominator);
  if (n.lte(0) || d.lte(0)) {
    throw new Error(
      "Unit conversion ratio numerator and denominator must be > 0",
    );
  }
  const snapNearExact = (val: Decimal): Decimal => {
    const rounded12 = val.toDecimalPlaces(12, Decimal.ROUND_HALF_UP);
    return val.minus(rounded12).abs().lte(new Decimal("1e-30"))
      ? rounded12.isZero()
        ? new Decimal(0)
        : rounded12
      : val;
  };
  const converted = snapNearExact(q.times(n).dividedBy(d));
  const roundTrip = snapNearExact(converted.times(d).dividedBy(n));
  const remainderFromInput = roundTrip.minus(q).abs();
  return {
    converted,
    roundTrip,
    exact: remainderFromInput.lte(new Decimal("1e-30")),
    remainderFromInput,
  };
}
