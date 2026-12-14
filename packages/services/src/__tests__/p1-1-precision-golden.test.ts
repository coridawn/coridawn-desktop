import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  D,
  MONEY_DECIMAL_CONFIG,
  convertUnitRatio,
  ensureMoneyDecimalConfig,
  formatMoney,
  reduceUnitRatio,
} from "@coridawn/contracts/money";
import { createTaxEngine } from "@coridawn/tax";
import { apportionChargeAcrossLines } from "../charges";
import { splitAmountPaise, splitByPercentPaise } from "../cpc/split-rounding";
import {
  computeLayerIssueCost,
  computeMovingWeightedAverageState,
  convertStockQty,
} from "../stock/valuation";
import { computeDocument } from "../transactions/document-engine";
import { decimalToPaise, paiseToDecimalString } from "../billwise/types";
import { buildNicEInvoicePayload } from "../gst/einvoice";

describe("Phase 1.1 — Golden Vectors & Precision Policy", () => {
  it("enforces one global Decimal config (precision 40, ROUND_HALF_UP)", () => {
    ensureMoneyDecimalConfig();
    expect(Decimal.precision).toBe(MONEY_DECIMAL_CONFIG.precision);
    expect(Decimal.precision).toBe(40);
    expect(Decimal.rounding).toBe(Decimal.ROUND_HALF_UP);
  });

  it("GV1: 3-line tax-inclusive invoice matches @coridawn/tax bucket & line sum exactly", async () => {
    const doc = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      roundOffOverride: "0.00",
      lines: [
        {
          key: "inc-1",
          description: "Widget A",
          hsnSac: "8413",
          qty: "3",
          rate: "100.00",
          taxRatePct: "18.00",
          isTaxInclusive: true,
        },
        {
          key: "inc-2",
          description: "Widget B",
          hsnSac: "8413",
          qty: "7",
          rate: "49.99",
          taxRatePct: "18.00",
          isTaxInclusive: true,
        },
        {
          key: "inc-3",
          description: "Widget C",
          hsnSac: "7318",
          qty: "2",
          rate: "15.50",
          taxRatePct: "5.00",
          isTaxInclusive: true,
        },
      ],
    });

    const r18Id = "11111111-1111-4111-8111-111111111118";
    const r5Id = "11111111-1111-4111-8111-111111111105";
    const taxEngine = createTaxEngine(
      async () =>
        new Map([
          [
            r18Id,
            {
              id: r18Id,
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
            r5Id,
            {
              id: r5Id,
              label: "GST 5%",
              rate: "5.00",
              cess: "0.00",
              hsnSac: "7318",
              verified: true,
              devPlaceholder: false,
              isReverseCharge: false,
              isActive: true,
            },
          ],
        ]),
    );

    const tax = await taxEngine.computeDocumentTax({
      companyId: "11111111-1111-4111-8111-111111111111",
      documentType: "sales",
      date: "2026-05-01",
      supplierStateCode: "27",
      recipientStateCode: "27",
      placeOfSupplyStateCode: "27",
      isReverseCharge: false,
      isTaxInclusive: true,
      lines: [
        { lineId: "inc-1", taxableValue: "300.00", taxRateId: r18Id },
        { lineId: "inc-2", taxableValue: "349.93", taxRateId: r18Id },
        { lineId: "inc-3", taxableValue: "31.00", taxRateId: r5Id },
      ],
    });

    // Exact parity between document engine and tax engine
    expect(doc.totals.taxableAmount).toBe(tax.taxableValue);
    expect(doc.totals.cgstTotal).toBe(tax.cgst);
    expect(doc.totals.sgstTotal).toBe(tax.sgst);
    expect(doc.totals.totalTax).toBe(
      formatMoney(D(tax.cgst).plus(tax.sgst).plus(tax.igst)),
    );
    expect(doc.totals.grandTotal).toBe(tax.grandTotal);

    const lineSum = doc.lines.reduce((s, l) => s.plus(l.lineTotal), D(0));
    expect(formatMoney(lineSum)).toBe(doc.totals.grandTotal);
  });

  it("GV2: 7-line charges apportionment sums to exact paisa across value, qty & weight", () => {
    const lines = [
      { lineId: "l1", taxableValue: "100.00", quantity: "1", weight: "1.5" },
      { lineId: "l2", taxableValue: "333.33", quantity: "3", weight: "2.25" },
      { lineId: "l3", taxableValue: "77.77", quantity: "7", weight: "0.75" },
      { lineId: "l4", taxableValue: "500.01", quantity: "2", weight: "4.0" },
      { lineId: "l5", taxableValue: "19.99", quantity: "5", weight: "0.33" },
      { lineId: "l6", taxableValue: "250.50", quantity: "1", weight: "1.17" },
      { lineId: "l7", taxableValue: "412.13", quantity: "11", weight: "5.0" },
    ];

    for (const basis of ["value", "qty", "weight"] as const) {
      for (const charge of ["100.00", "37.33", "1000.01"]) {
        const res = apportionChargeAcrossLines(charge, lines, basis);
        expect(res).toHaveLength(7);
        const sum = res.reduce((acc, r) => acc.plus(r.allocatedAmount), D(0));
        expect(formatMoney(sum)).toBe(charge);
      }
    }
  });

  it("GV3: 1/3 and 1/7 rational unit conversions round-trip with zero drift (I13)", () => {
    const ratioThird = reduceUnitRatio(1, 3);
    expect(ratioThird.numerator).toBe(1n);
    expect(ratioThird.denominator).toBe(3n);

    const qtyFromAlt = convertStockQty(
      "33",
      ratioThird.denominator,
      ratioThird.numerator,
    );
    expect(qtyFromAlt.converted.toString()).toBe("99");
    expect(qtyFromAlt.exact).toBe(true);
    expect(qtyFromAlt.roundTrip.toString()).toBe("33");
    expect(
      convertStockQty(
        qtyFromAlt.converted,
        ratioThird.numerator,
        ratioThird.denominator,
      ).converted.toString(),
    ).toBe("33");

    const ratioSeventh = reduceUnitRatio(1, 7);
    const inAltSeventh = convertUnitRatio(
      "21",
      ratioSeventh.numerator,
      ratioSeventh.denominator,
    );
    expect(inAltSeventh.converted.toString()).toBe("3");
    expect(inAltSeventh.exact).toBe(true);
    const back = convertUnitRatio(
      inAltSeventh.converted,
      ratioSeventh.denominator,
      ratioSeventh.numerator,
    );
    expect(back.converted.toString()).toBe("21");
  });

  it("GV4: 20-issue weighted average sequence terminates at 0.0000 qty and 0.00 value", () => {
    const movements: Array<{
      direction: "in" | "out";
      quantity: string;
      value?: string;
    }> = [
      { direction: "in", quantity: "25", value: "1000.00" },
      { direction: "in", quantity: "15", value: "733.33" },
      ...Array.from({ length: 20 }, () => ({
        direction: "out" as const,
        quantity: "2",
      })),
    ];

    const state = computeMovingWeightedAverageState(movements);
    expect(state.finalQty).toBe("0.0000");
    expect(state.finalValue).toBe("0.00");
    expect(state.derivedRate).toBe("0.00");
  });

  it("GV5: FIFO vs FEFO layer consumption selects chronologically vs earliest expiry", () => {
    const layers = [
      {
        quantity: "10",
        value: "1000.00",
        occurredOn: "2026-04-01",
        expiryDate: "2026-12-31",
      },
      {
        quantity: "10",
        value: "1400.00",
        occurredOn: "2026-04-10",
        expiryDate: "2026-06-30",
      },
    ];

    const fifo = computeLayerIssueCost(layers, "12", "fifo");
    expect(fifo.issueValue).toBe("1280.00"); // 10*100 + 2*140

    const fefo = computeLayerIssueCost(layers, "12", "fefo");
    expect(fefo.issueValue).toBe("1600.00"); // 10*140 (earliest expiry) + 2*100
  });

  it("GV6: CPC 7-way splits & billwise paise & e-Invoice NIC DTO use Decimal parity", () => {
    const cpcSplit = splitAmountPaise(10_001, [
      { costCentreId: "c1", costCentreName: "C1", weight: "1" },
      { costCentreId: "c2", costCentreName: "C2", weight: "1" },
      { costCentreId: "c3", costCentreName: "C3", weight: "1" },
      { costCentreId: "c4", costCentreName: "C4", weight: "1" },
      { costCentreId: "c5", costCentreName: "C5", weight: "1" },
      { costCentreId: "c6", costCentreName: "C6", weight: "1" },
      { costCentreId: "c7", costCentreName: "C7", weight: "1" },
    ]);
    expect(cpcSplit.reduce((s, x) => s + x.amountPaise, 0)).toBe(10_001);

    const pctSplit = splitByPercentPaise(999, [
      { costCentreId: "c1", costCentreName: "A", percent: "33.33" },
      { costCentreId: "c2", costCentreName: "B", percent: "33.33" },
      { costCentreId: "c3", costCentreName: "C", percent: "33.34" },
    ]);
    expect(pctSplit.reduce((s, x) => s + x.amountPaise, 0)).toBe(999);

    expect(decimalToPaise("1234.565")).toBe(123457);
    expect(paiseToDecimalString(123457)).toBe("1234.57");

    const einv = buildNicEInvoicePayload({
      voucherId: "v-1",
      invoiceNumber: "INV-001",
      documentType: "sales",
      date: "2026-05-01",
      seller: {
        gstin: "27AAAAA0000A1Z5",
        legalName: "Seller",
        pincode: "400001",
      },
      buyer: {
        gstin: "29SYNTH0000A1Z5",
        name: "Buyer",
        pincode: "560001",
      },
      lines: [
        {
          description: "Bolt",
          hsnSac: "7318",
          quantity: "3",
          taxable: "100.00",
          rate: "18.00",
          igst: "18.00",
        },
      ],
      totals: {
        taxable: "100.00",
        cgst: "0.00",
        sgst: "0.00",
        igst: "18.00",
        cess: "0.00",
        total: "118.00",
      },
    });
    expect(einv.ValDtls.TotInvVal).toBe(118);
    expect(einv.ItemList[0]?.UnitPrice).toBe(33.33);
  });
});
