import Decimal from "decimal.js";

/** Money enters as a decimal string or Decimal — never a JS number (no floats). */
export type MoneyInput = string | Decimal;

const LAKH = new Decimal(100_000);
const CRORE = new Decimal(10_000_000);

function toDecimal(value: MoneyInput): Decimal {
  if (Decimal.isDecimal(value)) return value;
  if (
    typeof value !== "string" ||
    !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())
  ) {
    throw new TypeError(`Invalid money value: ${String(value)}`);
  }
  return new Decimal(value.trim());
}

/** Indian digit grouping: 1234567 -> "12,34,567". Input is a string of digits. */
export function groupIndian(digits: string): string {
  if (!/^\d+$/.test(digits))
    throw new TypeError(`Expected digits, got: ${digits}`);
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

export interface FormatINROptions {
  /** Prefix with the rupee sign. Default true. */
  symbol?: boolean;
  /** Decimal places (0–2). Default 2. */
  decimals?: 0 | 1 | 2;
}

/** Formats a money value with lakh/crore grouping: "-₹12,34,567.50". */
export function formatINR(
  value: MoneyInput,
  options: FormatINROptions = {},
): string {
  const { symbol = true, decimals = 2 } = options;
  const d = toDecimal(value).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const negative = d.isNegative() && !d.isZero();
  const [intPart, fracPart] = d.abs().toFixed(decimals).split(".");
  const body = groupIndian(intPart ?? "0") + (fracPart ? `.${fracPart}` : "");
  return `${negative ? "-" : ""}${symbol ? "₹" : ""}${body}`;
}

export interface CompactLabels {
  lakh: string;
  crore: string;
}

/** Grouped number with no currency symbol: "-12,34,567.50". */
export function formatNumber(value: MoneyInput, decimals?: number): string {
  const d = toDecimal(value);
  const places = decimals ?? Math.max(0, d.dp() ?? 0);
  if (!Number.isInteger(places) || places < 0) {
    throw new RangeError(`Invalid decimal places: ${places}`);
  }
  const rounded = d.toDecimalPlaces(places, Decimal.ROUND_HALF_UP);
  const negative = rounded.isNegative() && !rounded.isZero();
  const [intPart, fracPart] = rounded.abs().toFixed(places).split(".");
  const body = groupIndian(intPart ?? "0") + (fracPart ? `.${fracPart}` : "");
  return `${negative ? "-" : ""}${body}`;
}

/**
 * Validates a plain or grouped number and removes valid Indian/Western grouping.
 * Returns null for incomplete or malformed input; it never converts through a JS number.
 */
export function normalizeNumberInput(value: string): string | null {
  const input = value.trim();
  if (!input) return null;

  const integer = String.raw`(?:\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)`;
  const pattern = new RegExp(
    `^[+-]?(?:${integer}(?:\\.\\d*)?|\\.\\d+)$`,
  );
  if (!pattern.test(input)) return null;

  const normalized = input.replace(/,/g, "");
  return normalized.replace(/^([+-]?)\./, (_match, sign: string) => {
    return `${sign}0.`;
  });
}

/** Compact lakh/crore notation: "₹1.25 L", "₹3.40 Cr". Below one lakh, uses formatINR. */
export function formatINRCompact(
  value: MoneyInput,
  labels: CompactLabels = { lakh: "L", crore: "Cr" },
  options: { symbol?: boolean; decimals?: 0 | 1 | 2 } = {},
): string {
  const { symbol = true, decimals = 2 } = options;
  const d = toDecimal(value);
  const abs = d.abs();
  const sign = d.isNegative() && !d.isZero() ? "-" : "";
  const prefix = `${sign}${symbol ? "₹" : ""}`;
  if (abs.gte(CRORE)) {
    const n = abs.div(CRORE).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
    return `${prefix}${groupIndian(n.trunc().toFixed(0))}${decimals ? n.toFixed(decimals).slice(n.trunc().toFixed(0).length) : ""} ${labels.crore}`;
  }
  if (abs.gte(LAKH)) {
    const n = abs.div(LAKH).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
    if (n.gte(100))
      return formatINRCompact(
        d.isNegative() ? CRORE.neg() : CRORE,
        labels,
        options,
      );
    return `${prefix}${n.toFixed(decimals)} ${labels.lakh}`;
  }
  return formatINR(d, { symbol, decimals });
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n] ?? "";
  const unit = n % 10;
  return `${TENS[Math.floor(n / 10)]}${unit ? ` ${ONES[unit]}` : ""}`;
}

function threeDigitsToWords(n: number): string {
  if (n === 0) return "";
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (hundred > 0 && rest > 0)
    return `${ONES[hundred]} Hundred ${twoDigitsToWords(rest)}`;
  if (hundred > 0) return `${ONES[hundred]} Hundred`;
  return twoDigitsToWords(rest);
}

/** Converts an amount to Indian currency words, e.g. "Rupees Fifteen Thousand Only". */
export function amountToWordsINR(value: MoneyInput): string {
  const d = toDecimal(value).abs();
  const intPart = d.trunc().toNumber();
  const fracPart = d.minus(d.trunc()).mul(100).round().toNumber();

  if (d.isZero()) return "Rupees Zero Only";

  let num = intPart;
  const parts: string[] = [];

  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  if (crore > 0) parts.push(`${twoDigitsToWords(crore)} Crore`);

  const lakh = Math.floor(num / 100000);
  num %= 100000;
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);

  const thousand = Math.floor(num / 1000);
  num %= 1000;
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);

  if (num > 0) parts.push(threeDigitsToWords(num));

  const rupeesStr = parts.filter(Boolean).join(" ");
  const paiseStr = fracPart > 0 ? `${twoDigitsToWords(fracPart)} Paise` : "";

  if (rupeesStr && paiseStr) return `Rupees ${rupeesStr} and ${paiseStr} Only`;
  if (rupeesStr) return `Rupees ${rupeesStr} Only`;
  if (paiseStr) return `${paiseStr} Only`;
  return "Rupees Zero Only";
}
