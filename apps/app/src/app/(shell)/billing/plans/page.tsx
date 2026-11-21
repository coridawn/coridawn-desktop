import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import {
  checkPromoEligibility,
  createBillingService,
  getEntitlements,
} from "@indisoftpro/services";
import { normalizePlanId } from "@indisoftpro/config/plans";
import { PlansClient } from "./plans-client";

export const metadata: Metadata = {
  title: "Subscription Plans — Indisoftpro",
  description:
    "Simple, transparent pricing tiers for accounting, stock, cost centres, and statutory GST compliance.",
};

export default async function PlansPage() {
  if (!isBillingEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  let currentPlanId: "starter" | "growth" | "pro" | "scale" = "starter";
  let status = "trialing";
  let trialDaysLeft = 14;
  let promoEligible = true;
  let promoIneligibleReason: string | null = null;

  if (resolution.ok) {
    const billingService = createBillingService();
    const [sub, ent, promo] = await Promise.all([
      billingService.getSubscription(resolution.tenant.companyId),
      getEntitlements(resolution.tenant.companyId),
      checkPromoEligibility({
        companyId: resolution.tenant.companyId,
        userId: resolution.tenant.userId,
        gstin: resolution.tenant.gstin,
      }),
    ]);
    currentPlanId = normalizePlanId(ent.planName);
    status = sub.status;
    trialDaysLeft = sub.trialDaysLeft;
    promoEligible = promo.eligible;
    promoIneligibleReason = promo.reason;
  }

  return (
    <main className="p-6 max-w-7xl mx-auto">
      <PlansClient
        currentPlanId={currentPlanId}
        subscriptionStatus={status}
        trialDaysLeft={trialDaysLeft}
        promoEligible={promoEligible}
        promoIneligibleReason={promoIneligibleReason}
      />
    </main>
  );
}
