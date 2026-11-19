import Decimal from "decimal.js";
import type { Fact } from "./types";

export interface GroundingVerificationResult {
  isGrounded: boolean;
  unverifiedNumbers: string[];
  safeText: string;
}

/**
 * Extracts numeric literals from text, ignoring dates, markdown list ordinals,
 * percentages standard to GST, and common small counts.
 */
export function extractSignificantNumbers(text: string): string[] {
  // Matches:
  // - Currency prefixed: ₹\s*[\d,]+(?:\.\d+)?
  // - Standalone numbers with commas or decimals: \b\d{1,3}(?:,\d{2,3})*(?:\.\d+)?\b
  const regex = /(?:₹\s*)?(\b\d{1,3}(?:,\d{2,3})*(?:\.\d+)?\b)/g;
  const numbers: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[1];
    if (!raw) continue;
    const clean = raw.replace(/,/g, "");

    // Ignore single digits (e.g., list numbers 1., 2., 3.)
    if (/^[0-9]$/.test(clean)) continue;

    // Ignore common calendar years (2020 - 2035)
    const num = Number(clean);
    if (num >= 2020 && num <= 2035 && !raw.includes(".")) continue;

    // Ignore fiscal year 2-digit notation (e.g. 2026-27)
    if (
      num >= 20 &&
      num <= 40 &&
      /(?:20\d\d-\d{2}|FY\s*\d{4}-\d{2})/i.test(text)
    )
      continue;

    // Ignore standard ageing bucket days (30, 60, 90, 180, 365)
    if (
      [30, 60, 90, 180, 365].includes(num) &&
      /days?|buckets?|overdue/i.test(text)
    )
      continue;

    // Ignore statutory standard GST rates: 5, 12, 18, 28
    if ([5, 12, 18, 28].includes(num) && text.includes(`${raw}%`)) continue;

    numbers.push(clean);
  }

  return numbers;
}

/**
 * Normalizes a number string to decimal representation with 2 decimal places if applicable
 */
function normalizeNumeric(val: string): string {
  try {
    const d = new Decimal(val.replace(/[^0-9.-]/g, ""));
    return d.toFixed(2);
  } catch {
    return val.replace(/[^0-9]/g, "");
  }
}

/**
 * Verifies that all significant numbers in `text` are grounded in `facts` or tool outputs.
 */
export function verifyGrounding(
  text: string,
  facts: Fact[],
  additionalAllowed: string[] = [],
): GroundingVerificationResult {
  const extracted = extractSignificantNumbers(text);
  if (extracted.length === 0) {
    return { isGrounded: true, unverifiedNumbers: [], safeText: text };
  }

  const factNumbers = new Set<string>();
  for (const f of facts) {
    factNumbers.add(normalizeNumeric(f.value));
    factNumbers.add(f.value.replace(/,/g, ""));
    // Add raw digits
    factNumbers.add(f.value.replace(/[^0-9]/g, ""));
  }

  for (const extra of additionalAllowed) {
    factNumbers.add(normalizeNumeric(extra));
    factNumbers.add(extra.replace(/,/g, ""));
    factNumbers.add(extra.replace(/[^0-9]/g, ""));
  }

  const unverified: string[] = [];
  for (const n of extracted) {
    const norm = normalizeNumeric(n);
    const raw = n.replace(/[^0-9]/g, "");

    const found =
      factNumbers.has(norm) || factNumbers.has(n) || factNumbers.has(raw);
    if (!found) {
      unverified.push(n);
    }
  }

  return {
    isGrounded: unverified.length === 0,
    unverifiedNumbers: unverified,
    safeText: text,
  };
}
