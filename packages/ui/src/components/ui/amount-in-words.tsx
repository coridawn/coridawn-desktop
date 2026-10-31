"use client";

import { cn } from "@indisoftpro/ui/lib/utils";
import { Decimal } from "decimal.js";

/**
 * Convert a number to Indian words (Rupees and Paise)
 * Handles lakhs and crores properly
 */
export function amountToWordsINR(amount: string, showCurrency = true): string {
  const num = new Decimal(amount);

  if (num.isZero()) return showCurrency ? "Zero Rupees Only" : "Zero Only";

  const isNegative = num.isNegative();
  const absNum = num.abs();

  // Split into rupees and paise
  const [rupeesStr, paiseStr = "00"] = absNum.toFixed(2).split(".");
  const rupees = parseInt(rupeesStr ?? "0", 10);
  const paise = parseInt(paiseStr.padEnd(2, "0").slice(0, 2), 10);

  const rupeesWords = numberToIndianWords(rupees);
  const paiseWords = paise > 0 ? numberToWords(paise) : "";

  let result = "";
  if (isNegative) result += "Minus ";
  result += rupeesWords;
  if (showCurrency) result += " Rupees";

  if (paise > 0) {
    result += ` and ${paiseWords}${showCurrency ? " Paise" : ""}`;
  }

  result += " Only";
  return result;
}

/**
 * Convert number to words (1-999999999) using Indian numbering system
 */
function numberToIndianWords(num: number): string {
  if (num === 0) return "Zero";

  const ones = [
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

  const tens = [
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

  function convertHundreds(n: number): string {
    if (n === 0) return "";
    if (n < 20) return ones[n] ?? "";
    if (n < 100) {
      const ten = Math.floor(n / 10);
      const one = n % 10;
      return (tens[ten] ?? "") + (one > 0 ? " " + (ones[one] ?? "") : "");
    }
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    return (
      ones[hundred] + " Hundred" + (rest > 0 ? " " + convertHundreds(rest) : "")
    );
  }

  let result = "";

  // Crores (10^7)
  const crores = Math.floor(num / 10000000);
  if (crores > 0) {
    result += convertHundreds(crores) + " Crore";
    num %= 10000000;
    if (num > 0) result += " ";
  }

  // Lakhs (10^5)
  const lakhs = Math.floor(num / 100000);
  if (lakhs > 0) {
    result += convertHundreds(lakhs) + " Lakh";
    num %= 100000;
    if (num > 0) result += " ";
  }

  // Thousands
  const thousands = Math.floor(num / 1000);
  if (thousands > 0) {
    result += convertHundreds(thousands) + " Thousand";
    num %= 1000;
    if (num > 0) result += " ";
  }

  // Hundreds and below
  if (num > 0) {
    result += convertHundreds(num);
  }

  return result.trim();
}

/**
 * Convert number to words (1-99) - for paise
 */
function numberToWords(num: number): string {
  const ones = [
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

  const tens = [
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

  if (num < 20) return ones[num] ?? "";
  const ten = Math.floor(num / 10);
  const one = num % 10;
  return (tens[ten] ?? "") + (one > 0 ? " " + (ones[one] ?? "") : "");
}

export interface AmountInWordsProps {
  /** Amount as decimal string */
  value: string;
  /** Currency (default: INR) */
  currency?: "INR";
  /** Show currency name */
  showCurrency?: boolean;
  /** Custom className */
  className?: string;
  /** Max width for truncation */
  maxWidth?: string;
  /** Show amount in figures alongside */
  showFigures?: boolean;
}

/**
 * AmountInWords — displays amount in Indian words (Rupees/Paise)
 * Used in invoices, vouchers, and cheque printing.
 */
export function AmountInWords({
  value,
  currency = "INR",
  showCurrency = true,
  className,
  maxWidth,
  showFigures = false,
}: AmountInWordsProps) {
  const num = new Decimal(value);
  const isNegative = num.isNegative();

  const words =
    currency === "INR"
      ? amountToWordsINR(value, showCurrency)
      : `${numberToIndianWords(Math.abs(num.toNumber()))} ${currency}`;

  return (
    <div className={cn("font-medium", className)} style={{ maxWidth }}>
      {showFigures && (
        <div className="text-sm text-muted-foreground mb-1 font-mono tabular-nums">
          ₹ {new Decimal(value).abs().toFixed(2)}
        </div>
      )}
      <p
        className={cn(
          "text-sm leading-relaxed",
          "break-words",
          isNegative && "text-destructive",
        )}
      >
        {words}
      </p>
    </div>
  );
}

/**
 * AmountInWordsCompact — single line version for tables
 */
export function AmountInWordsCompact({
  value,
  currency = "INR",
  className,
  maxWidth = "300px",
}: {
  value: string;
  currency?: "INR";
  className?: string;
  maxWidth?: string;
}) {
  const words =
    currency === "INR"
      ? amountToWordsINR(value)
      : numberToIndianWords(Math.abs(new Decimal(value).toNumber()));

  return (
    <span
      className={cn("text-sm font-medium truncate block", className)}
      style={{ maxWidth }}
      title={words}
    >
      {words}
    </span>
  );
}
