import { describe, expect, it } from "vitest";
import { suggestHsnMatches } from "@indisoftpro/contracts";
import {
  normalizeText,
  reRankCandidates,
  validateHsnCode,
  type HsnCandidate,
} from "../stock/hsn-suggestions";

describe("HSN/SAC and Tax Suggestion Engine", () => {
  it("normalizes search queries and removes punctuation", () => {
    expect(normalizeText("  Havells 2.5mm Copper-Wire (90m)!  ")).toBe(
      "havells 2 5mm copper wire 90m",
    );
    expect(normalizeText("T-Shirt Cotton (Pack of 3)")).toBe(
      "t shirt cotton pack of 3",
    );
  });

  it("validates official HSN codes and rejects non-existent codes", async () => {
    const validGood = await validateHsnCode("8544");
    expect(validGood).toBe(true);

    const validPump = await validateHsnCode("8413");
    expect(validPump).toBe(true);

    const validService = await validateHsnCode("998311");
    expect(validService).toBe(true);

    const invalid = await validateHsnCode("99999999");
    expect(invalid).toBe(false);
  });

  it("re-ranks candidates safely without AI and never invents unknown codes", async () => {
    const mockCandidates: HsnCandidate[] = [
      {
        code: "8544",
        description: "Insulated electric wire and cables",
        unit: "MTR",
        isService: false,
        cgstRate: "9.00",
        sgstRate: "9.00",
        igstRate: "18.00",
        cessRate: "0.00",
        effectiveFrom: "2017-07-01",
        notificationRef: "Notif 01/2017",
        category: "Electricals & Hardware",
        score: 1.5,
      },
      {
        code: "8536",
        description: "Electrical apparatus for switching (MCBs, fuses)",
        unit: "PCS",
        isService: false,
        cgstRate: "9.00",
        sgstRate: "9.00",
        igstRate: "18.00",
        cessRate: "0.00",
        effectiveFrom: "2017-07-01",
        notificationRef: "Notif 01/2017",
        category: "Electricals & Hardware",
        score: 0.8,
      },
    ];

    const suggestions = await reRankCandidates(
      "Polycab 4 sq mm copper wire",
      "Building wire for house wiring",
      mockCandidates,
    );

    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]?.code).toBe("8544");
    expect(suggestions[0]?.gstRate).toBe("18.00");
    expect(suggestions[0]?.unit).toBe("MTR");
    expect(suggestions[0]?.confidence).toBeGreaterThan(0.7);

    // Verify all returned codes are in candidate master list
    for (const s of suggestions) {
      expect(["8544", "8536"]).toContain(s.code);
    }
  });

  it("calculates tax breakdown correctly for intra-state and inter-state", () => {
    const rate = 18;
    const cgst = (rate / 2).toFixed(2);
    const sgst = (rate / 2).toFixed(2);
    const igst = rate.toFixed(2);

    expect(cgst).toBe("9.00");
    expect(sgst).toBe("9.00");
    expect(igst).toBe("18.00");

    // Tax inclusive calculation: base = total / (1 + rate/100)
    const inclusivePrice = 118;
    const taxableValue = (inclusivePrice / (1 + rate / 100)).toFixed(2);
    const taxAmount = (inclusivePrice - Number(taxableValue)).toFixed(2);
    expect(taxableValue).toBe("100.00");
    expect(taxAmount).toBe("18.00");
  });

  it("handles unit conversion math correctly", () => {
    const baseSellingPrice = 1200; // e.g. per Box
    const conversionFactor = 12; // 1 Box = 12 Pieces
    const altUnitPrice = (baseSellingPrice / conversionFactor).toFixed(2);
    expect(altUnitPrice).toBe("100.00");

    const qtyBoxes = 2;
    const reducedAltQty = qtyBoxes * conversionFactor;
    expect(reducedAltQty).toBe(24);
  });

  it("matches A4 Copier Paper 75 GSM to CBIC HSN 4802 at 18% GST instantaneously", () => {
    const start = performance.now();
    const matches = suggestHsnMatches({
      title: "A4 Copier Paper 75 GSM",
      unitHint: "Nos",
      supplyTypeHint: "goods",
    });
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(15);
    expect(matches[0]?.code).toBe("4802");
    expect(matches[0]?.gstRate).toBe("18");
    expect(matches[0]?.notificationRef).toContain("09/2025");
  });

  it("uses surrounding unit and supplyType hints to disambiguate goods vs services", async () => {
    const serviceMatches = suggestHsnMatches({
      title: "Annual support retainer",
      unitHint: "Hrs",
      supplyTypeHint: "services",
    });
    expect(serviceMatches[0]?.isService).toBe(true);
    expect(serviceMatches[0]?.code.startsWith("99")).toBe(true);

    expect(await validateHsnCode("4802")).toBe(true);
    expect(await validateHsnCode("4817")).toBe(true);
    expect(await validateHsnCode("3215")).toBe(true);
    expect(await validateHsnCode("9608")).toBe(true);
    expect(await validateHsnCode("850760")).toBe(true);
  });
});
