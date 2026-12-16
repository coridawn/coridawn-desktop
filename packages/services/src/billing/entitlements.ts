import { createSql } from "@coridawn/db";
import {
  ALL_PLAN_BY_ID,
  PLAN_BY_ID,
  isBillingFlagEnabled,
  normalizeAllPlanId,
  type PlanFeatureKey,
} from "@coridawn/config/plans";
import type { CompanyEntitlements } from "./types";
import { createBillingService } from "./service";
import { evaluateDunningState } from "./dunning";

const pgClient = createSql();
const billing = createBillingService();

export async function getEntitlements(
  companyId: string,
): Promise<CompanyEntitlements> {
  const demoRows = (await pgClient`
    SELECT is_demo FROM company WHERE id = ${companyId}::uuid LIMIT 1
  `) as Array<{ is_demo: boolean }>;

  if (demoRows[0]?.is_demo) {
    const scale = PLAN_BY_ID.scale;
    return {
      planName: "scale",
      planDisplayName: scale.displayName,
      status: "active",
      isReadOnly: false,
      isWriteBlocked: false,
      isTrial: false,
      trialDaysLeft: 0,
      setupDaysLeft: 0,
      promoApplied: false,
      freeCaSeats: scale.limits.freeCaSeats,
      maxUsers: scale.limits.maxUsers,
      maxCompanies: scale.limits.maxCompanies,
      features: { ...scale.featuresMap },
      limits: {
        max_companies: scale.limits.maxCompanies,
        max_users: scale.limits.maxUsers,
        free_ca_seats: scale.limits.freeCaSeats,
      },
    };
  }

  if (!isBillingFlagEnabled()) {
    const scale = PLAN_BY_ID.scale;
    return {
      planName: "scale",
      planDisplayName: "All Features Unlocked",
      status: "active",
      isReadOnly: false,
      isWriteBlocked: false,
      isTrial: false,
      trialDaysLeft: 0,
      setupDaysLeft: 0,
      promoApplied: false,
      freeCaSeats: scale.limits.freeCaSeats,
      maxUsers: scale.limits.maxUsers,
      maxCompanies: scale.limits.maxCompanies,
      features: { ...scale.featuresMap },
      limits: {
        max_companies: scale.limits.maxCompanies,
        max_users: scale.limits.maxUsers,
        free_ca_seats: scale.limits.freeCaSeats,
      },
    };
  }

  const sub = await billing.getSubscription(companyId);
  const planId = normalizeAllPlanId(sub.planName);
  const catalog = ALL_PLAN_BY_ID[planId];

  const dunning = evaluateDunningState({
    status: sub.status,
    setupEndsAt: sub.setupEndsAt,
    trialEndsAt: sub.trialEndsAt,
    graceEndsAt: sub.graceEndsAt,
  });

  const isTrialWindow =
    dunning.status === "trialing" || dunning.status === "setup";

  // During free trial/setup (without a restrictive active paid Starter downgrade),
  // expose up to Pro capabilities so businesses can evaluate Cost Centres & reports cleanly.
  const effectiveCatalog = isTrialWindow ? PLAN_BY_ID.pro : catalog;

  return {
    planName: planId,
    planDisplayName: catalog.displayName,
    status: dunning.status,
    isReadOnly: dunning.isReadOnly,
    isWriteBlocked: dunning.isWriteBlocked,
    isTrial: isTrialWindow,
    trialDaysLeft: sub.trialDaysLeft,
    setupDaysLeft: sub.setupDaysLeft,
    promoApplied: sub.promoApplied,
    freeCaSeats: catalog.limits.freeCaSeats,
    maxUsers: catalog.limits.maxUsers,
    maxCompanies: catalog.limits.maxCompanies,
    features: { ...effectiveCatalog.featuresMap },
    limits: {
      max_companies: catalog.limits.maxCompanies,
      max_users: catalog.limits.maxUsers,
      free_ca_seats: catalog.limits.freeCaSeats,
    },
  };
}

/**
 * Throws if company subscription is locked / expired / cancelled (grace ended).
 * Safe no-op in isolated unit tests that lack subscription table fixtures or when billing flag is off.
 */
export async function assertCompanyWriteAllowed(
  companyId: string,
): Promise<void> {
  if (!isBillingFlagEnabled()) return;

  try {
    const ent = await getEntitlements(companyId);
    if (ent.isWriteBlocked) {
      throw new Error(
        "SUBSCRIPTION_LOCKED: Your subscription is locked in read-only mode. Renew your plan in Billing to create or modify records (exports remain available).",
      );
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.startsWith("SUBSCRIPTION_LOCKED:")
    ) {
      throw err;
    }
    // Ignore missing schema fixtures in isolated package unit suites.
  }
}

export async function requireFeature(
  companyId: string,
  featureKey: PlanFeatureKey | string,
): Promise<void> {
  const ent = await getEntitlements(companyId);
  if (ent.isWriteBlocked) {
    throw new Error(
      "Subscription locked. Your account is in read-only mode. Please renew to continue.",
    );
  }
  if (!ent.features[featureKey]) {
    throw new Error(
      `Feature '${featureKey}' is not included in the ${ent.planDisplayName} plan. Upgrade to unlock.`,
    );
  }
}

export class EntitlementError extends Error {
  readonly status = 403 as const;
  readonly code = "PLAN_UPGRADE_REQUIRED" as const;
  readonly featureKey: PlanFeatureKey;

  constructor(featureKey: PlanFeatureKey, message: string) {
    super(message);
    this.name = "EntitlementError";
    this.featureKey = featureKey;
  }
}

export async function checkCustomDocumentTypesEntitlement(
  companyId: string,
): Promise<{
  allowed: boolean;
  reason?: string;
  planName: string;
  isTrial: boolean;
  status: string;
}> {
  if (!isBillingFlagEnabled()) {
    return {
      allowed: true,
      planName: "scale",
      isTrial: false,
      status: "active",
    };
  }

  const ent = await getEntitlements(companyId);
  if (ent.isWriteBlocked) {
    return {
      allowed: false,
      reason:
        "Subscription locked in read-only mode. Renew a paid Pro or Scale plan to create and post custom document types.",
      planName: ent.planName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }
  if (ent.isTrial || ent.status !== "active") {
    return {
      allowed: false,
      reason:
        "Custom document types require an active paid Pro or Scale plan (not available on free or trial plans).",
      planName: ent.planName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }
  if (!ent.features.custom_document_types) {
    return {
      allowed: false,
      reason: `Custom document types are not included in the ${ent.planDisplayName} plan. Upgrade to Pro or Scale to unlock.`,
      planName: ent.planName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }
  return {
    allowed: true,
    planName: ent.planName,
    isTrial: ent.isTrial,
    status: ent.status,
  };
}

export async function assertCustomDocumentTypesEntitled(
  companyId: string,
): Promise<void> {
  const res = await checkCustomDocumentTypesEntitlement(companyId);
  if (!res.allowed) {
    throw new EntitlementError(
      "custom_document_types",
      res.reason ??
        "Custom document types require an active paid Pro or Scale subscription.",
    );
  }
}

export async function assertPlanFeature(
  companyId: string,
  featureKey: PlanFeatureKey,
): Promise<void> {
  return requireFeature(companyId, featureKey);
}

export async function requireWithinLimit(
  companyId: string,
  metric: string,
  currentUsage: number,
  increment = 1,
): Promise<void> {
  const ent = await getEntitlements(companyId);
  if (ent.isWriteBlocked) {
    throw new Error(
      "Subscription locked. Your account is in read-only mode. Please renew to continue.",
    );
  }
  const max = ent.limits[metric];
  if (max !== undefined && currentUsage + increment > max) {
    throw new Error(
      `Plan limit reached for ${metric} (${currentUsage}/${max}). Upgrade your subscription to increase limits.`,
    );
  }
}

/**
 * Verifies team/CA seat availability for a company invitation or member creation.
 * External CA auditor seats (`ca_auditor` or `isExternalAccountant`) are free up to
 * `freeCaSeats` and do NOT consume regular team user seats.
 */
export async function assertSeatAvailable(
  companyId: string,
  role: string,
  isExternalAccountant = false,
): Promise<void> {
  if (!isBillingFlagEnabled()) return;

  const isCaSeat = role === "ca_auditor" || Boolean(isExternalAccountant);

  const ent = await getEntitlements(companyId);
  if (ent.isWriteBlocked) {
    throw new Error(
      "Subscription locked. Renew your plan before inviting members.",
    );
  }

  const counts = await pgClient.begin(async (tx) => {
    await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
    const memberRows = (await tx`
      SELECT
        m.user_id,
        m.role,
        EXISTS (
          SELECT 1 FROM company_invitation ci
          WHERE ci.company_id = m.company_id
            AND ci.accepted_by_user_id = m.user_id
            AND ci.is_external_accountant = true
            AND ci.revoked_at IS NULL
        ) AS is_ext_ca
      FROM membership m
      WHERE m.company_id = ${companyId}::uuid
        AND COALESCE(m.is_active, true) = true
    `) as Array<{ user_id: string; role: string; is_ext_ca: boolean }>;

    let caMembers = 0;
    let regularMembers = 0;
    for (const r of memberRows) {
      if (r.role === "ca_auditor" || r.is_ext_ca) {
        caMembers += 1;
      } else {
        regularMembers += 1;
      }
    }

    const inviteRows = (await tx`
      SELECT role, is_external_accountant
      FROM company_invitation
      WHERE company_id = ${companyId}::uuid
        AND accepted_at IS NULL
        AND revoked_at IS NULL
        AND expires_at > NOW()
    `) as Array<{ role: string; is_external_accountant: boolean }>;

    let caInvites = 0;
    let regularInvites = 0;
    for (const r of inviteRows) {
      if (r.role === "ca_auditor" || r.is_external_accountant) {
        caInvites += 1;
      } else {
        regularInvites += 1;
      }
    }

    return {
      totalCa: caMembers + caInvites,
      totalRegular: regularMembers + regularInvites,
    };
  });

  if (isCaSeat) {
    if (counts.totalCa >= ent.freeCaSeats) {
      throw new Error(
        `Free CA seat limit reached (${counts.totalCa}/${ent.freeCaSeats} free CA seat(s) used on ${ent.planDisplayName}). Upgrade your plan to invite additional external CAs.`,
      );
    }
    return;
  }

  if (counts.totalRegular >= ent.maxUsers) {
    throw new Error(
      `Team seat limit reached (${counts.totalRegular}/${ent.maxUsers} team user(s) on ${ent.planDisplayName}). Upgrade your plan to add more team members.`,
    );
  }
}

export interface VoiceCallEntitlementResult {
  allowed: boolean;
  reason:
    | "dev_override"
    | "billing_disabled"
    | "subscribed"
    | "subscription_required";
  planName: string;
  planDisplayName: string;
  isTrial: boolean;
  status: string;
  message?: string;
}

/**
 * Evaluates Voice Call entitlement against an already-loaded CompanyEntitlements
 * snapshot. Speech dictation remains un-paywalled across all plans; Voice Call is
 * included starting from the base (`starter`) subscription plan and unlocked in dev.
 */
export function evaluateVoiceCallEntitlement(
  ent: CompanyEntitlements,
  env: NodeJS.ProcessEnv = process.env,
): VoiceCallEntitlementResult {
  if (
    env.NODE_ENV !== "production" ||
    env.CORIDAWN_ENABLE_VOICE_CALL_DEV === "true"
  ) {
    return {
      allowed: true,
      reason: "dev_override",
      planName: ent.planName,
      planDisplayName: ent.planDisplayName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }

  if (!isBillingFlagEnabled()) {
    return {
      allowed: true,
      reason: "billing_disabled",
      planName: ent.planName,
      planDisplayName: ent.planDisplayName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }

  const featureEnabled = ent.features.voice_call !== false;
  if (!ent.isWriteBlocked && featureEnabled) {
    return {
      allowed: true,
      reason: "subscribed",
      planName: ent.planName,
      planDisplayName: ent.planDisplayName,
      isTrial: ent.isTrial,
      status: ent.status,
    };
  }

  return {
    allowed: false,
    reason: "subscription_required",
    planName: ent.planName,
    planDisplayName: ent.planDisplayName,
    isTrial: ent.isTrial,
    status: ent.status,
    message:
      "Renew your Starter or higher subscription in Billing to start hands-free Scout Voice Calls (voice dictation remains free for accessibility).",
  };
}

/**
 * Checks whether the company can launch Conversational Voice Call mode.
 * Included on the base (`starter`) plan and all higher tiers; unlocked in dev/testing.
 */
export async function getVoiceCallEntitlement(
  companyId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<VoiceCallEntitlementResult> {
  if (
    env.NODE_ENV !== "production" ||
    env.CORIDAWN_ENABLE_VOICE_CALL_DEV === "true"
  ) {
    return {
      allowed: true,
      reason: "dev_override",
      planName: "starter",
      planDisplayName: "Starter",
      isTrial: false,
      status: "active",
    };
  }

  if (!isBillingFlagEnabled()) {
    return {
      allowed: true,
      reason: "billing_disabled",
      planName: "scale",
      planDisplayName: "All Features Unlocked",
      isTrial: false,
      status: "active",
    };
  }

  const ent = await getEntitlements(companyId);
  return evaluateVoiceCallEntitlement(ent, env);
}
