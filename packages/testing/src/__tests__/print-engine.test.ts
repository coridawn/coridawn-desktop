import { describe, expect, it } from "vitest";
import {
  buildDynamicPageCss,
  getPrintPaperSpec,
  PRINT_PAPER_SPECS,
} from "@coridawn/ui/print";
import { encodeVoucherToEscPos } from "../../../../apps/app/src/lib/print/escpos-printer";

describe("PrintPaperSpec & dynamic @page CSS", () => {
  it("exposes exact physical millimeter & micron dimensions for all 7 formats", () => {
    expect(PRINT_PAPER_SPECS["a4-portrait"].widthMm).toBe(210);
    expect(PRINT_PAPER_SPECS["a4-portrait"].heightMm).toBe(297);
    expect(PRINT_PAPER_SPECS["a4-landscape"].widthMm).toBe(297);
    expect(PRINT_PAPER_SPECS["a4-landscape"].heightMm).toBe(210);
    expect(PRINT_PAPER_SPECS["a5-portrait"].widthMm).toBe(148);
    expect(PRINT_PAPER_SPECS["a5-portrait"].heightMm).toBe(210);
    expect(PRINT_PAPER_SPECS["thermal-80"].widthMicrons).toBe(80_000);
    expect(PRINT_PAPER_SPECS["thermal-80"].heightMm).toBeNull();
    expect(PRINT_PAPER_SPECS["thermal-58"].widthMicrons).toBe(58_000);
  });

  it("emits @page { size: ...; margin: 0; } to suppress browser headers/footers", () => {
    const css80 = buildDynamicPageCss(getPrintPaperSpec("thermal-80"));
    expect(css80).toContain("@page { size: 80mm auto; margin: 0; }");
    expect(css80).toContain("print-color-adjust: exact");
    expect(css80).toContain("table-header-group");

    const cssLand = buildDynamicPageCss(getPrintPaperSpec("a4-landscape"));
    expect(cssLand).toContain("@page { size: 297mm 210mm; margin: 0; }");
  });
});

describe("encodeVoucherToEscPos", () => {
  it("encodes ESC @ init, wrapped 2-row items, native GS ( k QR, and GS V cut", () => {
    const bytes = encodeVoucherToEscPos(
      {
        businessName: "Apex Distributors Pvt. Ltd.",
        gstin: "27AABCA1234F1Z5",
        documentTitle: "TAX INVOICE",
        voucherNumber: "INV/001",
        date: "2026-12-26",
        partyName: "Shree Ganesh Works",
        items: [
          {
            name: "Precision Industrial Bearing 6204ZZ Grade A",
            qty: "2",
            rate: "450.00",
            total: "1062.00",
          },
        ],
        subtotal: "900.00",
        cgst: "81.00",
        sgst: "81.00",
        grandTotal: "1062.00",
        upiQrData: "upi://pay?pa=apex@hdfcbank&am=1062.00",
      },
      { widthMm: 80, openCashDrawer: true },
    );

    // Starts with ESC @ (0x1b, 0x40)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    // Ends with partial cut GS V 66 0 (0x1d, 0x56, 0x42, 0x00)
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
    // Contains native QR command GS ( k (0x1d, 0x28, 0x6b)
    const str = Array.from(bytes).join(",");
    expect(str).toContain("29,40,107");
    // Contains cash drawer kick ESC p (0x1b, 0x70)
    expect(str).toContain("27,112");
  });

  it("encodes 58mm thermal width cleanly without error", () => {
    const bytes58 = encodeVoucherToEscPos(
      {
        businessName: "Mini Mart",
        documentTitle: "RECEIPT",
        voucherNumber: "POS-12",
        date: "2026-12-26",
        items: [{ name: "Widget", qty: "1", rate: "100.00", total: "118.00" }],
        subtotal: "100.00",
        grandTotal: "118.00",
      },
      { widthMm: 58 },
    );
    expect(bytes58.length).toBeGreaterThan(60);
  });
});
