import { createSql } from "@indisoftpro/db";
import type { CompanyEntitlements } from "./types";
import { createBillingService } from "./service";

const pgClient = createSql();
const billing = createBillingService();

const TIER_FEATURES: Record<string, Record<string, boolean>> = {
  starter: {
    basic_accounting: true,
    gst_reports: true,
    stock_inventory: true,
    einvoice: false,
    ewaybill: false,
    reminders: false,
    ai_assistant: false,
    bank_matching: false,
    multi_godown: false,
    api_access: false,
  },
  growth: {
    basic_accounting: true,
    gst_reports: true,
    stock_inventory: true,
    einvoice: true,
    ewaybill: true,
    reminders: true,
    ai_assistant: true,
    bank_matching: false,
    multi_godown: false,
    api_access: false,
  },
  pro: {
    basic_accounting: true,
    gst_reports: true,
    stock_inventory: true,
    einvoice: true,
    ewaybill: true,
    reminders: true,
    ai_assistant: true,
    bank_matching: true,
    multi_godown: true,
    api_access: false,
  },
  enterprise: {
    basic_accounting: true,
    gst_reports: true,
    stock_inventory: true,
    einvoice: true,
    ewaybill: true,
    reminders: true,
    ai_assistant: true,
    bank_matching: true,
    multi_godown: true,
    api_access: true,
  },
};

const TIER_LIMITS: Record<string, Record<string, number>> = {
  starter: {
    max_companies: 1,
    max_users: 1,
    max_entries_per_month: 100,
    max_items: 100,
    ai_messages_per_day: 0,
    einvoice_per_month: 0,
    ewaybill_per_month: 0,
  },
  growth: {
    max_companies: 1,
    max_users: 3,
    max_entries_per_month: 1000,
    max_items: 2500,
    ai_messages_per_day: 50,
    einvoice_per_month: 100,
    ewaybill_per_month: 100,
  },
  pro: {
    max_companies: 3,
    max_users: 10,
    max_entries_per_month: 999999,
    max_items: 999999,
    ai_messages_per_day: 999999,
    einvoice_per_month: 999999,
    ewaybill_per_month: 999999,
  },
  enterprise: {
    max_companies: 999999,
    max_users: 999999,
    max_entries_per_month: 999999,
    max_items: 999999,
    ai_messages_per_day: 999999,
    einvoice_per_month: 999999,
    ewaybill_per_month: 999999,
  },
};

export async function getEntitlements(
  companyId: string,
): Promise<CompanyEntitlements> {
  const demoRows = await pgClient<{ is_demo: boolean }[]>`
    SELECT is_demo FROM company WHERE id = ${companyId}::uuid LIMIT 1
  `;
  if (demoRows[0]?.is_demo) {
    return {
      planName: "enterprise",
      status: "active",
      isReadOnly: false,
      features: TIER_FEATURES.enterprise!,
      limits: TIER_LIMITS.enterprise!,
    };
  }

  const sub = await billing.getSubscription(companyId);
  const resolvedPlan = (sub.planName || "starter").toLowerCase();
  const resolvedExpired = sub.status === "expired";

  const features = TIER_FEATURES[resolvedPlan] ?? TIER_FEATURES.starter!;
  const limits = TIER_LIMITS[resolvedPlan] ?? TIER_LIMITS.starter!;

  return {
    planName: resolvedPlan,
    status: sub.status,
    isReadOnly: resolvedExpired,
    features,
    limits,
  };
}

export async function requireFeature(
  companyId: string,
  featureKey: string,
): Promise<void> {
  const ent = await getEntitlements(companyId);
  if (ent.isReadOnly) {
    throw new Error(
      "Subscription expired. Your account is in read-only mode. Please renew to continue.",
    );
  }
  if (!ent.features[featureKey]) {
    throw new Error(
      `Feature '${featureKey}' is not included in the ${ent.planName} plan. Upgrade to unlock.`,
    );
  }
}

export async function requireWithinLimit(
  companyId: string,
  metric: string,
  currentUsage: number,
  increment = 1,
): Promise<void> {
  const ent = await getEntitlements(companyId);
  if (ent.isReadOnly) {
    throw new Error(
      "Subscription expired. Your account is in read-only mode. Please renew to continue.",
    );
  }
  const max = ent.limits[metric];
  if (max !== undefined && currentUsage + increment > max) {
    throw new Error(
      `Plan limit reached for ${metric} (${currentUsage}/${max}). Upgrade your subscription to increase limits.`,
    );
  }
}
