import { describe, expect, it } from "vitest";
import { computeRoundOff } from "../hooks/useVoucherCalculations";
import { evaluateVoucherAnomalies } from "../lib/voucher-anomalies";

describe("computeRoundOff", () => {
  it("rounds 194.56 up to 195.00 with +0.44 round-off when autoRoundOff is enabled", () => {
    expect(computeRoundOff("194.56", true)).toEqual({
      roundOff: "0.44",
      grandTotal: "195.00",
    });
  });

  it("keeps 194.56 unchanged with 0.00 round-off when autoRoundOff is disabled", () => {
    expect(computeRoundOff("194.56", false)).toEqual({
      roundOff: "0.00",
      grandTotal: "194.56",
    });
  });

  it("rounds 194.20 down to 194.00 with -0.20 round-off when autoRoundOff is enabled", () => {
    expect(computeRoundOff("194.20", true)).toEqual({
      roundOff: "-0.20",
      grandTotal: "194.00",
    });
  });

  it("applies manual round-off adjustment when autoRoundOff is disabled", () => {
    expect(computeRoundOff("194.56", false, "0.44")).toEqual({
      roundOff: "0.44",
      grandTotal: "195.00",
    });
  });
});

describe("evaluateVoucherAnomalies", () => {
  const baseInput = {
    flowId: "sale",
    supplyCategory: "B2B",
    partyGstin: null,
    grandTotal: "195.00",
    hasUnverifiedRates: false,
    lines: [
      {
        description: "Aerated Cola Syrup 500ml",
        quantity: "1",
        rate: "152.00",
        discount: "0.00",
        hsnSac: "2202",
      },
    ],
  };

  it("does not emit anom-b2b-no-gstin when no party is selected", () => {
    const warnings = evaluateVoucherAnomalies({
      ...baseInput,
      partyId: null,
    });
    expect(warnings.some((w) => w.id === "anom-b2b-no-gstin")).toBe(false);

    const emptyPartyWarnings = evaluateVoucherAnomalies({
      ...baseInput,
      partyId: "   ",
    });
    expect(emptyPartyWarnings.some((w) => w.id === "anom-b2b-no-gstin")).toBe(
      false,
    );
  });

  it("emits anom-b2b-no-gstin when a party is selected without a GSTIN on a B2B supply", () => {
    const warnings = evaluateVoucherAnomalies({
      ...baseInput,
      partyId: "acc-1",
    });
    expect(warnings.some((w) => w.id === "anom-b2b-no-gstin")).toBe(true);
  });

  it("does not emit anom-b2b-no-gstin when selected party has a GSTIN", () => {
    const warnings = evaluateVoucherAnomalies({
      ...baseInput,
      partyId: "acc-1",
      partyGstin: "27SYNTH0000A1Z5",
    });
    expect(warnings.some((w) => w.id === "anom-b2b-no-gstin")).toBe(false);
  });
});
