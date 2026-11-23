import { describe, expect, it } from "vitest";
import { createTaxEngine, type TaxRateRow } from "../engine";
import { isUtgstStateCode } from "../gstin";
import { computeChargeGst } from "../tds-tcs";

const rateMap = new Map<string, TaxRateRow>([
  [
    "00000000-0000-4000-8000-000000000018",
    {
      id: "00000000-0000-4000-8000-000000000018",
      label: "GST 18%",
      rate: "18.00",
      cess: "0.00",
      hsnSac: "8413",
      verified: true,
      devPlaceholder: false,
      isReverseCharge: false,
      isActive: true,
    },
  ],
  [
    "00000000-0000-4000-8000-000000000028",
    {
      id: "00000000-0000-4000-8000-000000000028",
      label: "GST 28% + 12% Cess",
      rate: "28.00",
      cess: "12.00",
      hsnSac: "8703",
      verified: true,
      devPlaceholder: false,
      isReverseCharge: false,
      isActive: true,
    },
  ],
  [
    "00000000-0000-4000-8000-000000000005",
    {
      id: "00000000-0000-4000-8000-000000000005",
      label: "RCM 5%",
      rate: "5.00",
      cess: "0.00",
      hsnSac: "9965",
      verified: true,
      devPlaceholder: false,
      isReverseCharge: true,
      isActive: true,
    },
  ],
]);

const engine = createTaxEngine(async (_companyId, ids) => {
  const out = new Map<string, TaxRateRow>();
  for (const id of ids) {
    const r = rateMap.get(id);
    if (r) out.set(id, r);
  }
  return out;
});

const baseDoc = (overrides: Record<string, unknown>) => ({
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

describe("Wave 1C: Indian GST Statutory Rules (Export/SEZ/UTGST/Composition/CGST===SGST/Cess/RCM)", () => {
  it("enforces equal CGST === SGST on odd-paise intra-state supplies and charges", async () => {
    const res = await engine.computeDocumentTax(
      baseDoc({
        isTaxInclusive: true,
        lines: [
          {
            lineId: "l1",
            taxableValue: "500.00",
            taxRateId: "00000000-0000-4000-8000-000000000018",
          },
        ],
      }),
    );
    expect(res.cgst).toBe(res.sgst);
    expect(res.cgst).toBe("38.14");
    expect(res.sgst).toBe("38.14");

    const chargeRes = computeChargeGst(
      { amount: "105.00", gstHandling: "sac_rate", sacRatePercent: "5.00" },
      [],
      false,
    );
    expect(chargeRes.cgst).toBe(chargeRes.sgst);
    expect(chargeRes.cgst).toBe("2.63");
    expect(chargeRes.totalTax).toBe("5.26");
  });

  it("adds rounded cessMoney (no unrounded paise drift) to line.total", async () => {
    const res = await engine.computeDocumentTax(
      baseDoc({
        lines: [
          {
            lineId: "l1",
            taxableValue: "100.37",
            taxRateId: "00000000-0000-4000-8000-000000000028",
          },
        ],
      }),
    );
    // 100.37 * 14% = 14.0518 -> 14.05 each; cess = 100.37 * 12% = 12.0444 -> 12.04
    expect(res.lines[0]?.cgst).toBe("14.05");
    expect(res.lines[0]?.sgst).toBe("14.05");
    expect(res.lines[0]?.cess).toBe("12.04");
    expect(res.lines[0]?.total).toBe("140.51");
  });

  it("forces IGST on Export (WP/WOP) and same-state SEZ supplies, with 0% tax under LUT (_wop)", async () => {
    const expWp = await engine.computeDocumentTax(
      baseDoc({
        supplyType: "export_wp",
        recipientStateCode: null,
      }),
    );
    expect(expWp.isInterState).toBe(true);
    expect(expWp.igst).toBe("180.00");
    expect(expWp.cgst).toBe("0.00");

    const expWop = await engine.computeDocumentTax(
      baseDoc({
        supplyType: "export_wop",
        recipientStateCode: null,
      }),
    );
    expect(expWop.isInterState).toBe(true);
    expect(expWop.igst).toBe("0.00");
    expect(expWop.grandTotal).toBe("1000.00");
    expect(expWop.unresolved).toEqual([]);

    const sameStateSez = await engine.computeDocumentTax(
      baseDoc({
        supplyType: "sez_wp",
        supplierStateCode: "27",
        recipientStateCode: "27",
      }),
    );
    expect(sameStateSez.isInterState).toBe(true);
    expect(sameStateSez.igst).toBe("180.00");
    expect(sameStateSez.cgst).toBe("0.00");
  });

  it("flags UTGST only for Union Territories without legislature (04,26,31,35,38,97)", async () => {
    expect(isUtgstStateCode("04")).toBe(true);
    expect(isUtgstStateCode("38")).toBe(true);
    expect(isUtgstStateCode("07")).toBe(false); // Delhi has legislature
    expect(isUtgstStateCode("34")).toBe(false); // Puducherry has legislature

    const utIntra = await engine.computeDocumentTax(
      baseDoc({ supplierStateCode: "04", recipientStateCode: "04" }),
    );
    expect(utIntra.isUtgst).toBe(true);
    expect(utIntra.isInterState).toBe(false);

    const delhiIntra = await engine.computeDocumentTax(
      baseDoc({ supplierStateCode: "07", recipientStateCode: "07" }),
    );
    expect(delhiIntra.isUtgst).toBe(false);
  });

  it("forces 0% Bill of Supply for Composition/Unregistered outward sales and disallows forward ITC on Composition purchases", async () => {
    const compSale = await engine.computeDocumentTax(
      baseDoc({
        documentType: "sales",
        supplierRegistrationType: "composition",
      }),
    );
    expect(compSale.igst).toBe("0.00");
    expect(compSale.cgst).toBe("0.00");
    expect(compSale.grandTotal).toBe("1000.00");
    expect(compSale.taxDisabledReason).toMatch(/Composition/i);

    const compPurchase = await engine.computeDocumentTax(
      baseDoc({
        documentType: "purchase",
        supplierRegistrationType: "composition",
      }),
    );
    expect(compPurchase.cgst).toBe("0.00");
    expect(compPurchase.grandTotal).toBe("1000.00");
    expect(compPurchase.taxDisabledReason).toMatch(/Composition/i);
  });

  it("propagates TaxRateRow.isReverseCharge onto TaxResult", async () => {
    const rcm = await engine.computeDocumentTax(
      baseDoc({
        documentType: "purchase",
        lines: [
          {
            lineId: "l1",
            taxableValue: "1000.00",
            taxRateId: "00000000-0000-4000-8000-000000000005",
          },
        ],
      }),
    );
    expect(rcm.isReverseCharge).toBe(true);
    expect(rcm.cgst).toBe("25.00");
    expect(rcm.sgst).toBe("25.00");
  });
});
