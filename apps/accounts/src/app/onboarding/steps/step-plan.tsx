"use client";

import * as React from "react";
import { formatINR } from "@coridawn/i18n";
import type { OnboardingPlanChoice } from "@coridawn/services";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { CrownIcon as CrownDuotoneIcon } from "@coridawn/ui/components/ui/icons/duotone";
import {
  ArrowRightIcon,
  CheckIcon,
  CreditCardIcon,
  CrownIcon,
  LockKeyIcon,
  SparkleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import type {
  InitialCheckoutBanner,
  OnboardingPlansProp,
  OnboardingWizardState,
} from "../types";

export function StepPlan({
  state,
  plans,
  checkoutBanner,
  onPatch,
  onAdvanceWithPlan,
}: {
  state: OnboardingWizardState;
  plans: OnboardingPlansProp;
  checkoutBanner: InitialCheckoutBanner | null;
  onPatch: (patch: Partial<OnboardingWizardState>) => void;
  onAdvanceWithPlan: (planChoice: OnboardingPlanChoice) => void;
}) {
  const [checkoutBusy, setCheckoutBusy] = React.useState(false);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);

  const isVerifiedPro =
    state.checkoutStatus === "verified" && Boolean(state.checkoutSubscriptionId);

  const proPriceLabel =
    state.billingInterval === "yearly"
      ? `${formatINR(String(plans.pro.yearlyPrice))} / yr`
      : `${formatINR(String(plans.pro.monthlyPrice))} / mo`;

  const handleStartProCheckout = async () => {
    if (isVerifiedPro) {
      onAdvanceWithPlan("pro_trial");
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError(null);
    onPatch({ selectedPlan: "pro_trial" });

    try {
      const res = await fetch("/api/onboarding/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: state.draftId,
          mode: state.mode,
          interval: state.billingInterval,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        subscriptionId?: string;
        paymentUrl?: string | null;
        providerMode?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.subscriptionId) {
        throw new Error(
          data?.error ?? "Unable to initialize Cashfree trial checkout.",
        );
      }

      if (data.paymentUrl) {
        onPatch({
          selectedPlan: "pro_trial",
          checkoutSubscriptionId: data.subscriptionId,
          checkoutStatus: "pending",
        });
        window.location.assign(data.paymentUrl);
        return;
      }

      // Mock/local checkout session without external payment URL
      onPatch({
        selectedPlan: "pro_trial",
        checkoutSubscriptionId: data.subscriptionId,
        checkoutStatus: "verified",
      });
      onAdvanceWithPlan("pro_trial");
    } catch (err) {
      setCheckoutError(
        err instanceof Error
          ? err.message
          : "Could not start trial checkout. You can continue with Free or retry.",
      );
      setCheckoutBusy(false);
    }
  };

  const handleSelectFree = () => {
    onPatch({
      selectedPlan: "free",
    });
    onAdvanceWithPlan("free");
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="inline-flex size-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-300">
          <CrownDuotoneIcon className="size-8" />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Choose your workspace plan
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Start with a {plans.trialDays}-day Pro trial or launch cleanly on
              the Free tier with unlimited vouchers.
            </p>
          </div>

          <div
            role="group"
            aria-label="Billing interval"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={state.billingInterval === "monthly" ? "primary" : "tertiary"}
              onClick={() => onPatch({ billingInterval: "monthly" })}
            >
              Monthly
            </Button>
            <Button
              type="button"
              size="sm"
              variant={state.billingInterval === "yearly" ? "primary" : "tertiary"}
              onClick={() => onPatch({ billingInterval: "yearly" })}
            >
              Yearly (2 mo free)
            </Button>
          </div>
        </div>
      </div>

      {checkoutBanner ? (
        <Alert
          variant={
            checkoutBanner.status === "verified"
              ? "success"
              : checkoutBanner.status === "cancelled"
                ? "warning"
                : "error"
          }
        >
          <AlertDescription>
            {checkoutBanner.message ??
              (checkoutBanner.status === "verified"
                ? "Your Cashfree trial mandate is verified. Continue below to finish workspace setup."
                : checkoutBanner.status === "cancelled"
                  ? "Cashfree checkout was cancelled. No charges were made — retry Pro Trial or continue with Free."
                  : "Could not verify Cashfree checkout status. Retry below or continue with Free.")}
          </AlertDescription>
        </Alert>
      ) : null}

      {checkoutError ? (
        <Alert variant="error">
          <AlertDescription>{checkoutError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Pro Plan (14-day trial) */}
        <section
          aria-label={plans.pro.displayName}
          className="flex flex-col justify-between rounded-2xl border-2 border-sky-500 bg-card p-5 dark:border-sky-400"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CrownIcon className="size-4 text-sky-600 dark:text-sky-300" />
                  <h2 className="text-base font-semibold text-foreground">
                    {plans.pro.displayName}
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {plans.pro.description}
                </p>
              </div>
              <Badge variant="info-light">
                {plans.pro.badge ?? `${plans.trialDays}-day trial`}
              </Badge>
            </div>

            <div className="rounded-xl bg-sky-50/70 p-3.5 dark:bg-sky-950/35">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {formatINR(String(plans.pro.promoPriceInclGst))}
                  </span>
                  <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                    for first {plans.trialDays} days (incl. GST)
                  </span>
                </div>
                <Badge variant="success-light">Save with trial</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Then {proPriceLabel} + 18% GST · {plans.pro.limitsSummary}
              </p>
            </div>

            <ul className="space-y-2">
              {plans.pro.features
                .filter((f) => f.included)
                .slice(0, 6)
                .map((feat) => (
                  <li
                    key={feat.name}
                    className="flex items-start gap-2 text-xs text-foreground"
                  >
                    <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span>{feat.name}</span>
                  </li>
                ))}
            </ul>
          </div>

          <div className="mt-5 space-y-2.5">
            <Button
              type="button"
              size="md"
              variant="primary"
              className="w-full gap-2"
              onClick={() => void handleStartProCheckout()}
              disabled={checkoutBusy}
            >
              <CreditCardIcon className="size-4" />
              <span>
                {checkoutBusy
                  ? "Connecting to Cashfree…"
                  : isVerifiedPro
                    ? "Finish with verified Pro Trial"
                    : `Start ${plans.trialDays}-day Pro Trial`}
              </span>
              <ArrowRightIcon className="size-4" />
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <LockKeyIcon className="size-3.5 text-muted-foreground" />
              <span>Secured via Cashfree · Cancel anytime</span>
            </p>
          </div>
        </section>

        {/* Free Plan */}
        <section
          aria-label={plans.free.displayName}
          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <SparkleIcon className="size-4 text-muted-foreground" />
                  <h2 className="text-base font-semibold text-foreground">
                    {plans.free.displayName}
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {plans.free.description}
                </p>
              </div>
              <Badge variant="outline">Forever free</Badge>
            </div>

            <div className="rounded-xl bg-surface-secondary p-3.5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold tracking-tight text-foreground">
                  {formatINR(String(plans.free.monthlyPrice))}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  / month · No card required
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {plans.free.limitsSummary}
              </p>
            </div>

            <ul className="space-y-2">
              {plans.free.features
                .filter((f) => f.included)
                .slice(0, 6)
                .map((feat) => (
                  <li
                    key={feat.name}
                    className="flex items-start gap-2 text-xs text-foreground"
                  >
                    <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-jade-600 dark:text-jade-400" />
                    <span>{feat.name}</span>
                  </li>
                ))}
            </ul>
          </div>

          <div className="mt-5">
            <Button
              type="button"
              size="md"
              variant="secondary"
              className="w-full gap-2"
              onClick={handleSelectFree}
              disabled={checkoutBusy}
            >
              <span>{plans.free.ctaText}</span>
              <ArrowRightIcon className="size-4" />
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
