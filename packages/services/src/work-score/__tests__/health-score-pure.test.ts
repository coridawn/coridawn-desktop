import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  HEALTH_SCORE_CONFIG_V1,
  HEALTH_SCORE_EXPLAINER,
  evaluateHealthScore,
  type HealthScoreCompanyInputs,
} from "../health-score";

function makeHealthyInputs(
  overrides: Partial<HealthScoreCompanyInputs> = {},
): HealthScoreCompanyInputs {
  return {
    snapshotIstDate: "2026-11-25",
    historyDays: 400,
    postedFinancialEventsCount: 120,
    isGstRegistered: true,
    collections: {
      creditInvoices90dCount: 18,
      endingCreditArDecimal: "100000.00",
      creditSales90dDecimal: "300000.00", // DSO = 30d
      weightedAvgCreditTermsDays: 30,
      overdueOver30dArDecimal: "0.00",
    },
    booksCleanliness: {
      bankRowsOlderThan3d90dTotal: 40,
      bankRowsOlderThan3d90dMatchedPosted: 40,
      postedVouchers90dCount: 60,
      agedDraftsOlderThan3d30dCount: 0,
      vouchersDraftAndPosted30dCount: 25,
      usesCpc: false,
      allocatableItems30dCount: 0,
      unallocatedItems30dCount: 0,
    },
    gstRecord: {
      isGstRegistered: true,
      unrecordedDuePeriodsCount: 0,
      recordedFilings: [
        {
          returnPeriod: "2026-08",
          returnType: "GSTR-3B",
          onTime: true,
          gstr2bCleanBeforeFiling: true,
          source: "self_recorded",
        },
        {
          returnPeriod: "2026-09",
          returnType: "GSTR-3B",
          onTime: true,
          gstr2bCleanBeforeFiling: true,
          source: "self_recorded",
        },
        {
          returnPeriod: "2026-10",
          returnType: "GSTR-3B",
          onTime: true,
          gstr2bCleanBeforeFiling: true,
          source: "gsp_verified",
        },
      ],
    },
    expenseDiscipline: {
      historyDays: 400,
      trailing30dExpenseDecimal: "60000.00",
      trailing30dRevenueDecimal: "100000.00",
      baselineSource: "same_month_last_year",
      baselineExpenseDecimal: "60000.00",
      baselineRevenueDecimal: "100000.00",
    },
    ...overrides,
  };
}

describe("4A Pure Business Health Score Engine (v1)", () => {
  it("computes perfect 1000 Excellent score & mandatory non-credit-score explainer for clean company", () => {
    const res = evaluateHealthScore(makeHealthyInputs(), {
      now: new Date("2026-11-25T10:00:00Z"),
    });
    expect(res.formulaVersion).toBe("v1");
    expect(res.score).toBe(1000);
    expect(res.band).toBe("excellent");
    expect(res.isBuildingHistory).toBe(false);
    expect(res.activeAreasCount).toBe(4);
    expect(res.applicableAreasCount).toBe(4);
    expect(res.explainer).toBe(HEALTH_SCORE_EXPLAINER);
    expect(res.opportunities).toEqual([]);
  });

  it("enforces Building history when < 30 days or < 3 posted financial events", () => {
    const shortDays = evaluateHealthScore(
      makeHealthyInputs({ historyDays: 29 }),
    );
    expect(shortDays.score).toBeNull();
    expect(shortDays.isBuildingHistory).toBe(true);
    expect(shortDays.band).toBe("building");

    const fewEvents = evaluateHealthScore(
      makeHealthyInputs({ postedFinancialEventsCount: 2 }),
    );
    expect(fewEvents.score).toBeNull();
    expect(fewEvents.isBuildingHistory).toBe(true);
    expect(fewEvents.band).toBe("building");
  });

  it("handles unregistered/composition weighting (36/36/28) and proportional re-weighting on building pillars", () => {
    const nonGst = evaluateHealthScore(
      makeHealthyInputs({
        isGstRegistered: false,
        gstRecord: {
          isGstRegistered: false,
          unrecordedDuePeriodsCount: 0,
          recordedFilings: [],
        },
      }),
    );
    expect(nonGst.applicableAreasCount).toBe(3);
    expect(nonGst.activeAreasCount).toBe(3);
    expect(nonGst.pillars.gst_record.status).toBe("not_applicable");
    expect(nonGst.weightsUsed.collections).toBe(36);
    expect(nonGst.weightsUsed.books_cleanliness).toBe(36);
    expect(nonGst.weightsUsed.expense_discipline).toBe(28);
    expect(nonGst.score).toBe(1000);

    // Building 2 of 4 areas -> re-weights remaining 2 proportionally to sum to 100
    const twoOfFour = evaluateHealthScore(
      makeHealthyInputs({
        collections: {
          creditInvoices90dCount: 2, // < 5 => building
          endingCreditArDecimal: "0.00",
          creditSales90dDecimal: "0.00",
          weightedAvgCreditTermsDays: null,
          overdueOver30dArDecimal: "0.00",
        },
        gstRecord: {
          isGstRegistered: true,
          unrecordedDuePeriodsCount: 4,
          recordedFilings: [], // < 3 => building
        },
      }),
    );
    expect(twoOfFour.activeAreasCount).toBe(2);
    expect(twoOfFour.applicableAreasCount).toBe(4);
    expect(
      twoOfFour.weightsUsed.books_cleanliness +
        twoOfFour.weightsUsed.expense_discipline,
    ).toBeCloseTo(100, 1);
    expect(twoOfFour.score).toBe(1000);
    expect(twoOfFour.pillars.gst_record.reasons).toContain(
      "record_filings_to_unlock",
    );
  });

  it("treats missing GST filings as unknown (never late), labels self_recorded, and unlocks above 3 filings", () => {
    const unknownPeriods = evaluateHealthScore(
      makeHealthyInputs({
        gstRecord: {
          isGstRegistered: true,
          unrecordedDuePeriodsCount: 9,
          recordedFilings: [
            {
              returnPeriod: "2026-08",
              returnType: "GSTR-3B",
              onTime: true,
              gstr2bCleanBeforeFiling: true,
              source: "self_recorded",
            },
            {
              returnPeriod: "2026-09",
              returnType: "GSTR-3B",
              onTime: true,
              gstr2bCleanBeforeFiling: true,
              source: "self_recorded",
            },
            {
              returnPeriod: "2026-10",
              returnType: "GSTR-3B",
              onTime: true,
              gstr2bCleanBeforeFiling: true,
              source: "self_recorded",
            },
          ],
        },
      }),
    );
    expect(unknownPeriods.pillars.gst_record.status).toBe("ok");
    expect(unknownPeriods.pillars.gst_record.score0to100).toBe(100);
    expect(unknownPeriods.pillars.gst_record.inputs.selfRecordedCount).toBe(3);

    // Late recorded filing drops timeliness to 40 and unclean 2B drops recon to 50
    const mixedGst = evaluateHealthScore(
      makeHealthyInputs({
        gstRecord: {
          isGstRegistered: true,
          unrecordedDuePeriodsCount: 0,
          recordedFilings: [
            {
              returnPeriod: "2026-08",
              returnType: "GSTR-3B",
              onTime: false,
              gstr2bCleanBeforeFiling: false,
              source: "self_recorded",
            },
            {
              returnPeriod: "2026-09",
              returnType: "GSTR-3B",
              onTime: false,
              gstr2bCleanBeforeFiling: false,
              source: "self_recorded",
            },
            {
              returnPeriod: "2026-10",
              returnType: "GSTR-3B",
              onTime: false,
              gstr2bCleanBeforeFiling: false,
              source: "self_recorded",
            },
          ],
        },
      }),
    );
    // 0.7 * 40 + 0.3 * 50 = 28 + 15 = 43
    expect(mixedGst.pillars.gst_record.score0to100).toBe(43);
  });

  it("keeps expense discipline growth-neutral and gives wider tolerance when seasonality is unknown", () => {
    // Growth-neutral: both revenue & spend double -> ratio identical -> 100
    const growth = evaluateHealthScore(
      makeHealthyInputs({
        expenseDiscipline: {
          historyDays: 400,
          trailing30dExpenseDecimal: "120000.00",
          trailing30dRevenueDecimal: "200000.00",
          baselineSource: "same_month_last_year",
          baselineExpenseDecimal: "60000.00",
          baselineRevenueDecimal: "100000.00",
        },
      }),
    );
    expect(growth.pillars.expense_discipline.score0to100).toBe(100);

    // Unknown seasonality (trailing 3m): 20% ratio jump tolerated cleanly (tolerance 1.25)
    const seasonalFallback = evaluateHealthScore(
      makeHealthyInputs({
        expenseDiscipline: {
          historyDays: 120,
          trailing30dExpenseDecimal: "72000.00", // 72% vs 60% baseline => ratio 1.20x
          trailing30dRevenueDecimal: "100000.00",
          baselineSource: "trailing_3_months",
          baselineExpenseDecimal: "180000.00",
          baselineRevenueDecimal: "300000.00",
        },
      }),
    );
    expect(seasonalFallback.pillars.expense_discipline.score0to100).toBe(100);

    // Known seasonality (1.15 threshold) with material excess (> Rs 10,000): 90% vs 60% = 1.50x
    // Penalty: (1.50 - 1.15) * 200 = 70 => score = 30
    const overshoot = evaluateHealthScore(
      makeHealthyInputs({
        expenseDiscipline: {
          historyDays: 400,
          trailing30dExpenseDecimal: "90000.00",
          trailing30dRevenueDecimal: "100000.00",
          baselineSource: "same_month_last_year",
          baselineExpenseDecimal: "60000.00",
          baselineRevenueDecimal: "100000.00",
        },
      }),
    );
    expect(overshoot.pillars.expense_discipline.score0to100).toBe(30);
  });

  it("handles zero credit sales without NaN, drops CPC when unused, and ranks deterministic what-if actions", () => {
    const zeroSalesZeroAr = evaluateHealthScore(
      makeHealthyInputs({
        collections: {
          creditInvoices90dCount: 6,
          endingCreditArDecimal: "0.00",
          creditSales90dDecimal: "0.00",
          weightedAvgCreditTermsDays: null,
          overdueOver30dArDecimal: "0.00",
        },
      }),
    );
    expect(zeroSalesZeroAr.pillars.collections.score0to100).toBe(100);

    const zeroSalesWithAr = evaluateHealthScore(
      makeHealthyInputs({
        collections: {
          creditInvoices90dCount: 6,
          endingCreditArDecimal: "25000.00",
          creditSales90dDecimal: "0.00",
          weightedAvgCreditTermsDays: 30,
          overdueOver30dArDecimal: "10000.00",
        },
      }),
    );
    expect(zeroSalesWithAr.pillars.collections.status).toBe("building");

    const degraded = evaluateHealthScore(
      makeHealthyInputs({
        booksCleanliness: {
          bankRowsOlderThan3d90dTotal: 40,
          bankRowsOlderThan3d90dMatchedPosted: 26, // 14 unmatched bank rows
          postedVouchers90dCount: 40,
          agedDraftsOlderThan3d30dCount: 4,
          vouchersDraftAndPosted30dCount: 20,
          usesCpc: true,
          allocatableItems30dCount: 20,
          unallocatedItems30dCount: 5,
        },
      }),
    );
    expect(degraded.score!).toBeLessThan(1000);
    expect(degraded.opportunities.length).toBe(3);
    expect(
      degraded.opportunities.every((o) => o.estimatedDeltaPoints > 0),
    ).toBe(true);
  });

  it("property-test: score is deterministic, bounded 0..1000 int, weights sum to ~100, and unmatched rows / aged drafts are monotone non-increasing", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 100 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 50_000, max: 900_000 }),
        fc.boolean(),
        (bankTotal, rawUnmatched, agedDrafts, arVal, isGst) => {
          const matched = Math.max(0, bankTotal - rawUnmatched);
          const base = makeHealthyInputs({
            isGstRegistered: isGst,
            gstRecord: {
              isGstRegistered: isGst,
              unrecordedDuePeriodsCount: 0,
              recordedFilings: isGst
                ? makeHealthyInputs().gstRecord.recordedFilings
                : [],
            },
            collections: {
              creditInvoices90dCount: 12,
              endingCreditArDecimal: `${arVal}.00`,
              creditSales90dDecimal: "300000.00",
              weightedAvgCreditTermsDays: 30,
              overdueOver30dArDecimal: "0.00",
            },
            booksCleanliness: {
              bankRowsOlderThan3d90dTotal: bankTotal,
              bankRowsOlderThan3d90dMatchedPosted: matched,
              postedVouchers90dCount: 40,
              agedDraftsOlderThan3d30dCount: agedDrafts,
              vouchersDraftAndPosted30dCount: 30,
              usesCpc: false,
              allocatableItems30dCount: 0,
              unallocatedItems30dCount: 0,
            },
          });

          const r1 = evaluateHealthScore(base);
          const r2 = evaluateHealthScore(base);
          expect(r1.score).toBe(r2.score);
          expect(r1.inputsHash).toBe(r2.inputsHash);
          expect(Number.isInteger(r1.score)).toBe(true);
          expect(r1.score!).toBeGreaterThanOrEqual(
            HEALTH_SCORE_CONFIG_V1.minScore,
          );
          expect(r1.score!).toBeLessThanOrEqual(
            HEALTH_SCORE_CONFIG_V1.maxScore,
          );

          const totalWeight = Object.values(r1.weightsUsed).reduce(
            (a, b) => a + b,
            0,
          );
          expect(totalWeight).toBeCloseTo(100, 1);

          // Adding aged drafts never raises score
          const worseDrafts = evaluateHealthScore({
            ...base,
            booksCleanliness: {
              ...base.booksCleanliness,
              agedDraftsOlderThan3d30dCount: agedDrafts + 3,
            },
          });
          expect(worseDrafts.score!).toBeLessThanOrEqual(r1.score!);

          // Adding unmatched bank rows never raises score
          const worseBank = evaluateHealthScore({
            ...base,
            booksCleanliness: {
              ...base.booksCleanliness,
              bankRowsOlderThan3d90dTotal: bankTotal + 5,
            },
          });
          expect(worseBank.score!).toBeLessThanOrEqual(r1.score!);
        },
      ),
      { numRuns: 75 },
    );
  });
});
