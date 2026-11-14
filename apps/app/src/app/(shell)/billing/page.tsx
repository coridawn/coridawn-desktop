import Link from "next/link";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  WalletIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { isBillingEnabled } from "@/lib/billing-flag";
import { getSubscriptionStatusAction } from "./actions";
import { BillingClient } from "./billing-client";

// Module-scope fallback reference timestamp for unauthenticated demo mode (keeps component body pure for React Compiler).
const FALLBACK_RENDER_TIME_MS = Date.now();

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  if (!isBillingEnabled() && reason !== "company_limit") {
    notFound();
  }

  const statusRes = await getSubscriptionStatusAction();

  // Fallback data if gate is in demo/unauthenticated mode
  const subscription = statusRes.ok
    ? statusRes.data.subscription
    : {
        id: "sub_demo",
        companyId: "demo_company",
        planId: "pro",
        planName: "pro",
        planDisplayName: "Business Pro Plan",
        interval: "yearly" as const,
        status: "trialing" as const,
        trialEndsAt: new Date(FALLBACK_RENDER_TIME_MS + 14 * 24 * 60 * 60 * 1000).toISOString(),
        currentPeriodStart: new Date(FALLBACK_RENDER_TIME_MS).toISOString(),
        currentPeriodEnd: new Date(FALLBACK_RENDER_TIME_MS + 365 * 24 * 60 * 60 * 1000).toISOString(),
        cancelAtPeriodEnd: false,
        cashfreeSubscriptionId: null,
        cashfreeCustomerId: null,
        graceEndsAt: null,
        trialDaysLeft: 14,
      };

  const entitlements = statusRes.ok
    ? statusRes.data.entitlements
    : {
        planName: "pro",
        features: {
          basic_accounting: true,
          gst_reports: true,
          stock_inventory: true,
          einvoice: true,
          ewaybill: true,
          reminders: true,
          ai_assistant: true,
          bank_matching: true,
          multi_godown: true,
          api_access: false,
        },
        status: "trialing" as const,
        isReadOnly: false,
        limits: {
          users: 10,
          entries_per_month: -1,
          items: -1,
          ai_queries_per_month: -1,
          einvoices_per_month: -1,
          companies: 5,
        },
      };

  const invoices = statusRes.ok ? statusRes.data.invoices : [];
  const billingOn = isBillingEnabled();

  return (
    <main className="flex flex-col gap-6 p-6 max-w-5xl">
      <SceneHeader
        actions={
          billingOn ? (
            <Button
              render={<Link href="/billing/plans" />}
              size="sm"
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
            ? "Plan tier, usage meters, payment method, and billing invoices."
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
