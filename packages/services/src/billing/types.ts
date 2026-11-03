export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "expired";

export type BillingInterval = "monthly" | "yearly";

export type PaymentMethodType = "upi" | "card" | "netbanking";

export interface PlanInfo {
  id: string;
  name: string;
  displayName: string;
  monthlyAmount: string;
  yearlyAmount: string;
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
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cashfreeSubscriptionId: string | null;
  cashfreeCustomerId: string | null;
  graceEndsAt: string | null;
  trialDaysLeft: number;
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
  returnUrl: string;
}

export interface CheckoutSessionOutput {
  ok: boolean;
  subscriptionId: string;
  authSessionId?: string;
  paymentUrl?: string;
  status: SubscriptionStatus;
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
  createdAt: string;
}

export interface CompanyEntitlements {
  planName: string;
  status: SubscriptionStatus;
  isReadOnly: boolean;
  features: Record<string, boolean>;
  limits: Record<string, number>;
}
