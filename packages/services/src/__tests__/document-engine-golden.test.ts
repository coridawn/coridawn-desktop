import { describe, expect, it } from "vitest";
import fc from "fast-check";
import Decimal from "decimal.js";
import { computeDocument } from "../transactions/document-engine";

describe("PHASE R2 — Golden Tax Engine & Document Engine (To the Paisa)", () => {
  it("G1: intra-state, 10 x ₹4,500 @ 18% -> taxable 45,000.00, CGST 4,050.00, SGST 4,050.00, total 53,100.00", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "line-1",
          description: "Industrial Pumps Model X",
          hsnSac: "8413",
          qty: "10",
          rate: "4500.00",
          taxRatePct: "18.00",
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("45000.00");
    expect(res.totals.cgstTotal).toBe("4050.00");
    expect(res.totals.sgstTotal).toBe("4050.00");
    expect(res.totals.igstTotal).toBe("0.00");
    expect(res.totals.totalTax).toBe("8100.00");
    expect(res.totals.roundOff).toBe("0.00");
    expect(res.totals.grandTotal).toBe("53100.00");
    expect(res.totals.amountInWords).toContain(
      "Fifty Three Thousand One Hundred Rupees Only",
    );

    // Line check
    expect(res.lines[0]?.taxableValue).toBe("45000.00");
    expect(res.lines[0]?.cgstAmount).toBe("4050.00");
    expect(res.lines[0]?.sgstAmount).toBe("4050.00");
    expect(res.lines[0]?.lineTotal).toBe("53100.00");
  });

  it("G2: same 10 x ₹4,500 @ 18%, inter-state -> IGST 8,100.00, total 53,100.00", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "29", // Karnataka
      lines: [
        {
          key: "line-1",
          description: "Industrial Pumps Model X",
          hsnSac: "8413",
          qty: "10",
          rate: "4500.00",
          taxRatePct: "18.00",
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("45000.00");
    expect(res.totals.cgstTotal).toBe("0.00");
    expect(res.totals.sgstTotal).toBe("0.00");
    expect(res.totals.igstTotal).toBe("8100.00");
    expect(res.totals.totalTax).toBe("8100.00");
    expect(res.totals.grandTotal).toBe("53100.00");
  });

  it("G3: tax-inclusive ₹53,100 @ 18% -> taxable 45,000.00, tax 8,100.00, total 53,100.00", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "line-1",
          description: "Industrial Pumps Model X",
          hsnSac: "8413",
          qty: "1",
          rate: "53100.00",
          taxRatePct: "18.00",
          isTaxInclusive: true,
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("45000.00");
    expect(res.totals.cgstTotal).toBe("4050.00");
    expect(res.totals.sgstTotal).toBe("4050.00");
    expect(res.totals.totalTax).toBe("8100.00");
    expect(res.totals.grandTotal).toBe("53100.00");
  });

  it("G4: mixed 5%, 18%, 40%, nil lines + ₹110 document discount allocated proportionally", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      documentDiscount: "110.00",
      lines: [
        {
          key: "l-5",
          description: "Food item",
          qty: "2",
          rate: "500.00",
          taxRatePct: "5.00",
        }, // 1000
        {
          key: "l-18",
          description: "Standard goods",
          qty: "1",
          rate: "2000.00",
          taxRatePct: "18.00",
        }, // 2000
        {
          key: "l-40",
          description: "Sin goods",
          qty: "1",
          rate: "5000.00",
          taxRatePct: "40.00",
        }, // 5000
        {
          key: "l-nil",
          description: "Organic seed",
          qty: "4",
          rate: "500.00",
          taxRatePct: "0.00",
        }, // 2000
      ], // total gross = 10,000.00
    });

    // 110 discount allocated proportionally across 10,000 gross:
    // l-5 (10%): 11.00
    // l-18 (20%): 22.00
    // l-40 (50%): 55.00
    // l-nil (20%): 22.00
    // Total discount = 110.00
    expect(res.totals.subtotal).toBe("10000.00");
    expect(res.totals.docDiscountTotal).toBe("110.00");
    expect(res.totals.taxableAmount).toBe("9890.00");

    expect(res.lines[0]?.allocatedDocDiscount).toBe("11.00");
    expect(res.lines[0]?.taxableValue).toBe("989.00");
    expect(res.lines[1]?.allocatedDocDiscount).toBe("22.00");
    expect(res.lines[1]?.taxableValue).toBe("1978.00");
    expect(res.lines[2]?.allocatedDocDiscount).toBe("55.00");
    expect(res.lines[2]?.taxableValue).toBe("4945.00");
    expect(res.lines[3]?.allocatedDocDiscount).toBe("22.00");
    expect(res.lines[3]?.taxableValue).toBe("1978.00");
  });

  it("G5: round-off in both directions (47.20 -> 47.00 with -0.20; 47.60 -> 48.00 with +0.40)", () => {
    // Case A: 40 taxable + 7.20 tax = 47.20 -> roundOff -0.20 -> 47.00
    const resA = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-1",
          description: "Pin",
          qty: "10",
          rate: "4.00",
          taxRatePct: "18.00",
        },
      ],
    });
    expect(resA.totals.taxableAmount).toBe("40.00");
    expect(resA.totals.totalTax).toBe("7.20");
    expect(resA.totals.roundOff).toBe("-0.20");
    expect(resA.totals.grandTotal).toBe("47.00");

    // Case B: 40.34 taxable + 7.26 tax = 47.60 -> roundOff +0.40 -> 48.00
    const resB = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-2",
          description: "Widget",
          qty: "1",
          rate: "40.34",
          taxRatePct: "18.00",
        },
      ],
    });
    expect(resB.totals.taxableAmount).toBe("40.34");
    expect(resB.totals.totalTax).toBe("7.26");
    expect(resB.totals.roundOff).toBe("0.40");
    expect(resB.totals.grandTotal).toBe("48.00");
  });

  it("G6: line discount %, 100% discount line, qty 2.5 Kg, rate with 4 decimals", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-free",
          description: "Sample gift",
          qty: "1",
          rate: "500.00",
          discountPct: "100.00",
          taxRatePct: "18.00",
        },
        {
          key: "l-decimal",
          description: "Chemical Compound",
          qty: "2.5",
          unit: "Kg",
          rate: "123.4567",
          taxRatePct: "18.00",
        },
      ],
    });

    // 100% discount -> taxable 0.00, tax 0.00
    expect(res.lines[0]?.lineDiscount).toBe("500.00");
    expect(res.lines[0]?.taxableValue).toBe("0.00");
    expect(res.lines[0]?.lineTotal).toBe("0.00");

    // 2.5 * 123.4567 = 308.64175 -> gross 308.64
    expect(res.lines[1]?.taxableValue).toBe("308.64");
  });

  it("G7: reverse charge computes statutory tax for preview while excluding RCM tax from counterparty payable", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      isReverseCharge: true,
      lines: [
        {
          key: "l-rcm",
          description: "GTA Freight Services",
          qty: "1",
          rate: "10000.00",
          taxRatePct: "5.00",
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("10000.00");
    expect(res.totals.cgstTotal).toBe("250.00");
    expect(res.totals.sgstTotal).toBe("250.00");
    expect(res.totals.totalTax).toBe("500.00");
    expect(res.totals.rcmTax).toBe("500.00");
    expect(res.totals.grandTotal).toBe("10000.00");
    expect(res.warnings.join(" ")).toMatch(/Reverse Charge/i);
  });

  it("G8: ₹99,99,99,999.99 line has zero float drift, and 200 lines recompute in < 50ms", () => {
    const largeRes = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-huge",
          description: "Industrial Infrastructure",
          qty: "1",
          rate: "999999999.99",
          taxRatePct: "18.00",
        },
      ],
    });

    expect(largeRes.totals.taxableAmount).toBe("999999999.99");
    expect(largeRes.totals.cgstTotal).toBe("90000000.00");
    expect(largeRes.totals.sgstTotal).toBe("90000000.00");
    expect(largeRes.totals.totalTax).toBe("180000000.00");
    expect(largeRes.totals.roundOff).toBe("0.01");
    expect(largeRes.totals.grandTotal).toBe("1180000000.00");

    // 200 lines performance check
    const start = performance.now();
    const manyLines = Array.from({ length: 200 }, (_, i) => ({
      key: `line-${i}`,
      description: `Item #${i}`,
      qty: "10",
      rate: "45.50",
      taxRatePct: "18.00",
    }));

    const perfRes = computeDocument({
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: manyLines,
    });
    const elapsed = performance.now() - start;

    expect(perfRes.lines.length).toBe(200);
    expect(elapsed).toBeLessThan(50); // < 50ms requirement
  });

  it("G9: Σ debits = Σ credits for every case, to the paisa, with real ledger names in journal", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      documentDiscount: "110.00",
      lines: [
        {
          key: "l-1",
          description: "Pumps",
          qty: "10",
          rate: "4500.00",
          taxRatePct: "18.00",
        },
        {
          key: "l-2",
          description: "Bearings",
          qty: "5",
          rate: "250.00",
          taxRatePct: "18.00",
        },
      ],
      ledgerAccounts: {
        partyAccountId: "cust-1",
        partyName: "Apex Logistics India",
        salesAccountId: "sales-1",
      },
    });

    let totalDebit = new Decimal(0);
    let totalCredit = new Decimal(0);

    for (const j of res.journal) {
      totalDebit = totalDebit.plus(new Decimal(j.debit));
      totalCredit = totalCredit.plus(new Decimal(j.credit));
    }

    expect(totalDebit.toFixed(2)).toBe(totalCredit.toFixed(2));
    expect(res.journal[0]?.ledgerName).toBe("Apex Logistics India");
  });

  it("G11: ₹49 × 1 @ 18% intra-state -> taxable 49.00, CGST 4.41, SGST 4.41, tax 8.82, round-off +0.18, total 58.00", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-49",
          description: "Connector Plug",
          qty: "1",
          rate: "49.00",
          taxRatePct: "18.00",
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("49.00");
    expect(res.totals.cgstTotal).toBe("4.41");
    expect(res.totals.sgstTotal).toBe("4.41");
    expect(res.totals.igstTotal).toBe("0.00");
    expect(res.totals.totalTax).toBe("8.82");
    expect(res.totals.roundOff).toBe("0.18");
    expect(res.totals.grandTotal).toBe("58.00");
  });

  it("G12: Mixed 5%/12%/18% exact S-03 golden case (3×1000@5%, 2×2500@12%, 1×10000@18%) -> taxable 18,000, tax 2,550, total 20,550", () => {
    const res = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l-5",
          description: "Grain",
          qty: "3",
          rate: "1000.00",
          taxRatePct: "5.00",
        },
        {
          key: "l-12",
          description: "Bearing",
          qty: "2",
          rate: "2500.00",
          taxRatePct: "12.00",
        },
        {
          key: "l-18",
          description: "Motor",
          qty: "1",
          rate: "10000.00",
          taxRatePct: "18.00",
        },
      ],
    });

    expect(res.totals.taxableAmount).toBe("18000.00");
    expect(res.totals.totalTax).toBe("2550.00");
    expect(res.totals.cgstTotal).toBe("1275.00");
    expect(res.totals.sgstTotal).toBe("1275.00");
    expect(res.totals.roundOff).toBe("0.00");
    expect(res.totals.grandTotal).toBe("20550.00");
  });

  it("G10: fast-check property test across 100 random documents: total = taxable + tax + roundoff, journal balanced", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            qty: fc.integer({ min: 1, max: 100 }),
            rate: fc
              .integer({ min: 1, max: 100000 })
              .map((n) => (n / 100).toFixed(2)),
            taxRatePct: fc.constantFrom(
              "0.00",
              "5.00",
              "12.00",
              "18.00",
              "28.00",
              "40.00",
            ),
            isTaxInclusive: fc.boolean(),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        fc.constantFrom("27", "29"),
        fc.boolean(),
        (rawLines, pos, isReverseCharge) => {
          const lines = rawLines.map((l, i) => ({
            key: `k-${i}`,
            description: `Item ${i}`,
            qty: String(l.qty),
            rate: l.rate,
            taxRatePct: l.taxRatePct,
            isTaxInclusive: l.isTaxInclusive,
          }));

          const res = computeDocument({
            supplierStateCode: "27",
            placeOfSupplyStateCode: pos,
            isReverseCharge,
            lines,
          });

          const taxable = new Decimal(res.totals.taxableAmount);
          const tax = isReverseCharge
            ? new Decimal(0)
            : new Decimal(res.totals.totalTax);
          const roundOff = new Decimal(res.totals.roundOff);
          const grand = new Decimal(res.totals.grandTotal);

          // Total must equal Taxable + (non-RCM Tax) + RoundOff exactly
          expect(taxable.plus(tax).plus(roundOff).toFixed(2)).toBe(
            grand.toFixed(2),
          );

          // Journal must be balanced to the paisa
          let dr = new Decimal(0);
          let cr = new Decimal(0);
          for (const j of res.journal) {
            dr = dr.plus(new Decimal(j.debit));
            cr = cr.plus(new Decimal(j.credit));
          }
          expect(dr.toFixed(2)).toBe(cr.toFixed(2));
        },
      ),
      { numRuns: 100 },
    );
  });
});
