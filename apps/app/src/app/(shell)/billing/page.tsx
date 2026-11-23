import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  WalletIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { isBillingEnabled } from "@/lib/billing-flag";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { resolveTenant } from "@/lib/tenant-context";
import { companyHref } from "@indisoftpro/config/handles";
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

  const [statusRes, tenantRes] = await Promise.all([
    getSubscriptionStatusAction(),
    resolveTenant(),
  ]);
  if (!statusRes.ok) {
    if (statusRes.code === "NO_COMPANY") {
      redirect("/onboarding");
    }
    return (
      <TenantBlocked
        block={statusRes.code === "SIGNED_OUT" ? "signed-out" : "not-a-member"}
      />
    );
  }

  const { subscription, entitlements, invoices } = statusRes.data;
  const billingOn = isBillingEnabled();
  const plansHref = tenantRes.ok
    ? companyHref(tenantRes.tenant.handle, "/billing/plans")
    : "/billing/plans";

  return (
    <main className="flex flex-col gap-6 p-6 max-w-5xl">
      <SceneHeader
        actions={
          billingOn ? (
            <Button
              render={<Link href={plansHref} />}
              variant="primary"
              size="md"
              primaryCta
              className="gap-1.5"
            >
              <span>View all plans</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          ) : undefined
        }
        description={
          billingOn
            ? "Plan tier, seat & company quotas, payment methods, and billing invoices."
            : "Plan and usage information for your account."
        }
        icon={<WalletIcon aria-hidden="true" className="size-5 text-chart-1" />}
        title={billingOn ? "Billing & Subscriptions" : "Billing"}
      />

      <BillingClient
        subscription={subscription}
        entitlements={entitlements}
        invoices={invoices}
        reason={reason}
      />
    </main>
  );
}
