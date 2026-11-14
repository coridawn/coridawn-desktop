import { z } from "zod";

export type PaymentEnvironment = "sandbox" | "production";

export type PaymentConnectionStatus =
  | "not_connected"
  | "test_mode"
  | "live"
  | "error";

export interface TenantPaymentConfig {
  appId: string;
  secretKey: string;
  webhookSecret?: string;
  environment: PaymentEnvironment;
  enabled: boolean;
  autoReconcile: boolean;
  minPartialAmount?: string;
}

export interface MaskedPaymentConfig {
  maskedAppId: string;
  maskedSecretKey: string;
  environment: PaymentEnvironment;
  status: PaymentConnectionStatus;
  enabled: boolean;
  autoReconcile: boolean;
  webhookUrl: string;
  lastTestedAt: string | null;
  errorMessage?: string;
}

export interface PaymentLinkInput {
  companyId: string;
  voucherId: string;
  voucherNumber: string;
  amount: string; // Decimal string (e.g. "5310.00")
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  expiresInDays?: number;
}

export interface PaymentLinkRecord {
  id: string;
  token: string;
  externalLinkId: string;
  voucherId: string;
  voucherNumber: string;
  amount: string;
  status: "open" | "paid" | "expired" | "mismatch_hold";
  paymentUrl: string;
  upiUri: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface ReconciliationResult {
  status: "settled" | "mismatch_hold" | "duplicate" | "ignored";
  voucherId: string | null;
  paymentLinkId: string;
  amountReceived: string;
  expectedAmount: string;
  tdsSuggested?: {
    section: "194C" | "194J" | "194Q";
    ratePercent: number;
    tdsAmount: string;
    grossAmount: string;
  };
  gatewayFeeSuggested?: {
    estimatedFee: string;
    estimatedGst: string;
    netAmount: string;
  };
  message: string;
}

export const tenantPaymentConfigSchema = z.object({
  appId: z.string().min(1, "App ID is required"),
  secretKey: z.string().min(1, "Secret Key is required"),
  webhookSecret: z.string().optional(),
  environment: z.enum(["sandbox", "production"]).default("sandbox"),
  enabled: z.boolean().default(true),
  autoReconcile: z.boolean().default(true),
  minPartialAmount: z.string().optional(),
});
