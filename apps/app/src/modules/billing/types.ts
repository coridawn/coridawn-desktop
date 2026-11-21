import {
  PLAN_CATALOG,
  type PlanCatalogEntry,
  type PlanFeatureLine,
  type PlanId,
} from "@indisoftpro/config/plans";

export type BillingInterval = "monthly" | "yearly";

export type PlanFeature = PlanFeatureLine;
export type PlanDefinition = PlanCatalogEntry;
export type { PlanId };

export const BILLING_PLANS: PlanDefinition[] = PLAN_CATALOG;

export interface BillingSummary {
  planName: string;
  planDisplayName: string;
  status: string;
  isReadOnly: boolean;
  isWriteBlocked: boolean;
  isTrial: boolean;
  trialDaysLeft: number;
  setupDaysLeft: number;
}
