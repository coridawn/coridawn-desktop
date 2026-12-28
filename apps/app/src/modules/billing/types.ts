import {
  PLAN_BY_ID,
  PLAN_CATALOG,
  type PlanCatalogEntry,
  type PlanFeatureLine,
  type PlanId,
} from "@coridawn/config/plans";

export type BillingInterval = "monthly" | "yearly";

export type PlanFeature = PlanFeatureLine;
export type PlanDefinition = PlanCatalogEntry;
export type { PlanId };

export { PLAN_BY_ID };
export const BILLING_PLANS: PlanDefinition[] = PLAN_CATALOG;

export interface BillingSummary {
  planName: string;
  planDisplayName: string;
  status: string;
  isReadOnly: boolean;
  isWriteBlocked: boolean;
  isTrial: boolean;
  isDemo?: boolean;
  trialDaysLeft: number;
  setupDaysLeft: number;
}
