import Link from "next/link";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  WalletIcon,
  SparklesIcon,
  ArrowRightIcon,
  LockIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { isBillingEnabled } from "@/lib/billing-flag";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  if (!isBillingEnabled() && reason !== "company_limit") {
    notFound();
  }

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

      {reason === "company_limit" && (
        <section
          aria-live="polite"
          className="rounded-xl border border-warning/40 bg-warning/8 p-4 text-xs space-y-1"
        >
          <h2 className="font-semibold text-sm text-foreground">
            Company limit reached
          </h2>
          <p className="text-muted-foreground">
            Your current plan includes 1 company. Upgrade to Pro to manage
            additional companies under one account.
          </p>
        </section>
      )}

      {billingOn && (
        <>
          {/* Current Plan Overview Card */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-foreground">
                    Current Plan
                  </h2>
                  <Badge
                    variant="outline"
                    size="sm"
                    className="bg-surface-subdued text-text-secondary"
                  >
                    Active
                  </Badge>
                </div>
                <p className="text-xs text-text-secondary">
                  Manage your subscription tier, billing period, and add-on
                  modules.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  render={<Link href="/billing/plans" />}
                  size="sm"
                  primaryCta
                  className="gap-1.5"
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  Change plan
                </Button>
              </div>
            </div>
          </div>

          {/* Payment Security Card */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              Payment mandate & security
            </h3>
            <p className="text-xs text-text-secondary max-w-2xl leading-relaxed">
              Payments are secured via recurring e-mandates adhering to
              statutory recurring guidelines. Subscriptions can be paused,
              changed, or canceled at any time with no lock-in.
            </p>
            <div className="flex items-center gap-2 pt-1 text-xs text-emerald-600 font-medium">
              <LockIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Statutory Compliant · TLS Encryption · Zero Card Data on Host
              </span>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
