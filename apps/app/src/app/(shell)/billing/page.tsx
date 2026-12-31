import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getActiveSessionFromHeaders } from "@coridawn/auth";
import {
  getAccountBillingProfile,
  getAccountUsageMetrics,
  resolveBillingViewState,
} from "@coridawn/services";
import { WalletIcon } from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import { getSubscriptionStatusAction } from "./actions";
import { BillingClient } from "./billing-client";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  if (!isBillingEnabled() && reason !== "company_limit") {
    notFound();
  }

  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    return <TenantBlocked block="signed-out" />;
  }

  const [tenantRes, billingProfile, accountUsage] = await Promise.all([
    resolveTenant(),
    getAccountBillingProfile(session.userId).catch(() => ({
      legalName: null,
      gstin: null,
      stateCode: null,
      billingEmail: null,
      address: null,
      city: null,
      pincode: null,
    })),
    getAccountUsageMetrics(session.userId),
  ]);

  const billingOn = isBillingEnabled();

  if (!tenantRes.ok && tenantRes.block === "no-company") {
    const viewState = resolveBillingViewState({
      hasCompany: false,
    });
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 pt-5 pb-20">
        <SceneHeader
          description="Your active plan tier, seat & company slots, Cashfree AutoPay, and GST tax receipts."
          icon={
            <WalletIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title={billingOn ? "Plan & billing" : "Plan"}
        />

        <BillingClient
          subscription={null}
          entitlements={null}
          invoices={accountUsage.invoices}
          usage={accountUsage.usage}
          billingProfile={billingProfile}
          viewState={viewState}
          reason={reason}
          defaultEmail={session.email}
        />
      </main>
    );
  }

  const statusRes = await getSubscriptionStatusAction();
  if (!statusRes.ok) {
    return (
      <TenantBlocked
        block={statusRes.code === "SIGNED_OUT" ? "signed-out" : "not-a-member"}
      />
    );
  }

  const { subscription, entitlements, invoices } = statusRes.data;
  const viewState = resolveBillingViewState({
    isDemo: Boolean(subscription.isDemo || entitlements.isDemo),
    hasCompany: true,
    status: subscription.status,
    planName: subscription.planName,
    planDisplayName: subscription.planDisplayName,
    trialDaysLeft: subscription.trialDaysLeft,
    hasMandate: Boolean(subscription.hasMandate),
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    currentPeriodEnd: subscription.currentPeriodEnd,
    interval: subscription.interval,
  });

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 pt-5 pb-20">
      <SceneHeader
        description={
          billingOn
            ? "Your active plan tier, seat & company slots, Cashfree AutoPay, and GST tax receipts."
            : "Plan and usage information for your account."
        }
        icon={<WalletIcon aria-hidden="true" className="size-5 text-chart-1" />}
        title={billingOn ? "Plan & billing" : "Plan"}
      />

      <BillingClient
        subscription={subscription}
        entitlements={entitlements}
        invoices={invoices}
        usage={accountUsage.usage}
        billingProfile={billingProfile}
        viewState={viewState}
        reason={reason}
        defaultEmail={session.email}
      />
    </main>
  );
}
