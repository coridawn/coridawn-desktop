import { describe, expect, it } from "vitest";
import {
  DEFAULT_ERP_ADAPTIVE_ACTIONS,
  rankAdaptiveActions,
  resolveBarcodeOrQr,
  validateGs1CheckDigit,
  validateGstinBasic,
} from "../capture/barcode-qr-resolver";

// Valid synthetic GSTIN (checksum verified by Mod-36 formula)
function makeValidGstin(prefix14: string): string {
  const charset = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const cp = charset.indexOf(prefix14[i]!);
    const prod = cp * factor;
    sum += Math.floor(prod / 36) + (prod % 36);
    factor = factor === 1 ? 2 : 1;
  }
  const check = charset[(36 - (sum % 36)) % 36]!;
  return prefix14 + check;
}

describe("P7-01 Barcode/QR Resolver (Tier 0, ₹0 LLM)", () => {
  const sellerGstin = makeValidGstin("27AABCU9603R1Z");
  const buyerGstin = makeValidGstin("29AABCS1429B1Z");

  it("validates GSTIN Mod-36 checksums accurately", () => {
    const ok = validateGstinBasic(sellerGstin);
    expect(ok.formatValid).toBe(true);
    expect(ok.checksumValid).toBe(true);
    expect(ok.stateCode).toBe("27");

    const badChar = sellerGstin.endsWith("0") ? "1" : "0";
    const bad = validateGstinBasic(sellerGstin.slice(0, 14) + badChar);
    expect(bad.formatValid).toBe(true);
    expect(bad.checksumValid).toBe(false);
  });

  it("parses JSON GST e-Invoice QR at Tier 0 with ₹0 LLM cost", () => {
    const qr = JSON.stringify({
      SellerGstin: sellerGstin,
      BuyerGstin: buyerGstin,
      DocNo: "INV/2026-27/042",
      DocTyp: "INV",
      DocDt: "15/12/2026",
      TotInvVal: 11800.5,
      ItemCnt: 2,
      MainHsnCode: "8413",
      Irn: "a1b2c3d4e5f6",
    });

    const res = resolveBarcodeOrQr(qr);
    expect(res.kind).toBe("gst_qr");
    expect(res.tier).toBe(0);
    expect(res.llmCostInr).toBe("0.00");
    expect(res.requiresApproval).toBe(true);
    expect(res.gstQr?.sellerGstin).toBe(sellerGstin);
    expect(res.gstQr?.sellerGstinValid).toBe(true);
    expect(res.gstQr?.buyerGstinValid).toBe(true);
    expect(res.gstQr?.totalInvoiceValue).toBe("11800.50");
    expect(res.gstQr?.mainHsnCode).toBe("8413");
    expect(res.warnings).toHaveLength(0);
  });

  it("parses unverified JWT GST QR payload and warns signature not checked offline", () => {
    const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString(
      "base64url",
    );
    const payload = Buffer.from(
      JSON.stringify({
        data: JSON.stringify({
          SellerGstin: sellerGstin,
          DocNo: "INV-99",
          TotInvVal: "5900",
          MainHsnCode: "8471",
        }),
      }),
    ).toString("base64url");
    const jwt = `${header}.${payload}.sig`;

    const res = resolveBarcodeOrQr(jwt);
    expect(res.kind).toBe("gst_qr");
    expect(res.gstQr?.sourceFormat).toBe("jwt_unverified");
    expect(res.gstQr?.totalInvoiceValue).toBe("5900.00");
    expect(
      res.warnings.some((w) => w.includes("not cryptographically verified")),
    ).toBe(true);
  });

  it("parses pipe-delimited GST summary QR", () => {
    const res = resolveBarcodeOrQr(
      `${sellerGstin}|BILL-12|2026-12-01|2450.25|3|7308|IRN123`,
    );
    expect(res.kind).toBe("gst_qr");
    expect(res.gstQr?.sourceFormat).toBe("pipe");
    expect(res.gstQr?.docNo).toBe("BILL-12");
    expect(res.gstQr?.totalInvoiceValue).toBe("2450.25");
    expect(res.gstQr?.itemCount).toBe(3);
  });

  it("parses UPI payment QR with normalized Decimal amount", () => {
    const res = resolveBarcodeOrQr(
      "upi://pay?pa=acme@hdfcbank&pn=Acme%20Supplies&am=1499.5&cu=INR&tn=Bill%2042&tr=TXN001",
    );
    expect(res.kind).toBe("upi_qr");
    expect(res.tier).toBe(0);
    expect(res.llmCostInr).toBe("0.00");
    expect(res.upiQr?.payeeVpa).toBe("acme@hdfcbank");
    expect(res.upiQr?.payeeName).toBe("Acme Supplies");
    expect(res.upiQr?.amount).toBe("1499.50");
    expect(res.upiQr?.currency).toBe("INR");
    expect(res.upiQr?.transactionRef).toBe("TXN001");
  });

  it("validates EAN-13 and EAN-8 barcodes with check-digit verification", () => {
    expect(validateGs1CheckDigit("4006381333931")).toBe(true);
    expect(validateGs1CheckDigit("4006381333932")).toBe(false);
    expect(validateGs1CheckDigit("96385074")).toBe(true);

    const ok = resolveBarcodeOrQr("4006381333931");
    expect(ok.kind).toBe("barcode");
    expect(ok.barcode?.symbology).toBe("EAN-13");
    expect(ok.barcode?.checkDigitValid).toBe(true);

    const bad = resolveBarcodeOrQr("4006381333932");
    expect(bad.kind).toBe("barcode");
    expect(bad.barcode?.checkDigitValid).toBe(false);
    expect(bad.warnings.length).toBeGreaterThan(0);
  });

  it("resolves internal SKU codes at Tier 0", () => {
    const res = resolveBarcodeOrQr("SKU-pump_200");
    expect(res.kind).toBe("sku");
    expect(res.sku?.normalizedSku).toBe("PUMP_200");
    expect(res.tier).toBe(0);
  });

  it("handles unknown/empty scan inputs cleanly with escalation action", () => {
    expect(resolveBarcodeOrQr("   ").kind).toBe("unknown");
    const unk = resolveBarcodeOrQr("some free text note with spaces");
    expect(unk.kind).toBe("unknown");
    expect(unk.suggestedActions[0]?.actionId).toBe("escalate_smart_capture");
  });
});

describe("P7-01 Habit-Based Adaptive Action Ranker", () => {
  it("ranks role-appropriate actions higher for billing clerks, warehouse staff, and founders", () => {
    const billingTop = rankAdaptiveActions({
      role: "billing_clerk",
      contextRoute: "/vouchers",
      actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
      usageStats: [],
      limit: 2,
    });
    expect(billingTop[0]?.actionId).toBe("new_sales_invoice");

    const warehouseTop = rankAdaptiveActions({
      role: "warehouse_staff",
      contextRoute: "/inventory",
      actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
      usageStats: [],
      limit: 2,
    });
    expect(["record_grn", "scan_barcode_bill"]).toContain(
      warehouseTop[0]?.actionId,
    );

    const founderTop = rankAdaptiveActions({
      role: "founder",
      contextRoute: "/reports",
      actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
      usageStats: [],
      limit: 2,
    });
    expect(founderTop[0]?.actionId).toBe("cashflow_pulse");
  });

  it("boosts frequently and recently used actions deterministically", () => {
    const ranked = rankAdaptiveActions({
      role: "founder",
      contextRoute: "/",
      actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
      usageStats: [
        {
          actionId: "msme_due_queue",
          contextRoute: "/",
          usageCount: 25,
          hoursSinceLastUse: "1",
        },
        {
          actionId: "cashflow_pulse",
          contextRoute: "/",
          usageCount: 1,
          hoursSinceLastUse: "720",
        },
      ],
      limit: 3,
    });

    expect(ranked[0]?.actionId).toBe("msme_due_queue");
    expect(ranked[0]?.reason).toContain("Used 25x");
  });

  it("honors pinned boost deterministically", () => {
    const ranked = rankAdaptiveActions({
      role: "billing_clerk",
      contextRoute: "/vouchers",
      actions: DEFAULT_ERP_ADAPTIVE_ACTIONS,
      usageStats: [
        {
          actionId: "review_gst_reconciliation",
          contextRoute: "/vouchers",
          usageCount: 5,
          hoursSinceLastUse: "2",
          pinned: true,
        },
      ],
      limit: 1,
    });

    expect(ranked[0]?.actionId).toBe("review_gst_reconciliation");
    expect(ranked[0]?.breakdown.pinnedBoost).toBe("0.2500");
  });
});
