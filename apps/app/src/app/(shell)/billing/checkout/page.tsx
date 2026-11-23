import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import { checkPromoEligibility, createBillingService } from "@indisoftpro/services";
import { normalizePlanId, type PlanId } from "@indisoftpro/config/plans";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = {
  title: "Subscription Checkout — Indisoftpro",
  description:
    "Set up UPI Autopay or Card e-Mandate for your Indisoftpro workspace.",
};

export default async function BillingCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; interval?: string }>;
}) {
  if (!isBillingEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    redirect("/choose");
  }

  const query = await searchParams;
  const initialPlanId: PlanId = normalizePlanId(query.plan ?? "starter");
  const initialInterval = query.interval === "yearly" ? "yearly" : "monthly";

  const billingService = createBillingService();
  const [sub, promo] = await Promise.all([
    billingService.getSubscription(resolution.tenant.companyId),
    checkPromoEligibility({
      companyId: resolution.tenant.companyId,
      userId: resolution.tenant.userId,
      gstin: resolution.tenant.gstin,
    }),
  ]);

  return (
    <main className="p-6 max-w-5xl mx-auto">
      <CheckoutClient
        initialPlanId={initialPlanId}
        initialInterval={initialInterval}
        promoEligible={promo.eligible}
        promoIneligibleReason={promo.reason}
        companyName={resolution.tenant.companyName}
        companyGstin={resolution.tenant.gstin ?? null}
        currentStatus={sub.status}
      />
    </main>
  );
}
