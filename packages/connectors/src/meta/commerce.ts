import Decimal from "decimal.js";
import { z } from "zod";
import {
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
} from "./signature";
import { decimalStringSchema, type StagedDraftEnvelope } from "../types";

export { verifyMetaWebhookChallenge, verifyMetaWebhookSignature };

const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

function formatDecimal2(value: InstanceType<typeof MoneyDecimal>): string {
  const s = value.toDecimalPlaces(2).toString();
  const [intPart, fracPart = ""] = s.split(".");
  return `${intPart}.${fracPart.padEnd(2, "0")}`;
}

export interface MetaCommerceOrderLine {
  sku?: string;
  name: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
}

export interface MetaCommerceOrderDraftPayload {
  orderId: string;
  channel: "facebook_shop" | "instagram_shop" | "messenger";
  buyerName?: string;
  currency: string;
  subtotal: string;
  taxAmount: string;
  totalAmount: string;
  lines: MetaCommerceOrderLine[];
}

const metaOrderLineSchema = z.object({
  retailer_id: z.string().optional(),
  product_name: z.string().min(1),
  quantity: z.union([z.string(), z.number()]),
  price_per_unit: z.object({ amount: decimalStringSchema }),
});

const metaOrderWebhookSchema = z.object({
  entry: z.array(
    z.object({
      id: z.string().optional(),
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            order_id: z.string().min(1),
            channel: z
              .enum(["facebook_shop", "instagram_shop", "messenger"])
              .default("instagram_shop"),
            buyer_name: z.string().optional(),
            currency: z.string().default("INR"),
            tax_amount: decimalStringSchema.default("0.00"),
            items: z.array(metaOrderLineSchema).default([]),
          }),
        }),
      ),
    }),
  ),
});

/**
 * Parses Facebook/Instagram Shop & Messenger commerce order webhooks into
 * strictly draft-only Sales Order envelopes.
 */
export function parseMetaCommerceOrderWebhook(
  rawPayload: unknown,
  receivedAt = new Date().toISOString(),
): StagedDraftEnvelope<MetaCommerceOrderDraftPayload>[] {
  const parsed = metaOrderWebhookSchema.safeParse(rawPayload);
  if (!parsed.success) return [];

  const drafts: StagedDraftEnvelope<MetaCommerceOrderDraftPayload>[] = [];
  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== "commerce_orders") continue;
      const v = change.value;

      let subtotal = new MoneyDecimal(0);
      const lines: MetaCommerceOrderLine[] = v.items.map((item) => {
        const qty = new MoneyDecimal(String(item.quantity));
        const unit = new MoneyDecimal(item.price_per_unit.amount);
        const lineTotal = qty.times(unit);
        subtotal = subtotal.plus(lineTotal);
        return {
          ...(item.retailer_id ? { sku: item.retailer_id } : {}),
          name: item.product_name,
          quantity: qty.toString(),
          unitPrice: formatDecimal2(unit),
          lineTotal: formatDecimal2(lineTotal),
        };
      });

      const tax = new MoneyDecimal(v.tax_amount);
      const total = subtotal.plus(tax);

      drafts.push({
        sourceConnector: "meta_commerce",
        externalEventId: v.order_id,
        entityHint: "sales_invoice",
        idempotencyKey: `meta_commerce:${v.channel}:${v.order_id}`,
        requiresApproval: true,
        receivedAt,
        warnings: [],
        payload: {
          orderId: v.order_id,
          channel: v.channel,
          ...(v.buyer_name ? { buyerName: v.buyer_name } : {}),
          currency: v.currency,
          subtotal: formatDecimal2(subtotal),
          taxAmount: formatDecimal2(tax),
          totalAmount: formatDecimal2(total),
          lines,
        },
      });
    }
  }

  return drafts;
}

const metaAdsInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  adAccountId: z.string().min(1),
  billingPeriodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  billingPeriodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().default("INR"),
  subtotal: decimalStringSchema,
  taxAmount: decimalStringSchema.default("0.00"),
  marketingCostCentreCode: z.string().trim().min(1).default("MKT-DEFAULT"),
  pdfUrl: z.string().url().optional(),
});

export type MetaAdsInvoiceInput = z.input<typeof metaAdsInvoiceSchema>;

export interface MetaAdsExpenseDraftPayload {
  invoiceId: string;
  adAccountId: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  currency: string;
  subtotal: string;
  taxAmount: string;
  totalAmount: string;
  costCentreCode: string;
  expenseCategory: "marketing_ads";
  pdfUrl?: string;
}

/**
 * Normalizes a Meta Ads billing invoice into a draft expense envelope tagged
 * to a Marketing Cost Centre (`requiresApproval: true`).
 */
export function buildMetaAdsExpenseDraft(
  rawInput: MetaAdsInvoiceInput,
  receivedAt = new Date().toISOString(),
): StagedDraftEnvelope<MetaAdsExpenseDraftPayload> {
  const input = metaAdsInvoiceSchema.parse(rawInput);
  const subtotal = new MoneyDecimal(input.subtotal);
  const tax = new MoneyDecimal(input.taxAmount);
  const total = subtotal.plus(tax);

  return {
    sourceConnector: "meta_commerce",
    externalEventId: input.invoiceId,
    entityHint: "purchase_invoice",
    idempotencyKey: `meta_ads:${input.adAccountId}:${input.invoiceId}`,
    requiresApproval: true,
    receivedAt,
    warnings: [],
    payload: {
      invoiceId: input.invoiceId,
      adAccountId: input.adAccountId,
      billingPeriodStart: input.billingPeriodStart,
      billingPeriodEnd: input.billingPeriodEnd,
      currency: input.currency,
      subtotal: formatDecimal2(subtotal),
      taxAmount: formatDecimal2(tax),
      totalAmount: formatDecimal2(total),
      costCentreCode: input.marketingCostCentreCode,
      expenseCategory: "marketing_ads",
      ...(input.pdfUrl ? { pdfUrl: input.pdfUrl } : {}),
    },
  };
}
