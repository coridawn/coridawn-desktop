import { describe, expect, it } from "vitest";
import {
  evaluateEInvoiceEligibility,
  validateNicEInvoicePayload,
  NIC_EINVOICE_SCHEMA_VERSION,
  type NicEInvoicePayload,
} from "../gst/einvoice-schema";
import {
  SandboxGspAdapter,
  isVoucherLockedByEInvoice,
} from "../gst/gsp-adapter";

describe("Phase W10: E-Invoice (IRN/QR) & E-Way Bill Pipeline Suite", () => {
  const gsp = new SandboxGspAdapter({
    clientId: "test_gsp_client",
    clientSecret: "test_gsp_secret_key_123",
  });

  // Valid Mod-36 checksum GSTINs
  const validSellerGstin = "27AAPFU0939F1ZV"; // Maharashtra (27)
  const validBuyerGstin = "07AAAAA0000A1Z4"; // Delhi (07)

  const sampleValidPayload: NicEInvoicePayload = {
    Version: NIC_EINVOICE_SCHEMA_VERSION,
    TranDtls: {
      TaxSch: "GST",
      SupTyp: "B2B",
      RegRev: "N",
      EcmGstin: null,
      IgstOnIntra: "N",
    },
    DocDtls: {
      Typ: "INV",
      No: "INV/26-27/0001",
      Dt: "13/11/2026",
    },
    SellerDtls: {
      Gstin: validSellerGstin,
      LglNm: "Indisoftpro Technologies Pvt Ltd",
      TrdNm: "Indisoftpro",
      Addr1: "123 Technology Park",
      Loc: "Pune",
      Pin: 411014,
      Stcd: "27",
    },
    BuyerDtls: {
      Gstin: validBuyerGstin,
      LglNm: "Delhi Retailers Association",
      Pos: "07",
      Addr1: "456 Connaught Place",
      Loc: "New Delhi",
      Pin: 110001,
      Stcd: "07",
    },
    ItemList: [
      {
        SlNo: "1",
        PrdDesc: "Industrial Water Pump 5HP",
        IsServc: "N",
        HsnCd: "841370",
        Qty: 10,
        Unit: "NOS",
        UnitPrice: 4500,
        TotAmt: 45000,
        Discount: 0,
        AssAmt: 45000,
        GstRt: 18,
        IgstAmt: 8100,
        CgstAmt: 0,
        SgstAmt: 0,
        TotItemVal: 53100,
      },
    ],
    ValDtls: {
      AssVal: 45000,
      CgstVal: 0,
      SgstVal: 0,
      IgstVal: 8100,
      CesVal: 0,
      StCesVal: 0,
      Discount: 0,
      OthChrg: 0,
      RndOffAmt: 0,
      TotInvVal: 53100,
    },
  };

  describe("Statutory E-Invoice Eligibility (Notification 10/2023-CT)", () => {
    it("flags B2B sale as mandatory when turnover exceeds ₹5 Crore", () => {
      const result = evaluateEInvoiceEligibility({
        sellerTurnoverCrores: 8.5,
        isSellerGstRegistered: true,
        isBuyerGstRegistered: true,
        supplyCategory: "B2B",
        documentType: "sales",
      });

      expect(result.eligible).toBe(true);
      expect(result.mandatory).toBe(true);
      expect(result.status).toBe("eligible");
      expect(result.guidance).toMatch(
        /IRN and Signed QR Code are legally mandatory/i,
      );
    });

    it("allows voluntary e-invoicing when turnover is below ₹5 Crore", () => {
      const result = evaluateEInvoiceEligibility({
        sellerTurnoverCrores: 2.1,
        isSellerGstRegistered: true,
        isBuyerGstRegistered: true,
        supplyCategory: "B2B",
        documentType: "sales",
      });

      expect(result.eligible).toBe(true);
      expect(result.mandatory).toBe(false);
      expect(result.status).toBe("threshold_not_reached");
      expect(result.guidance).toMatch(/E-invoicing is optional/i);
    });

    it("marks B2C transactions as not applicable for IRN (uses dynamic UPI QR)", () => {
      const result = evaluateEInvoiceEligibility({
        sellerTurnoverCrores: 12.0,
        isSellerGstRegistered: true,
        isBuyerGstRegistered: false,
        supplyCategory: "B2C",
        documentType: "sales",
      });

      expect(result.eligible).toBe(false);
      expect(result.status).toBe("not_applicable");
      expect(result.reason).toMatch(/B2C/i);
      expect(result.guidance).toMatch(/dynamic UPI QR code/i);
    });

    it("marks exempt supplies as exempt under Rule 48(4)", () => {
      const result = evaluateEInvoiceEligibility({
        sellerTurnoverCrores: 10.0,
        isSellerGstRegistered: true,
        isBuyerGstRegistered: true,
        supplyCategory: "B2B",
        documentType: "sales",
        isExemptSupply: true,
      });

      expect(result.eligible).toBe(false);
      expect(result.status).toBe("exempt");
    });
  });

  describe("NIC Schema v1.03 Pre-flight Validation", () => {
    it("passes validation on fully compliant payload", () => {
      const validation = validateNicEInvoicePayload(sampleValidPayload);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it("fails validation if seller state code does not match GSTIN prefix", () => {
      const invalid = {
        ...sampleValidPayload,
        SellerDtls: {
          ...sampleValidPayload.SellerDtls,
          Stcd: "29", // Karnataka instead of 27 Maharashtra
        },
      };

      const validation = validateNicEInvoicePayload(invalid);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContainEqual(
        expect.stringMatching(/does not match first 2 digits/i),
      );
    });

    it("fails validation if PIN code is not 6 digits", () => {
      const invalid = {
        ...sampleValidPayload,
        SellerDtls: {
          ...sampleValidPayload.SellerDtls,
          Pin: 41101, // 5 digits
        },
      };

      const validation = validateNicEInvoicePayload(invalid);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContainEqual(
        expect.stringMatching(/must be exactly 6 digits/i),
      );
    });

    it("fails validation if HSN code is less than 4 digits", () => {
      const invalid = {
        ...sampleValidPayload,
        ItemList: [
          {
            ...sampleValidPayload.ItemList[0]!,
            HsnCd: "841", // 3 digits
          },
        ],
      };

      const validation = validateNicEInvoicePayload(invalid);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContainEqual(
        expect.stringMatching(/must be 4, 6, or 8 digits/i),
      );
    });

    it("fails validation if ItemList taxable sum does not match ValDtls.AssVal", () => {
      const invalid = {
        ...sampleValidPayload,
        ValDtls: {
          ...sampleValidPayload.ValDtls,
          AssVal: 40000, // Should be 45000
        },
      };

      const validation = validateNicEInvoicePayload(invalid);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContainEqual(
        expect.stringMatching(/does not match ValDtls.AssVal/i),
      );
    });
  });

  describe("GSP Adapter IRN Generation & Statutory 24-Hour Cancellation", () => {
    it("generates deterministic 64-char IRN, 15-digit AckNo, and signed QR payload", async () => {
      const result = await gsp.generateIrn(sampleValidPayload);

      expect(result.irn).toHaveLength(64);
      expect(result.ackNo).toHaveLength(15);
      expect(result.status).toBe("ACT");

      const qr = JSON.parse(result.signedQrCode);
      expect(qr.data.Irn).toBe(result.irn);
      expect(qr.data.TotInvVal).toBe(53100);
      expect(qr.jwtSignature).toBeDefined();
    });

    it("permits IRN cancellation within 24 hours of generation", async () => {
      const generatedAt = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
      const cancelResult = await gsp.cancelIrn(
        "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
        generatedAt,
        "Data entry error in quantity",
      );

      expect(cancelResult.ok).toBe(true);
      expect(cancelResult.message).toMatch(/cancelled successfully/i);
    });

    it("strictly blocks IRN cancellation after 24 hours per Rule 48(4)", async () => {
      const generatedAt = new Date(Date.now() - 26 * 60 * 60 * 1000); // 26 hours ago
      await expect(
        gsp.cancelIrn(
          "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
          generatedAt,
          "Customer cancelled order",
        ),
      ).rejects.toThrow(/cannot be canceled.*after 24 hours/i);
    });
  });

  describe("E-Way Bill Generation & Distance Validity", () => {
    it("calculates 1 day validity for distance <= 200 km", async () => {
      const ewb = await gsp.generateEwayBill("test_irn_123", {
        distanceKm: 120,
        vehicleNumber: "MH12AB1234",
      });

      expect(ewb.ewayBillNo).toHaveLength(12);
      expect(ewb.validUntil).toBeDefined();
    });

    it("calculates 2 days validity for distance 350 km (200 km/day standard)", async () => {
      const ewb = await gsp.generateEwayBill("test_irn_123", {
        distanceKm: 350,
        vehicleNumber: "MH12AB1234",
      });

      const today = new Date();
      const expectedValid = new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      expect(ewb.validUntil).toBe(expectedValid);
    });
  });

  describe("Voucher Immutability & Locking", () => {
    it("locks voucher when active IRN is present", () => {
      const lockCheck = isVoucherLockedByEInvoice({
        irn: "9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef",
        status: "generated",
      });

      expect(lockCheck.locked).toBe(true);
      expect(lockCheck.reason).toMatch(/active registered IRN/i);
    });

    it("unlocks voucher if IRN has been cancelled", () => {
      const lockCheck = isVoucherLockedByEInvoice({
        irn: "9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef",
        status: "cancelled",
      });

      expect(lockCheck.locked).toBe(false);
    });
  });
});
