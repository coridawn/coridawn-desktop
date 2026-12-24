"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatINR } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { ErrorState } from "@coridawn/ui/components/patterns";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyHref } from "@/lib/company-urls";
import { syncSubscriptionReturnAction } from "@/app/(shell)/billing/actions";
import type {
  BillingInvoiceRecord,
  SubscriptionRecord,
} from "@coridawn/services";

export function BillingCheckoutReturnClient({
  subscriptionId,
  initialParamStatus,
  mode,
  companyName,
}: {
  subscriptionId?: string;
  initialParamStatus?: string;
  mode?: string;
  companyName: string;
}) {
  const hrefFor = useCompanyHref();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(
    null,
  );
  const [latestInvoice, setLatestInvoice] =
    useState<BillingInvoiceRecord | null>(null);

  const syncStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await syncSubscriptionReturnAction(subscriptionId);
      if (!res.ok) {
        setError(res.error || "Unable to verify subscription status.");
        return;
      }
      setSubscription(res.data.subscription);
      setLatestInvoice(res.data.latestInvoice);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to sync payment status.",
      );
    } finally {
      setLoading(false);
    }
  }, [subscriptionId]);

  useEffect(() => {
    void syncStatus();
  }, [syncStatus]);

  if (loading) {
    return (
      <div className="rounded-2xl bg-card p-8 shadow-container flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-col gap-2 flex-1">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3.5 w-72" />
          </div>
        </div>
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="flex gap-3">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-36" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-card p-6 shadow-container">
        <ErrorState
          title="Could not verify AutoPay mandate"
          description={error}
          onRetry={() => void syncStatus()}
        />
      </div>
    );
  }

  const normalizedParam = (initialParamStatus || "").toUpperCase();
  const isActive = subscription?.status === "active";
  const isFailed =
    normalizedParam === "FAILED" ||
    normalizedParam === "CANCELLED" ||
    subscription?.status === "cancelled" ||
    subscription?.status === "expired";

  if (isFailed) {
    return (
      <div className="rounded-2xl bg-card p-8 shadow-container flex flex-col gap-6">
        <ErrorState
          title="AutoPay authorization was not completed"
          description="No recurring debit was activated. You can retry checkout or switch payment rails anytime."
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            size="md"
            render={<Link href={hrefFor("/billing/plans")} />}
          >
            <ArrowLeftIcon aria-hidden="true" />
            <span>Back to plans</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            render={<Link href={hrefFor("/billing")} />}
          >
            View Billing
          </Button>
        </div>
      </div>
    );
  }

  if (!isActive) {
    return (
      <div className="rounded-2xl bg-card p-8 shadow-container flex flex-col gap-6">
        <div className="flex items-start gap-3">
          <ClockIcon
            className="size-4.5 text-warning shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-foreground">
                Awaiting Cashfree webhook confirmation
              </h1>
              <Badge variant="warning-light">
                {subscription?.status ?? "pending"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your mandate for {companyName} is being confirmed with your
              bank/UPI app. This usually takes a few seconds.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => void syncStatus()}
          >
            <RefreshCwIcon aria-hidden="true" />
            <span>Refresh status</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            render={<Link href={hrefFor("/billing")} />}
          >
            Go to Billing
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl bg-card p-8 shadow-container flex flex-col gap-6"
      data-testid="billing-return-success"
    >
      <div className="flex items-start gap-3">
        <CheckCircle2Icon
          className="size-4.5 text-success shrink-0 mt-1"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {subscription.planDisplayName} plan activated
            </h1>
            <Badge variant="success-light">Active</Badge>
            {mode === "mock" && (
              <Badge variant="outline">Sandbox Dev Authorization</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            AutoPay is active for {companyName}. All plan features are unlocked
            immediately.
          </p>
        </div>
      </div>

      {latestInvoice && (
        <div className="rounded-xl bg-surface-subdued p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-muted-foreground">Tax Invoice (SAC 998313)</p>
            <p className="font-semibold text-foreground tabular-nums mt-0.5">
              {latestInvoice.invoiceNumber}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Billing Period</p>
            <p className="font-medium text-foreground tabular-nums mt-0.5">
              {latestInvoice.periodStart ?? "Today"} to{" "}
              {latestInvoice.periodEnd ?? "Next cycle"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Amount Paid (incl. 18% GST)</p>
            <p className="font-semibold text-foreground tabular-nums mt-0.5">
              {formatINR(
                (
                  Number(latestInvoice.amount) + Number(latestInvoice.taxAmount)
                ).toFixed(2),
              )}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          size="md"
          render={<Link href={hrefFor("/")} />}
        >
          <span>Go to Dashboard</span>
          <ArrowRightIcon aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          size="md"
          render={<Link href={hrefFor("/billing")} />}
        >
          Manage Subscription &amp; Invoices
        </Button>
      </div>
    </div>
  );
}
