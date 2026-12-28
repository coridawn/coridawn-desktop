import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import {
  createBillingService,
  getEntitlements,
  resolveBillingViewState,
} from "@coridawn/services";
import { normalizePlanId } from "@coridawn/config/plans";
import { PlansClient } from "./plans-client";

export const metadata: Metadata = {
  title: "Select a plan — Coridawn",
  description:
    "Annual Indian GST accounting plans billed securely via Cashfree Payments with 18% GST tax invoices.",
};

export default async function PlansPage() {
  if (!isBillingEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  let currentPlanId: "starter" | "growth" | "pro" | "scale" = "starter";
  let viewState = resolveBillingViewState({ hasCompany: false });

  if (resolution.ok) {
    const billingService = createBillingService();
    const [sub, ent] = await Promise.all([
      billingService.getSubscription(resolution.tenant.companyId),
      getEntitlements(resolution.tenant.companyId),
    ]);
    currentPlanId = normalizePlanId(ent.planName);
    viewState = resolveBillingViewState({
      isDemo: Boolean(sub.isDemo || ent.isDemo),
      hasCompany: true,
      status: sub.status,
      planName: sub.planName,
      planDisplayName: sub.planDisplayName,
      trialDaysLeft: sub.trialDaysLeft,
      hasMandate: Boolean(sub.hasMandate),
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      currentPeriodEnd: sub.currentPeriodEnd,
      interval: "yearly",
    });
  }

  return (
    <main className="mx-auto max-w-6xl px-6 pt-6 pb-20">
      <PlansClient
        currentPlanId={currentPlanId}
        viewState={viewState}
        trialDaysLeft={
          viewState.kind === "TRIALING_NO_MANDATE" ||
          viewState.kind === "TRIALING_WITH_MANDATE"
            ? Number(viewState.badgeLabel.match(/^\d+/)?.[0] ?? 0)
            : 0
        }
      />
    </main>
  );
}
