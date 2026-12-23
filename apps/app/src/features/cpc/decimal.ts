import Decimal from "decimal.js";

/**
 * Coridawn Money Law: precision 40, ROUND_HALF_UP.
 */
export const CpcDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type CpcDecimalValue = InstanceType<typeof CpcDecimal>;

export const ZERO = new CpcDecimal(0);
export const ONE = new CpcDecimal(1);
export const HUNDRED = new CpcDecimal(100);

export function toDecimal(value: string | CpcDecimalValue | null | undefined): CpcDecimalValue {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  if (value instanceof CpcDecimal) {
    return value;
  }
  const cleaned = value.trim().replaceAll(",", "");
  if (!cleaned) {
    return ZERO;
  }
  return new CpcDecimal(cleaned);
}

export function padDecimal(value: CpcDecimalValue, dp: number): string {
  const rounded = value.toDecimalPlaces(dp, CpcDecimal.ROUND_HALF_UP);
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

export function formatMoney(value: CpcDecimalValue): string {
  return padDecimal(value, 2);
}

export function formatPct(value: CpcDecimalValue): string {
  return padDecimal(value, 4);
}
