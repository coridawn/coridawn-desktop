import { describe, expect, it } from "vitest";
import { createTaxEngine, type TaxRateRow } from "../engine";

const rates = new Map<string, TaxRateRow>([
  [
    "00000000-0000-4000-8000-000000000018",
    {
      id: "00000000-0000-4000-8000-000000000018",
      label: "GST 18%",
      rate: "18.00",
      cess: "0.00",
      hsnSac: "8517",
      verified: true,
      devPlaceholder: false,
      isReverseCharge: false,
      isActive: true,
    },
  ],
  [
    "00000000-0000-4000-8000-000000000012",
    {
      id: "00000000-0000-4000-8000-000000000012",
      label: "GST 12% + 1% cess",
      rate: "12.00",
      cess: "1.00",
      hsnSac: "2402",
      verified: true,
      devPlaceholder: false,
      isReverseCharge: false,
      isActive: true,
    },
  ],
  [
    "00000000-0000-4000-8000-000000000099",
    {
      id: "00000000-0000-4000-8000-000000000099",
      label: "GST 18% (dev placeholder)",
      rate: "18.00",
      cess: "0.00",
      hsnSac: null,
      verified: false,
      devPlaceholder: true,
      isReverseCharge: false,
      isActive: true,
    },
  ],
]);

const engine = createTaxEngine(async (_companyId, ids) => {
  const found = new Map<string, TaxRateRow>();
  for (const id of ids) {
    const row = rates.get(id);
    if (row) found.set(id, row);
  }
  return found;
});

const document = (overrides: Record<string, unknown>) => ({
  companyId: "00000000-0000-4000-8000-000000000001",
  documentType: "sales" as const,
  date: "2026-10-31",
  supplierStateCode: "27",
  recipientStateCode: "27",
  isTaxInclusive: false,
  lines: [
    {
      lineId: "l1",
      taxableValue: "1000.00",
      taxRateId: "00000000-0000-4000-8000-000000000018",
    },
  ],
  ...overrides,
});

describe("GST engine golden cases", () => {
  it("salts 18% within the state into equal CGST and SGST", async () => {
    const result = await engine.computeDocumentTax(document({}));
    expect(result.lines[0]).toMatchObject({
      taxableValue: "1000.00",
      cgst: "90.00",
      sgst: "90.00",
      igst: "0.00",
      total: "1180.00",
    });
    expect(result.grandTotal).toBe("1180.00");
    expect(result.hasUnverifiedRates).toBe(false);
  });

  it("charges IGST across states", async () => {
    const result = await engine.computeDocumentTax(
      document({ recipientStateCode: "29" }),
    );
    expect(result.igst).toBe("180.00");
    expect(result.cgst).toBe("0.00");
    expect(result.sgst).toBe("0.00");
  });

  it("backs tax out of an inclusive price", async () => {
    const result = await engine.computeDocumentTax(
      document({
        isTaxInclusive: true,
        lines: [
          {
            lineId: "l1",
            taxableValue: "1180.00",
            taxRateId: "00000000-0000-4000-8000-000000000018",
          },
        ],
      }),
    );
    expect(result.lines[0]).toMatchObject({
      taxableValue: "1000.00",
      cgst: "90.00",
      sgst: "90.00",
      total: "1180.00",
    });
  });

  it("applies a discount line as a negative taxable value", async () => {
    const result = await engine.computeDocumentTax(
      document({
        lines: [
          {
            lineId: "l1",
            taxableValue: "1000.00",
            taxRateId: "00000000-0000-4000-8000-000000000018",
          },
          {
            lineId: "l2",
            taxableValue: "-100.00",
            taxRateId: "00000000-0000-4000-8000-000000000018",
            isDiscountLine: true,
          },
        ],
      }),
    );
    expect(result.taxableValue).toBe("900.00");
    expect(result.cgst).toBe("81.00");
    expect(result.grandTotal).toBe("1062.00");
  });

  it("adds cess on the taxable value", async () => {
    const result = await engine.computeDocumentTax(
      document({
        lines: [
          {
            lineId: "l1",
            taxableValue: "1000.00",
            taxRateId: "00000000-0000-4000-8000-000000000012",
          },
        ],
      }),
    );
    expect(result.cgst).toBe("60.00");
    expect(result.sgst).toBe("60.00");
    expect(result.cess).toBe("10.00");
    expect(result.grandTotal).toBe("1130.00");
  });

  it("rounds the document total to the chosen step and records the round-off", async () => {
    const result = await engine.computeDocumentTax(
      document({
        roundOffTo: "0.05",
        lines: [
          {
            lineId: "l1",
            taxableValue: "100.13",
            taxRateId: "00000000-0000-4000-8000-000000000018",
          },
        ],
      }),
    );
    expect(result.grandTotal).toBe("118.15");
    expect(result.roundOff).toBe("0.00");
    const loose = await engine.computeDocumentTax(
      document({
        roundOffTo: "1",
        lines: [
          {
            lineId: "l1",
            taxableValue: "100.00",
            taxRateId: "00000000-0000-4000-8000-000000000018",
          },
        ],
      }),
    );
    expect(loose.grandTotal).toBe("118.00");
    expect(loose.roundOff).toBe("0.00");
  });

  it("never invents a rate: a missing row is unresolved and untaxed", async () => {
    const result = await engine.computeDocumentTax(
      document({
        lines: [
          {
            lineId: "l1",
            taxableValue: "1000.00",
            taxRateId: "00000000-0000-4000-8000-0000000000ff",
          },
        ],
      }),
    );
    expect(result.grandTotal).toBe("1000.00");
    expect(result.hasUnverifiedRates).toBe(true);
    expect(result.unresolved.join(" ")).toMatch(/not found/);
  });

  it("flags a dev placeholder as unverified", async () => {
    const result = await engine.computeDocumentTax(
      document({
        lines: [
          {
            lineId: "l1",
            taxableValue: "1000.00",
            taxRateId: "00000000-0000-4000-8000-000000000099",
          },
        ],
      }),
    );
    expect(result.hasUnverifiedRates).toBe(true);
    expect(result.grandTotal).toBe("1180.00");
  });

  it("refuses to choose a state rule when a state is missing", async () => {
    const result = await engine.computeDocumentTax(
      document({ recipientStateCode: null }),
    );
    expect(result.grandTotal).toBe("1000.00");
    expect(result.unresolved.join(" ")).toMatch(/state is missing/);
  });

  it("leaves a line with no rate untaxed and verified", async () => {
    const result = await engine.computeDocumentTax(
      document({
        lines: [{ lineId: "l1", taxableValue: "500.00", taxRateId: null }],
      }),
    );
    expect(result.grandTotal).toBe("500.00");
    expect(result.hasUnverifiedRates).toBe(false);
  });
});
