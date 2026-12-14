import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  DUPLICATE_POLICY_REGISTRY,
  evaluateDuplicateRows,
  extractSizeVariantTokens,
  normalizeCompactKey,
  normalizeDuplicateText,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  scoreNameSimilarity,
} from "../index";

describe("M1 Duplicate Guard — Pure Normalization & Similarity", () => {
  it("normalizes Latin, Devanagari digits, Hindi script, zero-width chars, &, and units", () => {
    expect(
      normalizeDuplicateText("Finolex & Sons\u200B  PVC   Pipe 25 mm"),
    ).toBe("finolex and sons pvc pipe 25mm");
    expect(normalizeDuplicateText("फिनोलेक्स  पाइप  २५  mm")).toBe(
      "फिनोलेक्स पाइप 25mm",
    );
    expect(normalizeMasterNameKey("Numbers")).toBe("numbers");
    expect(normalizeMasterNameKey("Pieces")).toBe("pieces");
    expect(normalizeDuplicateText("Widget 10 Pcs")).toBe("widget 10nos");
    expect(normalizeCompactKey("Steel Bar - 12 MM")).toBe("steelbar12mm");
    expect(normalizeIdentifierKey(" 27aabcu9603r1zm ")).toBe("27AABCU9603R1ZM");
  });

  it("extracts numeric/size variant tokens separately from base tokens", () => {
    const { numericTokens, baseTokens } = extractSizeVariantTokens([
      "finolex",
      "pvc",
      "pipe",
      "25mm",
    ]);
    expect(baseTokens).toEqual(["finolex", "pvc", "pipe"]);
    expect(numericTokens).toEqual(["25mm"]);
  });

  it("assigns size-variant items like PVC Pipe 20mm vs 25mm into lower variant_similar tier", () => {
    const sim = scoreNameSimilarity(
      "Finolex PVC Pipe 20mm",
      "Finolex PVC Pipe 25 mm",
    );
    expect(sim.isVariantOnly).toBe(true);
    expect(sim.score).toBeGreaterThanOrEqual(0.58);
    expect(sim.score).toBeLessThan(0.7);
    expect(sim.reasons[0]).toMatch(/differs only by size 20mm vs 25mm/i);

    const evaluated = evaluateDuplicateRows(
      "stock_item",
      { name: "Finolex PVC Pipe 20mm" },
      [
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Finolex PVC Pipe 25 mm",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: null,
          is_active: true,
        },
      ],
    );
    expect(evaluated.hard).toHaveLength(0);
    expect(evaluated.soft).toHaveLength(1);
    expect(evaluated.soft[0]!.tier).toBe("variant_similar");
  });

  it("treats party GSTIN and PAN as soft warnings for multi-branch parties", () => {
    const policy = DUPLICATE_POLICY_REGISTRY.party;
    expect(policy.hardKeys.some((k) => k.field === "gstin")).toBe(false);
    expect(policy.hardKeys.some((k) => k.field === "pan")).toBe(false);
    expect(policy.softKeys.some((k) => k.field === "gstin")).toBe(true);
    expect(policy.softKeys.some((k) => k.field === "pan")).toBe(true);

    const evaluated = evaluateDuplicateRows(
      "party",
      {
        name: "Reliance Retail Pune Branch",
        gstin: "27AABCR1234F1Z5",
        pan: "AABCR1234F",
      },
      [
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Reliance Retail Mumbai HQ",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: "27AABCR1234F1Z5",
          pan: "AABCR1234F",
          parent_id: null,
          is_active: true,
        },
      ],
    );
    expect(evaluated.hard).toHaveLength(0);
    expect(evaluated.soft).toHaveLength(1);
    expect(evaluated.soft[0]!.reasons[0]).toMatch(/multi-branch|GSTIN/i);
  });

  it("enforces sibling scoping for hierarchical stock_group names", () => {
    const evaluatedDifferentParent = evaluateDuplicateRows(
      "stock_group",
      { name: "Cables", parentId: "parent-b" },
      [
        {
          id: "33333333-3333-4333-8333-333333333333",
          name: "Cables",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: "parent-a",
          is_active: true,
        },
      ],
    );
    expect(evaluatedDifferentParent.hard).toHaveLength(0);

    const evaluatedSameParent = evaluateDuplicateRows(
      "stock_group",
      { name: "Cables", parentId: "parent-a" },
      [
        {
          id: "33333333-3333-4333-8333-333333333333",
          name: "cables",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: "parent-a",
          is_active: true,
        },
      ],
    );
    expect(evaluatedSameParent.hard).toHaveLength(1);
  });

  it("blocks corporate legal suffix variants on party names without false-blocking trade words", () => {
    const sameCorp = evaluateDuplicateRows(
      "party",
      { name: "apex logistics limited" },
      [
        {
          id: "44444444-4444-4444-8444-444444444444",
          name: "Apex Logistics Pvt. Ltd.",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: null,
          is_active: true,
        },
      ],
    );
    expect(sameCorp.hard).toHaveLength(1);

    const distinctTradeWords = evaluateDuplicateRows(
      "party",
      { name: "Sharma Enterprises" },
      [
        {
          id: "55555555-5555-4555-8555-555555555555",
          name: "Sharma Traders",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: null,
          is_active: true,
        },
        {
          id: "66666666-6666-4666-8666-666666666666",
          name: "Reliance Retail Mumbai HQ",
          sku: null,
          alias: null,
          barcode: null,
          symbol: null,
          code: null,
          gstin: null,
          pan: null,
          parent_id: null,
          is_active: true,
        },
      ],
    );
    expect(distinctTradeWords.hard).toHaveLength(0);
  });

  it("property: similarity score is always bounded [0, 1] and symmetric", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.string({ maxLength: 40 }),
        (a, b) => {
          const ab = scoreNameSimilarity(a, b);
          const ba = scoreNameSimilarity(b, a);
          expect(ab.score).toBeGreaterThanOrEqual(0);
          expect(ab.score).toBeLessThanOrEqual(1);
          expect(ab.score).toBeCloseTo(ba.score, 6);
          expect(ab.isVariantOnly).toBe(ba.isVariantOnly);
        },
      ),
      { numRuns: 200 },
    );
  });
});
