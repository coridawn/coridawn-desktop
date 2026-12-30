import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeErpMigrationBatch,
  verifyErpBatchParity,
} from "../importers/erp-normalizer";
import {
  buildMetaAdsExpenseDraft,
  parseMetaCommerceOrderWebhook,
} from "../meta/commerce";
import {
  buildChatApprovalCard,
  verifyGenericCallbackSignature,
  verifySharedSecretToken,
  verifySlackActionSignature,
} from "../chat/approvals";
import { extractVendorBillEmailDrafts } from "../workspace/email-intake";
import {
  mapShipmentToEwayBillDraft,
  normalizeMarketplaceSettlement,
} from "../commerce/settlements";
import {
  computeWebhookBackoffSeconds,
  signOutboundWebhook,
  verifyOutboundWebhookSignature,
} from "../webhooks/outbound";

describe("P9-02 Multi-ERP migration normalizers", () => {
  it("normalizes BUSY CSV exports and verifies exact parity", () => {
    const batch = normalizeErpMigrationBatch({
      source: "busy",
      parties: [
        "Account Name,GSTIN,Op. Bal.",
        "Shree Traders,27SYNTH0000A1Z5,12500.50",
        "Vendor One,27SYNTH0000B1Z4,-4500.25",
      ].join("\n"),
      items: [
        "Item Name,Item Code,HSN Code,Op. Qty.,Op. Amt.",
        "Cement Bag,CEM-50,2523,10,3500.00",
      ].join("\n"),
      vouchers: [
        "Vch Type,Vch No,Vch Date,Debit,Credit",
        "Sales,S-001,2026-04-01,1180.00,1180.00",
      ].join("\n"),
    });

    expect(batch.parties).toHaveLength(2);
    expect(batch.parties[0]?.balanceSide).toBe("Dr");
    expect(batch.parties[1]).toMatchObject({
      openingBalance: "4500.25",
      balanceSide: "Cr",
    });
    expect(batch.totals).toEqual({
      totalDebit: "1180.00",
      totalCredit: "1180.00",
      totalStockValue: "3500.00",
    });

    const parity = verifyErpBatchParity(batch, batch.totals);
    expect(parity.isParityMatched).toBe(true);
  });

  it("normalizes Vyapaar, Marg, and Zoho Books JSON exports", () => {
    const vyapaar = normalizeErpMigrationBatch({
      source: "vyapaar",
      parties: [{ "Party Name": "Alpha Store", "Opening Balance": "1,000.50" }],
      vouchers: [
        {
          Type: "Sale",
          "Ref No": "V-1",
          Date: "2026-04-02",
          "Total Amount": "500.00",
        },
      ],
    });
    expect(vyapaar.parties[0]?.openingBalance).toBe("1000.50");
    expect(vyapaar.totals.totalDebit).toBe("500.00");

    const marg = normalizeErpMigrationBatch({
      source: "marg",
      items: [
        { Product: "Paracetamol", Code: "MED-1", OpQty: "20", OpVal: "900.00" },
      ],
    });
    expect(marg.items[0]?.openingValue).toBe("900.00");

    const zoho = normalizeErpMigrationBatch({
      source: "zoho_books",
      parties: [{ "Contact Name": "Zoho Client", opening_balance: "250.00" }],
      vouchers: [
        {
          invoice_number: "INV-9",
          invoice_date: "2026-04-03",
          total: "1180.00",
        },
      ],
    });
    expect(zoho.parties[0]?.name).toBe("Zoho Client");
    expect(zoho.vouchers[0]?.totalCredit).toBe("1180.00");
  });
});

describe("P9-04 Meta Commerce & Ads connectors", () => {
  it("parses Meta Commerce order webhook into draft Sales Order", () => {
    const drafts = parseMetaCommerceOrderWebhook({
      entry: [
        {
          changes: [
            {
              field: "commerce_orders",
              value: {
                order_id: "ORD-77",
                channel: "instagram_shop",
                buyer_name: "Priya Sharma",
                currency: "INR",
                tax_amount: "180.00",
                items: [
                  {
                    retailer_id: "SKU-1",
                    product_name: "Cotton Kurta",
                    quantity: 2,
                    price_per_unit: { amount: "500.00" },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      sourceConnector: "meta_commerce",
      entityHint: "sales_invoice",
      requiresApproval: true,
      idempotencyKey: "meta_commerce:instagram_shop:ORD-77",
      payload: {
        subtotal: "1000.00",
        taxAmount: "180.00",
        totalAmount: "1180.00",
      },
    });
  });

  it("builds Marketing Cost Centre draft expense from Meta Ads invoice", () => {
    const draft = buildMetaAdsExpenseDraft({
      invoiceId: "FB-ADS-901",
      adAccountId: "act_12345",
      billingPeriodStart: "2026-04-01",
      billingPeriodEnd: "2026-04-30",
      subtotal: "10000.00",
      taxAmount: "1800.00",
      marketingCostCentreCode: "MKT-IG",
    });

    expect(draft.requiresApproval).toBe(true);
    expect(draft.payload.totalAmount).toBe("11800.00");
    expect(draft.payload.costCentreCode).toBe("MKT-IG");
  });
});

describe("P9-05 Chat approvals & Workspace email intake", () => {
  const cardInput = {
    approvalId: "appr-1",
    companyName: "Bharat Foods Pvt Ltd",
    documentType: "Purchase Order",
    documentNumber: "PO-2026-10",
    partyName: "GrainCo",
    amount: "75000.00",
    requestedBy: "Asha",
    summary: "Raw wheat replenishment",
    reviewUrl: "https://app.coridawn.com/approvals/appr-1",
  };

  it("builds approval cards for Slack, Teams, Telegram, and Discord", () => {
    expect(buildChatApprovalCard("slack", cardInput)).toHaveProperty("blocks");
    expect(buildChatApprovalCard("teams", cardInput)).toMatchObject({
      type: "AdaptiveCard",
    });
    expect(buildChatApprovalCard("telegram", cardInput)).toHaveProperty(
      "reply_markup",
    );
    expect(buildChatApprovalCard("discord", cardInput)).toHaveProperty(
      "embeds",
    );
  });

  it("verifies Slack v0, Telegram secret, and generic HMAC signatures", () => {
    const rawBody = "payload=%7B%7D";
    const ts = "1700000000";
    const secret = "slack-secret";
    const sig =
      "v0=" +
      createHmac("sha256", secret).update(`v0:${ts}:${rawBody}`).digest("hex");

    expect(
      verifySlackActionSignature({
        rawBody,
        timestampHeader: ts,
        signatureHeader: sig,
        signingSecret: secret,
        nowEpochSeconds: 1700000100,
      }),
    ).toBe(true);

    // Expired replay window must fail closed
    expect(
      verifySlackActionSignature({
        rawBody,
        timestampHeader: ts,
        signatureHeader: sig,
        signingSecret: secret,
        nowEpochSeconds: 1700000900,
      }),
    ).toBe(false);

    expect(verifySharedSecretToken("tok", "tok")).toBe(true);
    expect(verifySharedSecretToken("tok", "other")).toBe(false);

    const genericSig =
      "sha256=" + createHmac("sha256", "k").update("hello").digest("hex");
    expect(verifyGenericCallbackSignature("hello", genericSig, "k")).toBe(true);
    expect(verifyGenericCallbackSignature("hello!", genericSig, "k")).toBe(
      false,
    );
  });

  it("extracts only PDF/image vendor-bill attachments from Gmail/Outlook emails", () => {
    const drafts = extractVendorBillEmailDrafts({
      provider: "gmail",
      messageId: "msg-1",
      mailboxAddress: "bills@coridawn.test",
      fromAddress: "vendor@supplier.test",
      subject: "March Invoice",
      receivedAtIso: "2026-04-05T10:00:00.000Z",
      attachments: [
        {
          attachmentId: "att-1",
          filename: "inv.pdf",
          mimeType: "application/pdf",
          sizeBytes: 12040,
        },
        {
          attachmentId: "att-2",
          filename: "virus.exe",
          mimeType: "application/octet-stream",
          sizeBytes: 500,
        },
      ],
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      sourceConnector: "google_workspace",
      entityHint: "purchase_invoice",
      requiresApproval: true,
      idempotencyKey: "gmail:bills@coridawn.test:msg-1:att-1",
    });
  });
});

describe("P9-06 Commerce settlements, logistics & outbound webhooks", () => {
  it("computes exact Decimal.js marketplace settlement with TCS and fees", () => {
    const out = normalizeMarketplaceSettlement({
      marketplace: "ondc",
      orderId: "ONDC-100",
      grossAmount: "1000.00",
      discountAmount: "100.00",
      shippingAmount: "50.00",
      taxAmount: "171.00",
      marketplaceFee: "40.00",
      paymentGatewayFee: "15.50",
      tcsRatePercent: "1.00",
    });

    expect(out.netSalesBeforeTax).toBe("950.00");
    expect(out.totalCustomerCharge).toBe("1121.00");
    expect(out.totalFees).toBe("55.50");
    expect(out.tcsAmount).toBe("9.50");
    expect(out.netPayoutExpected).toBe("1056.00");
    expect(out.requiresApproval).toBe(true);
  });

  it("maps Shiprocket shipment to draft e-Way Bill payload", () => {
    const draft = mapShipmentToEwayBillDraft({
      carrier: "shiprocket",
      shipmentId: "SR-9",
      awbNumber: "AWB123456",
      documentNumber: "INV-2026-9",
      documentDateIso: "2026-04-06",
      transporterName: "Delhivery Surface",
      fromPincode: "400001",
      toPincode: "110001",
      distanceKm: 1410,
      totalInvoiceValue: "55000.00",
    });

    expect(draft.fromPincode).toBe(400001);
    expect(draft.toPincode).toBe(110001);
    expect(draft.totInvValue).toBe("55000.00");
    expect(draft.sourceCarrier).toBe("shiprocket");
  });

  it("signs/verifies outbound webhooks with replay protection and computes capped backoff", () => {
    const rawBody = JSON.stringify({ event: "voucher.draft_created" });
    const headers = signOutboundWebhook({
      rawBody,
      secret: "whsec_test",
      deliveryId: "deliv-1",
      timestampEpochSeconds: 1700000000,
    });

    expect(
      verifyOutboundWebhookSignature({
        rawBody,
        timestampHeader: headers["x-coridawn-timestamp"],
        signatureHeader: headers["x-coridawn-signature"],
        secret: "whsec_test",
        nowEpochSeconds: 1700000120,
      }),
    ).toBe(true);

    expect(
      verifyOutboundWebhookSignature({
        rawBody,
        timestampHeader: headers["x-coridawn-timestamp"],
        signatureHeader: headers["x-coridawn-signature"],
        secret: "whsec_test",
        nowEpochSeconds: 1700000600,
      }),
    ).toBe(false);

    expect(computeWebhookBackoffSeconds(1)).toBe(10);
    expect(computeWebhookBackoffSeconds(2)).toBe(20);
    expect(computeWebhookBackoffSeconds(10)).toBe(3600);
  });
});
