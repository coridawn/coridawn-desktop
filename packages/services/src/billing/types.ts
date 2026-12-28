import type { PlanFeatureKey, PlanId } from "@coridawn/config/plans";

export type SubscriptionStatus =
  | "setup"
  | "trialing"
  | "active"
  | "paused"
  | "past_due"
  | "locked"
  | "canceled"
  | "cancelled"
  | "expired";

export type BillingInterval = "monthly" | "yearly";

export type PaymentMethodType = "upi" | "card" | "netbanking";

export interface PlanInfo {
  id: string;
  name: string;
  displayName: string;
  monthlyAmount: string;
  yearlyAmount: string;
  promoAmount?: string;
  features: Array<{ key: string; enabled: boolean }>;
  limits: Record<string, string>;
}

export interface SubscriptionRecord {
  id: string;
  companyId: string;
  planId: string;
  planName: string;
  planDisplayName: string;
  interval: BillingInterval;
  status: SubscriptionStatus;
  setupEndsAt: string | null;
  setupDaysLeft: number;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  lockedAt: string | null;
  promoApplied: boolean;
  promoPlanName: string | null;
  cashfreeSubscriptionId: string | null;
  cashfreeCustomerId: string | null;
  graceEndsAt: string | null;
  trialDaysLeft: number;
  isDemo?: boolean;
  hasMandate?: boolean;
}

export interface CheckoutSessionInput {
  companyId: string;
  userId: string;
  userEmail?: string;
  userPhone?: string;
  planName: string;
  interval: BillingInterval;
  paymentMethod: PaymentMethodType;
  upiId?: string;
  cardLast4?: string;
  cardBrand?: string;
  paymentFingerprint?: string;
  gstin?: string | null;
  usePromo?: boolean;
  strictPromo?: boolean;
  returnUrl: string;
}

export interface CheckoutSessionOutput {
  ok: boolean;
  subscriptionId: string;
  authSessionId?: string;
  paymentUrl?: string;
  providerMode?: "mock" | "cashfree";
  providerEnv?: "sandbox" | "production";
  status: SubscriptionStatus;
  promoApplied?: boolean;
  promoRejectedReason?: string;
  chargedAmount?: string;
  invoiceNumber?: string;
  message: string;
}

export interface BillingInvoiceRecord {
  id: string;
  companyId: string;
  invoiceNumber: string;
  amount: string;
  taxAmount: string;
  status: "paid" | "open" | "void";
  paidAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  promoApplied?: boolean;
  planName?: string | null;
  paymentMethod?: string | null;
  createdAt: string;
}

export interface CompanyEntitlements {
  planName: PlanId | string;
  planDisplayName: string;
  status: SubscriptionStatus;
  isReadOnly: boolean;
  isWriteBlocked: boolean;
  isTrial: boolean;
  isDemo?: boolean;
  trialDaysLeft: number;
  setupDaysLeft: number;
  promoApplied: boolean;
  freeCaSeats: number;
  maxUsers: number;
  maxCompanies: number;
  features: Record<PlanFeatureKey | string, boolean>;
  limits: Record<string, number>;
}
