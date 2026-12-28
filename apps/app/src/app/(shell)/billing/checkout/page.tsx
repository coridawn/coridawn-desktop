import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import {
  createBillingService,
  getAccountBillingProfile,
} from "@coridawn/services";
import { normalizePlanId, type PlanId } from "@coridawn/config/plans";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = {
  title: "Checkout — Coridawn",
  description:
    "Complete your annual Coridawn subscription securely via Cashfree Payments with an 18% GST tax invoice.",
};

export default async function BillingCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; cycle?: string; interval?: string }>;
}) {
  if (!isBillingEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    redirect("/welcome");
  }

  const query = await searchParams;
  const initialPlanId: PlanId = normalizePlanId(query.plan ?? "growth");

  const billingService = createBillingService();
  const [sub, billingProfile] = await Promise.all([
    billingService.getSubscription(resolution.tenant.companyId),
    getAccountBillingProfile(resolution.tenant.userId).catch(() => null),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-6 pt-5 pb-12">
      <CheckoutClient
        initialPlanId={initialPlanId}
        companyName={resolution.tenant.companyName}
        companyGstin={resolution.tenant.gstin ?? null}
        billingProfile={billingProfile}
        isDemo={Boolean(sub.isDemo)}
      />
    </main>
  );
}
