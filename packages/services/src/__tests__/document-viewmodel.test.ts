import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import {
  buildUpiUri,
  buildVoucherDocumentViewModel,
  renderVoucherPdfBuffer,
  resolveVoucherParty,
} from "../transactions/document-viewmodel";

const require = createRequire(import.meta.url);
const QRCode = require("../../../../apps/app/node_modules/qrcode") as {
  toBuffer: (text: string, opts?: Record<string, unknown>) => Promise<Buffer>;
};
const jsQR = require("../../../../apps/app/node_modules/jsqr") as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

describe("WS1 Step 1B — Unified Document ViewModel, PDF & Conditional UPI QR", () => {
  const baseCompany = {
    legalName: "Bharat Industrial Traders Pvt Ltd",
    gstin: "27AAAAA0000A1Z5",
    stateCode: "27",
    address: "Plot 12 MIDC",
    city: "Pune",
    pincode: "411001",
    upiId: null,
    signatoryImageUrl: null,
  };

  it("resolves real customer party even when lines[0] is Discount Received", () => {
    const resolved = resolveVoucherParty(
      {
        id: "v-1",
        voucherType: "sales",
        voucherNumber: "INV/26-27/0001",
        date: "2026-05-10",
        status: "posted",
        partyName: "Rajesh Hardware Stores",
      },
      [
        {
          id: "l-disc",
          accountId: "acc-disc",
          debit: "0.00",
          credit: "0.00",
          ledgerName: "Discount Received",
          isParty: false,
        },
        {
          id: "l-party",
          accountId: "acc-cust",
          debit: "58.00",
          credit: "0.00",
          ledgerName: "Rajesh Hardware Stores",
          isParty: true,
        },
      ],
      [
        { id: "acc-disc", name: "Discount Received", isParty: false },
        {
          id: "acc-cust",
          name: "Rajesh Hardware Stores",
          isParty: true,
          partyType: "debtor",
        },
      ],
    );

    expect(resolved.name).toBe("Rajesh Hardware Stores");
    expect(resolved.account?.id).toBe("acc-cust");
  });

  it("renders ₹49 × 1 @ 18% intra-state identically in viewmodel and PDF output (CGST 4.41, SGST 4.41, Round Off +0.18, Total 58.00)", () => {
    const vm = buildVoucherDocumentViewModel({
      voucher: {
        id: "v-49",
        voucherType: "sales",
        voucherNumber: "INV/26-27/0002",
        date: "2026-05-12",
        status: "posted",
        partyName: "Mehta Electricals",
        totalAmount: "58.00",
        roundOff: "0.18",
      },
      lines: [
        {
          id: "l-p",
          accountId: "acc-cust",
          debit: "58.00",
          credit: "0.00",
          ledgerName: "Mehta Electricals",
          isParty: true,
        },
        {
          id: "l-s",
          accountId: "acc-sales",
          debit: "0.00",
          credit: "49.00",
          ledgerName: "Sales Account",
        },
        {
          id: "l-c",
          accountId: "acc-cgst",
          debit: "0.00",
          credit: "4.41",
          ledgerName: "Output CGST",
        },
        {
          id: "l-sg",
          accountId: "acc-sgst",
          debit: "0.00",
          credit: "4.41",
          ledgerName: "Output SGST",
        },
        {
          id: "l-ro",
          accountId: "acc-ro",
          debit: "0.00",
          credit: "0.18",
          ledgerName: "Round Off",
        },
      ],
      stockLines: [
        {
          id: "sl-1",
          stockItemId: "item-1",
          stockItemName: "Industrial Switch",
          quantity: "1",
          unitSymbol: "Nos",
          rate: "49.00",
          amount: "49.00",
          hsnSac: "8536",
          gstRate: "18.00",
        },
      ],
      accounts: [
        {
          id: "acc-cust",
          name: "Mehta Electricals",
          isParty: true,
          partyType: "debtor",
        },
        { id: "acc-sales", name: "Sales Account", isParty: false },
        { id: "acc-cgst", name: "Output CGST", isParty: false },
        { id: "acc-sgst", name: "Output SGST", isParty: false },
        { id: "acc-ro", name: "Round Off", isParty: false },
      ],
      stockItems: [
        {
          id: "item-1",
          name: "Industrial Switch",
          hsnSac: "8536",
          baseUnit: "Nos",
          gstRate: "18.00",
        },
      ],
      company: baseCompany,
    });

    expect(vm.party.name).toBe("Mehta Electricals");
    expect(vm.totals.taxableAmount).toBe("49.00");
    expect(vm.totals.cgstTotal).toBe("4.41");
    expect(vm.totals.sgstTotal).toBe("4.41");
    expect(vm.totals.igstTotal).toBe("0.00");
    expect(vm.totals.roundOff).toBe("0.18");
    expect(vm.totals.grandTotal).toBe("58.00");

    const pdfBytes = renderVoucherPdfBuffer(vm);
    const pdfText = pdfBytes.toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("Mehta Electricals");
    expect(pdfText).toContain("Rs. 49.00");
    expect(pdfText).toContain("Rs. 4.41");
    expect(pdfText).toContain("+Rs. 0.18");
    expect(pdfText).toContain("Rs. 58.00");
    expect(pdfText).not.toContain("8471");
    expect(pdfText).not.toContain("Standard packaging");
  });

  it("hides UPI QR when UPI ID missing or paid, and encodes valid UPI QR decodable via jsqr", async () => {
    expect(
      buildUpiUri({
        upiId: null,
        merchantName: "Test Co",
        outstandingAmount: "58.00",
        voucherNumber: "INV/26-27/0003",
      }),
    ).toBeNull();

    expect(
      buildUpiUri({
        upiId: "invalid-no-at",
        merchantName: "Test Co",
        outstandingAmount: "58.00",
        voucherNumber: "INV/26-27/0003",
      }),
    ).toBeNull();

    expect(
      buildUpiUri({
        upiId: "merchant@okaxis",
        merchantName: "Test Co",
        outstandingAmount: "0.00",
        voucherNumber: "INV/26-27/0003",
      }),
    ).toBeNull();

    const upiUri = buildUpiUri({
      upiId: "merchant@okaxis",
      merchantName: "Bharat Traders",
      outstandingAmount: "58.00",
      voucherNumber: "INV/26-27/0003",
    });
    expect(upiUri).toBe(
      "upi://pay?pa=merchant%40okaxis&pn=Bharat%20Traders&am=58.00&cu=INR&tn=INV%2F26-27%2F0003",
    );

    const pngBuf = await QRCode.toBuffer(upiUri!, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 240,
    });
    const decodedPng = PNG.sync.read(pngBuf);
    const decodedQr = jsQR(
      new Uint8ClampedArray(decodedPng.data),
      decodedPng.width,
      decodedPng.height,
    );
    expect(decodedQr?.data).toBe(upiUri);
  });

  it("suppresses signature image when missing and gates computer-generated note to e-Invoice IRN/setting", () => {
    const withoutIrn = buildVoucherDocumentViewModel({
      voucher: {
        id: "v-sig-1",
        voucherType: "sales",
        voucherNumber: "INV/26-27/0004",
        date: "2026-05-12",
        status: "posted",
        totalAmount: "118.00",
      },
      lines: [
        {
          id: "p",
          accountId: "acc-cust",
          debit: "118.00",
          credit: "0.00",
          isParty: true,
        },
        { id: "s", accountId: "acc-sales", debit: "0.00", credit: "100.00" },
        { id: "c", accountId: "acc-cgst", debit: "0.00", credit: "9.00" },
        { id: "g", accountId: "acc-sgst", debit: "0.00", credit: "9.00" },
      ],
      stockLines: [],
      accounts: [
        { id: "acc-cust", name: "Sharma Agencies", isParty: true },
        { id: "acc-sales", name: "Sales Account" },
        { id: "acc-cgst", name: "Output CGST" },
        { id: "acc-sgst", name: "Output SGST" },
      ],
      stockItems: [],
      company: baseCompany,
    });

    expect(withoutIrn.showSignatoryImage).toBe(false);
    expect(withoutIrn.showComputerGeneratedNote).toBe(false);
    expect(renderVoucherPdfBuffer(withoutIrn).toString("latin1")).not.toContain(
      "electronically generated",
    );

    const withIrnAndSig = buildVoucherDocumentViewModel({
      voucher: {
        id: "v-sig-2",
        voucherType: "sales",
        voucherNumber: "INV/26-27/0005",
        date: "2026-05-12",
        status: "posted",
        totalAmount: "118.00",
      },
      lines: [
        {
          id: "p",
          accountId: "acc-cust",
          debit: "118.00",
          credit: "0.00",
          isParty: true,
        },
      ],
      stockLines: [],
      accounts: [{ id: "acc-cust", name: "Sharma Agencies", isParty: true }],
      stockItems: [],
      company: {
        ...baseCompany,
        signatoryImageUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
      eInvoice: {
        status: "generated",
        irn: "a".repeat(64),
        qrPayload: "SIGNED_QR",
      },
    });

    expect(withIrnAndSig.showSignatoryImage).toBe(true);
    expect(withIrnAndSig.showComputerGeneratedNote).toBe(true);
  });
});
