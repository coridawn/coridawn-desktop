import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { computeTdsOrTcs, TDS_TCS_RULES } from "../../src/tds-tcs";
import { createTaxEngine } from "../../src/engine";

describe("Forensic Accounting Audit — Tax & Statutory Compliance", () => {
  it("KNOWN_DEFECT_S0_09_tax: @indisoftpro/tax uses default Decimal precision 20 instead of MONEY LAW precision 40", () => {
    expect(Decimal.precision).toBe(40);
  });

  it("KNOWN_DEFECT_S1_01: computeTdsOrTcs ignores statutory single/cumulative FY threshold (deducts 194J below Rs 50,000) and lacks Sec 197 LDC", () => {
    const rule194J = TDS_TCS_RULES.find((r) => r.code === "194J_TECH");
    expect(rule194J?.annualThreshold).toBe("50000.00");

    // Rs 35,000 single payment under 194J (threshold Rs 50,000) without PAN/with PAN:
    const belowThreshold = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_TECH",
      baseAmount: "35000.00",
      partyPan: "ABCDE1234F",
    });

    // Defect: deducts Rs 700.00 even though baseAmount Rs 35,000 < Rs 50,000 annual threshold,
    // and computeTdsOrTcs accepts no cumulativeFyPaid or certificateRate (Sec 197) parameter.
    expect(belowThreshold.taxAmount).toBe("0.00");
  });

  it("KNOWN_DEFECT_S1_01_tax_rounding: computeDocumentTax rounds tax per line independently without invoice-level reconciliation against totalTaxable * rate", async () => {
    const taxRateUuid = "11111111-1111-4111-8111-111111111118";
    const taxEngine = createTaxEngine(async () => {
      const map = new Map();
      map.set(taxRateUuid, {
        id: taxRateUuid,
        label: "GST 18%",
        rate: "18.00",
        cess: "0.00",
        hsnSac: "8471",
        verified: true,
        devPlaceholder: false,
        isReverseCharge: false,
        isActive: true,
      });
      return map;
    });

    // 10 identical lines of Rs 10.05 @ 9% CGST + 9% SGST
    // Per line: 10.05 * 0.09 = 0.9045 -> 0.90 => sum of 10 lines = 9.00 CGST + 9.00 SGST = 18.00
    // Invoice aggregate: 100.50 * 0.09 = 9.045 -> 9.05 CGST + 9.05 SGST = 18.10 (10 paise GST variance)
    const result = await taxEngine.computeDocumentTax({
      companyId: "11111111-1111-4111-8111-111111111111",
      documentType: "sales",
      date: "2026-05-01",
      supplierStateCode: "27",
      recipientStateCode: "27",
      placeOfSupplyStateCode: "27",
      isReverseCharge: false,
      lines: Array.from({ length: 10 }, (_, idx) => ({
        lineId: `l-${idx}`,
        taxableValue: "10.05",
        taxRateId: taxRateUuid,
      })),
    });

    const totalTaxable = new Decimal(result.taxableValue);
    const expectedCgstAtInvoice = totalTaxable
      .times("9")
      .div(100)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    // Expected: invoice-level GST agrees within 1 paisa with aggregate taxableValue * rate
    expect(result.cgst).toBe(expectedCgstAtInvoice.toFixed(2));
  });
});
