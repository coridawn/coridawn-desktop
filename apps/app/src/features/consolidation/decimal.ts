import Decimal from "decimal.js";

/**
 * Coridawn Money Law: precision 40, ROUND_HALF_UP.
 */
export const ConsolDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type ConsolDecimalValue = InstanceType<typeof ConsolDecimal>;

export const ZERO = new ConsolDecimal(0);
export const HUNDRED = new ConsolDecimal(100);

export function toDecimal(
  value: string | ConsolDecimalValue | null | undefined,
): ConsolDecimalValue {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  if (value instanceof ConsolDecimal) {
    return value;
  }
  const cleaned = value.trim().replaceAll(",", "");
  if (!cleaned) {
    return ZERO;
  }
  return new ConsolDecimal(cleaned);
}

export function padDecimal(value: ConsolDecimalValue, dp: number): string {
  const rounded = value.toDecimalPlaces(dp, ConsolDecimal.ROUND_HALF_UP);
  const str = rounded.toString();
  if (str === "-0") {
    return dp === 0 ? "0" : `0.${"0".repeat(dp)}`;
  }
  if (dp === 0) {
    return str;
  }
  const [intPart, fracPart = ""] = str.split(".");
  return `${intPart}.${fracPart.padEnd(dp, "0")}`;
}

export function formatMoney(value: ConsolDecimalValue): string {
  return padDecimal(value, 2);
}
