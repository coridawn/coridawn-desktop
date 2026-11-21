import { eq, count, and } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";

const db = createDb();

/**
 * Assert that a user is entitled to create a new company based on their plan.
 * @param userId - The user ID
 * @throws Error if the user has reached their plan limit
 */
export async function assertEntitlement(userId: string) {
  // Bypass legacy free-tier cap in non-production OR until Phase 3 billing is enabled
  const billingEnforced =
    process.env.BILLING_ENABLED === "true" ||
    process.env.NEXT_PUBLIC_BILLING_ENABLED === "true";
  if (process.env.NODE_ENV !== "production" || !billingEnforced) {
    return;
  }

  // Get the user's plan (for now, default to free plan)
  // TODO: Implement user.plan_id field and user-plan association
  const [plan] = await db
    .select()
    .from(schema.plan)
    .where(eq(schema.plan.name, "free"))
    .limit(1);

  if (!plan) {
    throw new Error("Plan not found");
  }

  // Get the max_companies entitlement for the plan
  const [entitlement] = await db
    .select()
    .from(schema.entitlement)
    .where(
      and(
        eq(schema.entitlement.planId, plan.id),
        eq(schema.entitlement.key, "max_companies"),
      ),
    )
    .limit(1);

  if (!entitlement) {
    throw new Error("Entitlement not found");
  }

  const maxCompanies = Number(entitlement.value);

  // Count the user's current companies
  const [result] = await db
    .select({ count: count() })
    .from(schema.company)
    .where(eq(schema.company.ownerUserId, userId));

  const currentCount = result?.count || 0;

  if (currentCount >= maxCompanies) {
    throw new Error(
      `Company limit reached. Your plan allows ${maxCompanies} company(ies).`,
    );
  }
}

/**
 * Get the user's current plan entitlements.
 * @param userId - The user ID
 * @returns Map of entitlement key to value
 */
export async function getUserEntitlements(
  userId: string,
): Promise<Map<string, any>> {
  // Get the user's plan (for now, default to free plan)
  // TODO: Implement user.plan_id field and user-plan association
  const [plan] = await db
    .select()
    .from(schema.plan)
    .where(eq(schema.plan.name, "free"))
    .limit(1);

  if (!plan) {
    return new Map();
  }

  // Get all entitlements for the plan
  const entitlements = await db
    .select()
    .from(schema.entitlement)
    .where(eq(schema.entitlement.planId, plan.id));

  const entitlementMap = new Map<string, any>();
  for (const entitlement of entitlements) {
    entitlementMap.set(entitlement.key, entitlement.value);
  }

  return entitlementMap;
}
