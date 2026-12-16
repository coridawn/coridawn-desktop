import { createSql } from "@coridawn/db";
import {
  getAnyPlanCatalogEntry,
  isBillingFlagEnabled,
  normalizePlanId,
} from "./plans";

const pgClient = createSql();

async function resolveUserMaxCompanies(userId: string): Promise<{
  ownedCount: number;
  maxCompanies: number;
  planLabel: string;
}> {
  return pgClient.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    const companies = (await tx`
      SELECT id::text AS id
      FROM company
      WHERE owner_user_id = ${userId}
        AND COALESCE(is_demo, false) = false
        AND onboarding_completed_at IS NOT NULL
    `) as Array<{ id: string }>;

    const ownedCount = companies.length;
    if (ownedCount === 0) {
      return {
        ownedCount: 0,
        maxCompanies: 1,
        planLabel: "Trial",
      };
    }

    let maxCompanies = 0;
    let hasActiveTrialOrSetup = false;
    let bestPlanLabel = "Starter";

    for (const c of companies) {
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
        // Newly created workspace before billing record initialization stays in trial window.
        hasActiveTrialOrSetup = true;
        maxCompanies = Math.max(maxCompanies, 2);
        bestPlanLabel = "Pro Trial";
        continue;
      }

      const planEntry = getAnyPlanCatalogEntry(sub.plan_name);
      if (sub.status === "active" || sub.status === "past_due") {
        if (planEntry.limits.maxCompanies > maxCompanies) {
          maxCompanies = planEntry.limits.maxCompanies;
          bestPlanLabel = planEntry.displayName;
        }
      } else if (sub.status === "setup" || sub.status === "trialing") {
        hasActiveTrialOrSetup = true;
        if (planEntry.limits.maxCompanies > maxCompanies) {
          maxCompanies = planEntry.limits.maxCompanies;
          bestPlanLabel = `${planEntry.displayName} Trial`;
        }
      }
    }

    if (maxCompanies === 0 && hasActiveTrialOrSetup) {
      maxCompanies = 2;
    }
    if (hasActiveTrialOrSetup && maxCompanies < 2) {
      // Unpaid trial/setup window permits evaluating multi-company isolation up to 2 companies
      // unless explicitly subscribed to paid Starter (maxCompanies=1).
      maxCompanies = 2;
    }

    return {
      ownedCount,
      maxCompanies,
      planLabel: bestPlanLabel,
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

  const { ownedCount, maxCompanies, planLabel } =
    await resolveUserMaxCompanies(userId);
  if (ownedCount === 0) {
    return;
  }
  if (maxCompanies <= 0) {
    throw new Error(
      "Your subscription is locked. Renew a plan in Billing to create a company.",
    );
  }
  if (ownedCount >= maxCompanies) {
    throw new Error(
      `Company limit reached. Your ${planLabel} plan allows ${maxCompanies} company(ies). Upgrade to Growth or higher to create more companies.`,
    );
  }
}

/**
 * Get the user's highest active/trialing plan limits and features across owned companies.
 */
export async function getUserEntitlements(
  userId: string,
): Promise<Map<string, unknown>> {
  const { maxCompanies } = await resolveUserMaxCompanies(userId);
  const entry = getAnyPlanCatalogEntry(normalizePlanId("starter"));
  const out = new Map<string, unknown>();
  out.set("max_companies", maxCompanies);
  out.set("free_ca_seats", entry.limits.freeCaSeats);
  out.set("max_users", entry.limits.maxUsers);
  return out;
}
