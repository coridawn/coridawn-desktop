import Decimal from "decimal.js";

/**
 * Isolated Decimal.js constructor for Lane B AI/Capture/Playbook math.
 * Money Law: precision 40, ROUND_HALF_UP, zero JS float arithmetic.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value: string | number | Decimal): Decimal {
  if (value instanceof Decimal) {
    return new MoneyDecimal(value.toString());
  }
  const raw =
    typeof value === "string" ? value.trim().replaceAll(",", "") : value;
  if (raw === "") {
    return new MoneyDecimal("0");
  }
  return new MoneyDecimal(raw);
}

/**
 * Safely parses a decimal string without ever using `parseFloat` or `Number()`.
 * Returns null for invalid / non-numeric / non-finite input.
 */
export function tryParseDecimal(
  value: string | null | undefined,
): Decimal | null {
  if (value == null) return null;
  const trimmed = value.trim().replaceAll(",", "");
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  try {
    const dec = new MoneyDecimal(trimmed);
    return dec.isFinite() ? dec : null;
  } catch {
    return null;
  }
}

/**
 * Formats a Decimal to a fixed number of decimal places using ROUND_HALF_UP
 * (explicitly avoids `.toFixed()`).
 */
export function formatMoney(
  value: Decimal | string,
  decimalPlaces = 2,
): string {
  const dec =
    value instanceof Decimal
      ? new MoneyDecimal(value.toString())
      : toDecimal(value);
  const rounded = dec.toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP);
  const [intPartRaw, fracPartRaw = ""] = rounded.toString().split(".");
  const isNeg = intPartRaw?.startsWith("-") ?? false;
  const intDigits = isNeg ? (intPartRaw?.slice(1) ?? "0") : (intPartRaw ?? "0");
  if (decimalPlaces <= 0) {
    return isNeg && intDigits !== "0" ? `-${intDigits}` : intDigits;
  }
  const paddedFrac = fracPartRaw
    .padEnd(decimalPlaces, "0")
    .slice(0, decimalPlaces);
  const normalizedZero = intDigits === "0" && /^0+$/.test(paddedFrac);
  if (normalizedZero) {
    return `0.${"0".repeat(decimalPlaces)}`;
  }
  return `${isNeg ? "-" : ""}${intDigits}.${paddedFrac}`;
}

export function roundMoney(
  value: Decimal | string,
  decimalPlaces = 2,
): Decimal {
  const dec =
    value instanceof Decimal
      ? new MoneyDecimal(value.toString())
      : toDecimal(value);
  return dec.toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP);
}
