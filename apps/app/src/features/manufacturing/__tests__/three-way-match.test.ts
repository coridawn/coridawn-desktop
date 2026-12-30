import { describe, expect, it } from "vitest";
import { evaluateThreeWayMatch } from "../three-way-match";

describe("evaluateThreeWayMatch", () => {
  it("marks exact PO -> GRN -> Invoice match as matched with no override", () => {
    const result = evaluateThreeWayMatch(
      [
        {
          lineKey: "l1",
          itemName: "Raw Copper",
          purchaseOrderLineId: "po-l1",
          grnLineId: "grn-l1",
          poQty: "100",
          grnAcceptedQty: "100",
          invoiceQty: "100",
          poRate: "500.00",
          invoiceRate: "500.00",
          poGstRate: "18",
          invoiceGstRate: "18",
        },
      ],
      { qtyTolerancePct: "2", rateTolerancePct: "1", taxTolerancePct: "0.5" },
    );

    expect(result.overallStatus).toBe("matched");
    expect(result.requiresOverride).toBe(false);
    expect(result.debitNoteSuggestion).toBeNull();
    expect(result.lines[0]?.flags).toEqual([]);
  });

  it("accepts small qty/rate/tax variances within configured tolerance", () => {
    const result = evaluateThreeWayMatch(
      [
        {
          lineKey: "l1",
          itemName: "Aluminium Rod",
          purchaseOrderLineId: "po-l1",
          grnLineId: "grn-l1",
          poQty: "100",
          grnAcceptedQty: "100",
          invoiceQty: "101", // +1% within 2%
          poRate: "200.00",
          invoiceRate: "201.00", // +0.5% within 1%
          poGstRate: "18",
          invoiceGstRate: "18",
          poTaxAmount: "3636.00",
          invoiceTaxAmount: "3654.18", // +0.50% within 1%
        },
      ],
      { qtyTolerancePct: "2", rateTolerancePct: "1", taxTolerancePct: "1" },
    );

    expect(result.overallStatus).toBe("variance_within_tolerance");
    expect(result.requiresOverride).toBe(false);
    expect(result.debitNoteSuggestion).toBeNull();
  });

  it("flags excess billing, rate variance, and GST mismatch with debit note draft suggestion", () => {
    const result = evaluateThreeWayMatch(
      [
        {
          lineKey: "l1",
          itemName: "PCB Board",
          purchaseOrderLineId: "po-l1",
          grnLineId: "grn-l1",
          poQty: "10",
          grnAcceptedQty: "8",
          invoiceQty: "10", // +2 over GRN
          poRate: "1000.00",
          invoiceRate: "1100.00", // +10%
          poGstRate: "18",
          invoiceGstRate: "28", // mismatch!
        },
      ],
      { qtyTolerancePct: "0", rateTolerancePct: "1", taxTolerancePct: "0" },
    );

    expect(result.overallStatus).toBe("variance_exceeds_tolerance");
    expect(result.requiresOverride).toBe(true);
    expect(result.lines[0]?.flags).toContain("OVER_BILLED_VS_GRN");
    expect(result.lines[0]?.flags).toContain("RATE_VARIANCE");
    expect(result.lines[0]?.flags).toContain("TAX_RATE_MISMATCH");
    expect(result.debitNoteSuggestion?.status).toBe("draft");
    expect(result.debitNoteSuggestion?.voucherType).toBe("debit_note");
    // Excess qty 2 * 1100 = 2200; excess rate 100 * 8 = 800; excess taxable = 3000
    expect(result.debitNoteSuggestion?.totalExcessTaxableAmount).toBe(
      "3000.00",
    );
  });

  it("accounts for prior billed qty across partial invoices", () => {
    const result = evaluateThreeWayMatch(
      [
        {
          lineKey: "l1",
          itemName: "Carton Box",
          purchaseOrderLineId: "po-l1",
          grnLineId: "grn-l1",
          poQty: "50",
          grnAcceptedQty: "50",
          priorBilledQty: "30",
          invoiceQty: "25", // cumulative 55 > 50
          poRate: "10.00",
          invoiceRate: "10.00",
        },
      ],
      { qtyTolerancePct: "0", rateTolerancePct: "0" },
    );

    expect(result.overallStatus).toBe("variance_exceeds_tolerance");
    expect(result.lines[0]?.effectiveQtyVarianceVsGrn).toBe("5.000000");
    expect(result.lines[0]?.effectiveQtyVarianceVsPo).toBe("5.000000");
  });

  it("marks lines without PO reference as unlinked", () => {
    const result = evaluateThreeWayMatch(
      [
        {
          lineKey: "l1",
          itemName: "Ad-hoc Service",
          poQty: "0",
          grnAcceptedQty: "0",
          invoiceQty: "1",
          poRate: "0",
          invoiceRate: "5000.00",
        },
      ],
      {
        qtyTolerancePct: "0",
        rateTolerancePct: "0",
        requireGrnForMatched: false,
      },
    );

    expect(result.overallStatus).toBe("unlinked");
    expect(result.lines[0]?.status).toBe("unlinked");
    expect(result.lines[0]?.flags).toContain("UNLINKED_PO");
  });
});
