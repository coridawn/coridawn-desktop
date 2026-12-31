import { createSql } from "@coridawn/db";
import {
  getPlanCatalogEntry,
  isBillingFlagEnabled,
  normalizePlanId,
  type PlanId,
} from "./plans";

const pgClient = createSql();

export interface UserCompanyQuota {
  ownedCount: number;
  demoCount: number;
  maxCompanies: number;
  maxUsers: number;
  freeCaSeats: number;
  planId: PlanId;
  planLabel: string;
  canCreateCompany: boolean;
}

export async function getUserCompanyQuota(
  userId: string,
): Promise<UserCompanyQuota> {
  return pgClient.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    const companies = (await tx`
      SELECT id::text AS id, COALESCE(is_demo, false) AS is_demo, onboarding_completed_at
      FROM company
      WHERE owner_user_id = ${userId}
        AND deleted_at IS NULL
    `) as Array<{
      id: string;
      is_demo: boolean;
      onboarding_completed_at: Date | string | null;
    }>;

    const demoCount = companies.filter((c) => c.is_demo).length;
    const realCompleted = companies.filter((c) => !c.is_demo);
    const ownedCount = realCompleted.length;

    if (ownedCount === 0) {
      const starter = getPlanCatalogEntry("starter");
      return {
        ownedCount: 0,
        demoCount,
        maxCompanies: 1,
        maxUsers: starter.limits.maxUsers,
        freeCaSeats: starter.limits.freeCaSeats,
        planId: "starter",
        planLabel: "Free / Trial",
        canCreateCompany: true,
      };
    }

    let maxCompanies = 0;
    let maxUsers = 0;
    let freeCaSeats = 0;
    let bestPlanId: PlanId = "starter";
    let bestPlanLabel = "Starter";
    let hasActiveTrialOrSetup = false;

    for (const c of realCompleted) {
      await tx`SELECT set_config('app.company_id', ${c.id}, true)`;
      const subs = (await tx`
        SELECT s.status, s.promo_applied, p.name AS plan_name, p.display_name
        FROM subscription s
        JOIN plan p ON p.id = s.plan_id
        WHERE s.company_id = ${c.id}::uuid
        ORDER BY s.created_at DESC
        LIMIT 1
      `) as Array<{
        status: string;
        promo_applied: boolean;
        plan_name: string;
        display_name: string;
      }>;

      const sub = subs[0];
      if (!sub) {
        hasActiveTrialOrSetup = true;
        const pro = getPlanCatalogEntry("pro");
        if (pro.limits.maxUsers > maxUsers) {
          maxUsers = pro.limits.maxUsers;
          freeCaSeats = Math.max(freeCaSeats, pro.limits.freeCaSeats);
        }
        if (maxCompanies < 1) {
          maxCompanies = 1;
          bestPlanId = "pro";
          bestPlanLabel = "Pro Trial";
        }
        continue;
      }

      const planId = normalizePlanId(sub.plan_name);
      const planEntry = getPlanCatalogEntry(planId);
      if (sub.status === "active" || sub.status === "past_due") {
        if (planEntry.limits.maxCompanies > maxCompanies) {
          maxCompanies = planEntry.limits.maxCompanies;
          bestPlanId = planId;
          bestPlanLabel = planEntry.displayName;
        }
        maxUsers = Math.max(maxUsers, planEntry.limits.maxUsers);
        freeCaSeats = Math.max(freeCaSeats, planEntry.limits.freeCaSeats);
      } else if (sub.status === "setup" || sub.status === "trialing") {
        hasActiveTrialOrSetup = true;
        if (planEntry.limits.maxCompanies > maxCompanies) {
          maxCompanies = planEntry.limits.maxCompanies;
          bestPlanId = planId;
          bestPlanLabel = `${planEntry.displayName} Trial`;
        }
        maxUsers = Math.max(maxUsers, planEntry.limits.maxUsers);
        freeCaSeats = Math.max(freeCaSeats, planEntry.limits.freeCaSeats);
      }
    }

    if (maxCompanies === 0 && hasActiveTrialOrSetup) {
      maxCompanies = 1;
    }

    const billingEnabled = isBillingFlagEnabled();
    return {
      ownedCount,
      demoCount,
      maxCompanies,
      maxUsers: maxUsers || getPlanCatalogEntry(bestPlanId).limits.maxUsers,
      freeCaSeats:
        freeCaSeats || getPlanCatalogEntry(bestPlanId).limits.freeCaSeats,
      planId: bestPlanId,
      planLabel: bestPlanLabel,
      canCreateCompany: !billingEnabled || ownedCount < maxCompanies,
    };
  });
}

/**
 * Assert that a user is entitled to create a new company based on their active/trial plan.
 */
export async function assertEntitlement(userId: string): Promise<void> {
  if (!isBillingFlagEnabled()) {
    return;
  }

  const quota = await getUserCompanyQuota(userId);
  if (quota.ownedCount === 0) {
    return;
  }
  if (quota.maxCompanies <= 0) {
    throw new Error(
      "Your subscription is locked. Renew a plan in Billing to create a company.",
    );
  }
  if (quota.ownedCount >= quota.maxCompanies) {
    throw new Error(
      `Company limit reached. Your ${quota.planLabel} plan allows ${quota.maxCompanies} company(ies). Upgrade to Growth or higher to create more companies.`,
    );
  }
}

/**
 * Get the user's highest active/trialing plan limits and features across owned companies.
 */
export async function getUserEntitlements(
  userId: string,
): Promise<Map<string, unknown>> {
  const quota = await getUserCompanyQuota(userId);
  const out = new Map<string, unknown>();
  out.set("max_companies", quota.maxCompanies);
  out.set("free_ca_seats", quota.freeCaSeats);
  out.set("max_users", quota.maxUsers);
  out.set("owned_companies", quota.ownedCount);
  out.set("demo_companies", quota.demoCount);
  out.set("plan_id", quota.planId);
  out.set("plan_label", quota.planLabel);
  return out;
}
