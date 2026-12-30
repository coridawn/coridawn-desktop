import { describe, expect, it } from "vitest";
import {
  buildBalancedDraftFromVoucherPrompt,
  buildPaperToBooksDraft,
} from "../capture/paper-to-books";

describe("P7-02 Paper-to-Books Pipeline", () => {
  it("computes balanced intra-state CGST/SGST voucher draft and detects missing masters", () => {
    const draft = buildPaperToBooksDraft(
      {
        sourceType: "handwritten_slip",
        flowId: "purchase",
        documentNumber: "SLIP-101",
        documentDate: "2026-12-20",
        partyName: "Bharat Steel Traders",
        companyStateCode: "27",
        placeOfSupplyStateCode: "27",
        lines: [
          {
            description: "MS Angle 50x50",
            quantity: "10",
            unit: "KG",
            unitPrice: "100.00",
            discountAmount: "50.00",
            hsnSac: "7216",
            gstRatePercent: "18",
            itcCategoryHint: "eligible",
          },
        ],
      },
      {
        knownParties: [],
        knownItems: [],
        knownUnits: [{ code: "NOS", name: "Numbers" }],
      },
    );

    expect(draft.status).toBe("draft");
    expect(draft.requiresApproval).toBe(true);
    expect(draft.autoPostAllowed).toBe(false);

    // 10 * 100 = 1000 - 50 = 950 taxable, 18% GST = 171 -> 85.50 CGST + 85.50 SGST
    expect(draft.voucherTotals.taxableSubtotal).toBe("950.00");
    expect(draft.voucherTotals.totalCgst).toBe("85.50");
    expect(draft.voucherTotals.totalSgst).toBe("85.50");
    expect(draft.voucherTotals.totalIgst).toBe("0.00");
    expect(draft.voucherTotals.grandTotal).toBe("1121.00");
    expect(draft.voucherTotals.balanced).toBe(true);
    expect(draft.voucherTotals.totalDebit).toBe("1121.00");
    expect(draft.voucherTotals.totalCredit).toBe("1121.00");

    // Missing party, item, and unit detected as draft proposals
    expect(draft.missingMasterProposals.map((m) => m.kind).sort()).toEqual([
      "item",
      "party",
      "unit",
    ]);
    expect(draft.missingMasterProposals.every((m) => m.requiresApproval)).toBe(
      true,
    );

    // Dual-mode explanations present
    expect(draft.founderPlainEnglishSummary).toContain("Bharat Steel Traders");
    expect(draft.founderPlainEnglishSummary).toContain("₹1121.00");
    expect(draft.caAccountingBreakdown.supplyType).toBe("INTRA_STATE");
    expect(draft.caAccountingBreakdown.balanced).toBe(true);
    expect(draft.caAccountingBreakdown.itcSummary).toBe("eligible");
    expect(draft.warnings.some((w) => w.includes("handwritten slip"))).toBe(
      true,
    );
  });

  it("splits odd-paisa GST evenly with zero paisa loss (CGST + SGST === exact tax)", () => {
    const draft = buildPaperToBooksDraft({
      sourceType: "printed_bill",
      flowId: "sale",
      companyStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          description: "Widget",
          quantity: "1",
          unit: "NOS",
          unitPrice: "10.05",
          gstRatePercent: "5",
        },
      ],
    });

    // 10.05 * 5% = 0.5025 -> rounded 0.50 -> 0.25 + 0.25 = 0.50
    expect(draft.voucherTotals.totalCgst).toBe("0.25");
    expect(draft.voucherTotals.totalSgst).toBe("0.25");
    expect(draft.voucherTotals.balanced).toBe(true);

    // Test 0.05 tax where half is 0.025 -> 0.03 + 0.02 = 0.05
    const oddDraft = buildPaperToBooksDraft({
      sourceType: "printed_bill",
      flowId: "sale",
      companyStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          description: "Bolt",
          quantity: "1",
          unit: "NOS",
          unitPrice: "1.00",
          gstRatePercent: "5",
        },
      ],
    });
    expect(oddDraft.voucherTotals.totalCgst).toBe("0.03");
    expect(oddDraft.voucherTotals.totalSgst).toBe("0.02");
    expect(oddDraft.voucherTotals.grandTotal).toBe("1.05");
    expect(oddDraft.voucherTotals.balanced).toBe(true);
  });

  it("uses IGST for inter-state supplies and supports rupee round-off", () => {
    const draft = buildPaperToBooksDraft({
      sourceType: "printed_bill",
      flowId: "purchase",
      companyStateCode: "27",
      placeOfSupplyStateCode: "29",
      roundOffToRupee: true,
      lines: [
        {
          description: "Precision Valve",
          quantity: "3",
          unit: "NOS",
          unitPrice: "333.40",
          hsnSac: "8481",
          gstRatePercent: "18",
        },
      ],
    });

    expect(draft.caAccountingBreakdown.supplyType).toBe("INTER_STATE");
    expect(draft.voucherTotals.totalCgst).toBe("0.00");
    expect(draft.voucherTotals.totalSgst).toBe("0.00");
    expect(draft.voucherTotals.totalIgst).toBe("180.04");
    // 1000.20 + 180.04 = 1180.24 -> rounded to 1180.00 (-0.24 Cr Round Off)
    expect(draft.voucherTotals.roundOffAmount).toBe("-0.24");
    expect(draft.voucherTotals.grandTotal).toBe("1180.00");
    expect(draft.voucherTotals.balanced).toBe(true);
    expect(draft.voucherTotals.totalDebit).toBe("1180.24");
    expect(draft.voucherTotals.totalCredit).toBe("1180.24");
  });

  it("marks missing GST rate as UNRESOLVED instead of fabricating a rate", () => {
    const draft = buildPaperToBooksDraft({
      sourceType: "handwritten_slip",
      flowId: "purchase",
      lines: [
        {
          description: "Misc Hardware",
          quantity: "2",
          unit: "PCS",
          unitPrice: "250.00",
        },
      ],
    });

    expect(
      draft.caAccountingBreakdown.lineBreakdowns[0]?.gstRatePercent,
    ).toBeNull();
    expect(
      draft.caAccountingBreakdown.lineBreakdowns[0]?.unresolvedRateWarning,
    ).toBe(true);
    expect(draft.warnings.some((w) => w.includes("UNRESOLVED"))).toBe(true);
    expect(draft.voucherTotals.balanced).toBe(true);
  });

  it("handles tax-inclusive pricing accurately", () => {
    const draft = buildPaperToBooksDraft({
      sourceType: "printed_bill",
      flowId: "sale",
      companyStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          description: "Retail Pack",
          quantity: "1",
          unit: "NOS",
          unitPrice: "1180.00",
          gstRatePercent: "18",
          taxInclusive: true,
        },
      ],
    });

    expect(draft.voucherTotals.taxableSubtotal).toBe("1000.00");
    expect(draft.voucherTotals.totalCgst).toBe("90.00");
    expect(draft.voucherTotals.totalSgst).toBe("90.00");
    expect(draft.voucherTotals.grandTotal).toBe("1180.00");
    expect(draft.voucherTotals.balanced).toBe(true);
  });
});

describe("P4-01 Draft Engine Upgrade (prompt -> balanced draft)", () => {
  it("converts a natural-language voucher prompt into a strictly staged balanced draft", () => {
    const draft = buildBalancedDraftFromVoucherPrompt(
      "Sold 5 pumps @ 1000 to Apex Engineering 18% gst",
    );

    expect(draft.status).toBe("draft");
    expect(draft.requiresApproval).toBe(true);
    expect(draft.autoPostAllowed).toBe(false);
    expect(draft.flowId).toBe("sale");
    expect(draft.voucherTotals.taxableSubtotal).toBe("5000.00");
    expect(draft.voucherTotals.grandTotal).toBe("5900.00");
    expect(draft.voucherTotals.balanced).toBe(true);
    expect(draft.founderPlainEnglishSummary).toContain("₹5900.00");
  });
});
