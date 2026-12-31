import { describe, expect, it } from "vitest";
import {
  D,
  allocateExactToTarget,
  convertUnitRatio,
  ensureMoneyDecimalConfig,
  formatMoney,
  largestRemainderAllocate,
  reduceUnitRatio,
} from "@coridawn/contracts/money";
import {
  FixturesBuilder,
  arbGstRatePct,
  arbPositiveMoney,
  arbPositiveQty,
  arbPositiveWeights,
  assertBooksBalanced,
  assertCpcEqualsGl,
  fc,
} from "../index";

const TEN_THOUSAND_RUNS = { numRuns: 10_000 } as const;

describe("Phase 1.1 — 10,000-run Property Tests (I1, I2, I6, I13)", () => {
  it("I1 & I2: 10,000 runs of voucher balance + largest-remainder GST bucket reconciliation", () => {
    ensureMoneyDecimalConfig();

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            qty: arbPositiveQty(10_000, 500_000),
            ratePaise: fc.integer({ min: 100, max: 500_000 }),
          }),
          { minLength: 1, maxLength: 7 },
        ),
        arbGstRatePct(),
        (rawLines, gstRatePct) => {
          const lineTaxables = rawLines.map((l) =>
            D(l.qty).times(D(l.ratePaise).div(100)),
          );
          const taxableSum = lineTaxables.reduce(
            (s, x) => s.plus(x.toDecimalPlaces(2, 4)),
            D(0),
          );
          const rate = D(gstRatePct).div(100);
          const targetBucketTax = taxableSum.times(rate).toDecimalPlaces(2, 4);

          // Allocate per-rate bucket tax across lines so sum(lineTax) == bucketTax
          const exactLineTaxes = lineTaxables.map((t) =>
            t.toDecimalPlaces(2, 4).times(rate),
          );
          const allocatedLineTaxes = allocateExactToTarget(
            exactLineTaxes,
            targetBucketTax,
            2,
          );
          const lineTaxSum = allocatedLineTaxes.reduce(
            (s, x) => s.plus(x),
            D(0),
          );
          expect(lineTaxSum.equals(targetBucketTax)).toBe(true);

          const bundle = new FixturesBuilder()
            .addBalancedSalesVoucher({
              taxableAmount: formatMoney(taxableSum),
              gstRatePct,
            })
            .build();
          assertBooksBalanced(bundle.vouchers);
        },
      ),
      TEN_THOUSAND_RUNS,
    );
  });

  it("I6: 10,000 runs of largestRemainderAllocate guarantee exact per-line CPC conservation", () => {
    ensureMoneyDecimalConfig();

    fc.assert(
      fc.property(
        arbPositiveMoney(100, 5_000_000),
        arbPositiveWeights(2, 7),
        (lineAmt, weights) => {
          const splits = largestRemainderAllocate(
            lineAmt,
            weights.map((w) => D(w)),
            2,
          );
          const allocations = splits.map((amt, idx) => ({
            voucherLineId: "line-1",
            costCentreId: `cc-${String(idx)}`,
            amount: formatMoney(amt),
          }));

          assertCpcEqualsGl({
            pnlLines: [{ lineId: "line-1", pnlAmount: lineAmt }],
            allocations,
          });
        },
      ),
      TEN_THOUSAND_RUNS,
    );
  });

  it("I13: 10,000 runs of exact integer rational unit conversions (A -> B -> A)", () => {
    ensureMoneyDecimalConfig();

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 500 }),
        fc.integer({ min: 1, max: 500 }),
        (baseQtyInt, rawNum, rawDen) => {
          const reduced = reduceUnitRatio(rawNum, rawDen);
          const conv = convertUnitRatio(
            baseQtyInt,
            reduced.numerator,
            reduced.denominator,
          );
          expect(conv.exact).toBe(true);
          expect(conv.roundTrip.equals(D(baseQtyInt))).toBe(true);
          const back = convertUnitRatio(
            conv.converted,
            reduced.denominator,
            reduced.numerator,
          );
          expect(back.converted.equals(D(baseQtyInt))).toBe(true);
        },
      ),
      TEN_THOUSAND_RUNS,
    );
  });
});
