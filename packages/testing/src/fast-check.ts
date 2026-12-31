import fc from "fast-check";
import { D, formatFixed, formatMoney, formatQty } from "./decimal-config";

export { fc };

export const FC_DEFAULT_PARAMS = {
  numRuns: 100,
} as const;

export const GST_STANDARD_RATES = [
  "0.00",
  "5.00",
  "12.00",
  "18.00",
  "28.00",
] as const;

export const VALID_GST_STATE_CODES = [
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "19",
  "24",
  "27",
  "29",
  "32",
  "33",
  "36",
] as const;

/** Positive amount in integer paise up to Rs 10,00,000.00 represented cleanly as Decimal string. */
export const arbPositiveMoney = (
  minPaise = 100,
  maxPaise = 100_000_000,
): fc.Arbitrary<string> =>
  fc
    .integer({ min: minPaise, max: maxPaise })
    .map((paise) => formatMoney(D(paise).div(100)));

/** Non-negative amount including "0.00". */
export const arbNonNegativeMoney = (
  maxPaise = 100_000_000,
): fc.Arbitrary<string> =>
  fc
    .integer({ min: 0, max: maxPaise })
    .map((paise) => formatMoney(D(paise).div(100)));

/** 4-decimal quantity string between 0.0001 and 10,000.0000. */
export const arbPositiveQty = (
  minScaled = 1,
  maxScaled = 100_000_000,
): fc.Arbitrary<string> =>
  fc
    .integer({ min: minScaled, max: maxScaled })
    .map((scaled) => formatQty(D(scaled).div(10000)));

export const arbGstRatePct = (): fc.Arbitrary<string> =>
  fc.constantFrom(...GST_STANDARD_RATES);

export const arbGstStateCode = (): fc.Arbitrary<string> =>
  fc.constantFrom(...VALID_GST_STATE_CODES);

export const arbIsoDateInFy2627 = (): fc.Arbitrary<string> =>
  fc.integer({ min: 0, max: 364 }).map((offsetDays) => {
    const base = new Date(Date.UTC(2026, 3, 1 + offsetDays));
    return base.toISOString().slice(0, 10);
  });

/** Generates positive CPC / ratio weights guaranteed to have sum > 0. */
export const arbPositiveWeights = (
  minLen = 2,
  maxLen = 6,
): fc.Arbitrary<readonly string[]> =>
  fc.array(
    fc.integer({ min: 1, max: 10_000 }).map((w) => formatFixed(D(w), 2)),
    { minLength: minLen, maxLength: maxLen },
  );
