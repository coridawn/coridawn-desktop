import Decimal from "decimal.js";
import { z } from "zod";
import { decimalStringSchema } from "../types";

const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

function formatDecimal2(value: InstanceType<typeof MoneyDecimal>): string {
  const s = value.toDecimalPlaces(2).toString();
  const [intPart, fracPart = ""] = s.split(".");
  return `${intPart}.${fracPart.padEnd(2, "0")}`;
}

export type MarketplaceKind = "shopify" | "woocommerce" | "ondc";

const settlementInputSchema = z.object({
  marketplace: z.enum(["shopify", "woocommerce", "ondc"]),
  orderId: z.string().min(1),
  grossAmount: decimalStringSchema,
  discountAmount: decimalStringSchema.default("0.00"),
  shippingAmount: decimalStringSchema.default("0.00"),
  taxAmount: decimalStringSchema.default("0.00"),
  marketplaceFee: decimalStringSchema.default("0.00"),
  paymentGatewayFee: decimalStringSchema.default("0.00"),
  tcsRatePercent: decimalStringSchema.default("0.00"),
  tcsAmountOverride: decimalStringSchema.optional(),
});

export type MarketplaceSettlementInput = z.input<typeof settlementInputSchema>;

export interface NormalizedMarketplaceSettlement {
  marketplace: MarketplaceKind;
  orderId: string;
  idempotencyKey: string;
  grossAmount: string;
  netSalesBeforeTax: string;
  taxAmount: string;
  totalCustomerCharge: string;
  totalFees: string;
  tcsAmount: string;
  netPayoutExpected: string;
  requiresApproval: true;
}

/**
 * Exact Decimal.js normalizer for Shopify, WooCommerce, and ONDC orders +
 * marketplace fee / TCS settlement reconciliation drafts.
 * Note: `tcsRatePercent` is caller-supplied/configurable (never hardcoded statutory law).
 */
export function normalizeMarketplaceSettlement(
  rawInput: MarketplaceSettlementInput,
): NormalizedMarketplaceSettlement {
  const input = settlementInputSchema.parse(rawInput);

  const gross = new MoneyDecimal(input.grossAmount);
  const discount = new MoneyDecimal(input.discountAmount);
  const shipping = new MoneyDecimal(input.shippingAmount);
  const tax = new MoneyDecimal(input.taxAmount);
  const mpFee = new MoneyDecimal(input.marketplaceFee);
  const pgFee = new MoneyDecimal(input.paymentGatewayFee);

  const netSales = gross.minus(discount).plus(shipping);
  const totalCharge = netSales.plus(tax);
  const totalFees = mpFee.plus(pgFee);

  const tcs =
    input.tcsAmountOverride !== undefined
      ? new MoneyDecimal(input.tcsAmountOverride)
      : netSales.times(new MoneyDecimal(input.tcsRatePercent)).dividedBy(100);

  const netPayout = totalCharge.minus(totalFees).minus(tcs);

  return {
    marketplace: input.marketplace,
    orderId: input.orderId,
    idempotencyKey: `commerce:${input.marketplace}:${input.orderId}`,
    grossAmount: formatDecimal2(gross),
    netSalesBeforeTax: formatDecimal2(netSales),
    taxAmount: formatDecimal2(tax),
    totalCustomerCharge: formatDecimal2(totalCharge),
    totalFees: formatDecimal2(totalFees),
    tcsAmount: formatDecimal2(tcs),
    netPayoutExpected: formatDecimal2(netPayout),
    requiresApproval: true,
  };
}

const shipmentInputSchema = z.object({
  carrier: z.enum(["shiprocket", "delhivery"]),
  shipmentId: z.string().min(1),
  awbNumber: z.string().min(1),
  documentNumber: z.string().min(1),
  documentDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  transporterName: z.string().min(1),
  transporterId: z.string().optional(),
  vehicleNumber: z.string().optional(),
  fromPincode: z.string().regex(/^\d{6}$/),
  toPincode: z.string().regex(/^\d{6}$/),
  distanceKm: z.number().int().positive().optional(),
  totalInvoiceValue: decimalStringSchema,
});

export type ShipmentToEwayBillInput = z.input<typeof shipmentInputSchema>;

export interface EwayBillDraftPayload {
  supplyType: "O";
  docType: "INV";
  docNo: string;
  docDate: string;
  transporterName: string;
  transporterId?: string;
  vehicleNo?: string;
  fromPincode: number;
  toPincode: number;
  transDistance?: number;
  totInvValue: string;
  sourceCarrier: "shiprocket" | "delhivery";
  sourceAwb: string;
  sourceShipmentId: string;
}

/**
 * Maps Shiprocket/Delhivery shipment metadata into a draft e-Way Bill payload
 * (Part-A / Part-B prefill; never submits directly to NIC without review).
 */
export function mapShipmentToEwayBillDraft(
  rawInput: ShipmentToEwayBillInput,
): EwayBillDraftPayload {
  const s = shipmentInputSchema.parse(rawInput);
  return {
    supplyType: "O",
    docType: "INV",
    docNo: s.documentNumber,
    docDate: s.documentDateIso,
    transporterName: s.transporterName,
    ...(s.transporterId ? { transporterId: s.transporterId } : {}),
    ...(s.vehicleNumber ? { vehicleNo: s.vehicleNumber } : {}),
    fromPincode: Number.parseInt(s.fromPincode, 10),
    toPincode: Number.parseInt(s.toPincode, 10),
    ...(s.distanceKm ? { transDistance: s.distanceKm } : {}),
    totInvValue: formatDecimal2(new MoneyDecimal(s.totalInvoiceValue)),
    sourceCarrier: s.carrier,
    sourceAwb: s.awbNumber,
    sourceShipmentId: s.shipmentId,
  };
}
