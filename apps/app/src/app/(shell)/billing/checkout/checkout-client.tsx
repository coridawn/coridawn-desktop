"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CreditCardIcon,
  LockIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyHref } from "@/lib/company-urls";
import {
  BILLING_PLANS,
  type BillingInterval,
  type PlanId,
} from "@/modules/billing/types";
import { startCheckoutAction } from "@/app/(shell)/billing/actions";

export interface CheckoutClientProps {
  initialPlanId: PlanId;
  initialInterval: BillingInterval;
  promoEligible: boolean;
  promoIneligibleReason: string | null;
  companyName: string;
  companyGstin: string | null;
  currentStatus: string;
}

export function CheckoutClient({
  initialPlanId,
  initialInterval,
  promoEligible,
  promoIneligibleReason,
  companyName,
  companyGstin,
}: CheckoutClientProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [interval, setInterval] = useState<BillingInterval>(initialInterval);
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "card">("upi");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gstDialogOpen, setGstDialogOpen] = useState(false);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  const plan =
    BILLING_PLANS.find((p) => p.id === initialPlanId) ?? BILLING_PLANS[0]!;

  const usePromo = promoEligible && interval === "monthly";
  const regularBase = new Decimal(
    interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice,
  );
  const regularGst = regularBase
    .times("0.18")
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const regularTotal = regularBase.plus(regularGst);

  const dueToday = usePromo
    ? new Decimal(plan.promoPriceInclGst).toDecimalPlaces(2)
    : regularTotal;

  const renewalDate = new Date();
  renewalDate.setDate(
    renewalDate.getDate() + (usePromo ? 14 : interval === "yearly" ? 365 : 30),
  );
  const renewalDateStr = renewalDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const returnPath = hrefFor("/billing/checkout/return");
      const res = await startCheckoutAction({
        planName: plan.id,
        interval,
        paymentMethod,
        usePromo,
        strictPromo: false,
        returnUrl: returnPath,
      });

      if (!res.ok) {
        setError(res.error || "Unable to initiate Cashfree AutoPay session.");
        return;
      }

      const data = res.data;

      if (data.providerMode === "cashfree" && data.authSessionId) {
        const { load } = await import("@cashfreepayments/cashfree-js");
        const cashfree = await load({
          mode: data.providerEnv === "production" ? "production" : "sandbox",
        });

        if (cashfree) {
          const checkoutRes = await cashfree.subscriptionsCheckout({
            subsSessionId: data.authSessionId,
            redirectTarget: "_self",
          });
          if (checkoutRes?.error?.message) {
            setError(checkoutRes.error.message);
            return;
          }
          if (checkoutRes?.redirect) {
            return;
          }
        }

        if (data.paymentUrl && /^https?:\/\//i.test(data.paymentUrl)) {
          window.location.assign(data.paymentUrl);
          return;
        }
      }

      if (
        data.paymentUrl &&
        /^https?:\/\//i.test(data.paymentUrl) &&
        !data.subscriptionId.startsWith("sub_mock_")
      ) {
        window.location.assign(data.paymentUrl);
        return;
      }

      setCompletedMessage(data.message);
      const returnUrlWithParams = `${returnPath}?subscription_id=${encodeURIComponent(data.subscriptionId)}&status=SUCCESS&mode=${data.providerMode ?? "mock"}`;
      router.push(returnUrlWithParams);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="tertiary"
          size="sm"
          render={<Link href={hrefFor("/billing/plans")} />}
        >
          <ArrowLeftIcon aria-hidden="true" />
          Back to plans
        </Button>
        <span className="text-xs text-muted-foreground">{companyName}</span>
      </div>

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Left Hosted Cashfree AutoPay Card */}
        <form
          onSubmit={handleSubscribe}
          className="lg:col-span-7 rounded-2xl bg-surface p-6 shadow-container space-y-6"
        >
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Authorize AutoPay on Cashfree
            </h1>
            <p className="text-xs text-muted-foreground">
              Choose your preferred AutoPay rail. Final authentication runs on
              Cashfree&apos;s hosted RBI-compliant checkout.
            </p>
          </div>

          <Tabs
            value={paymentMethod}
            onValueChange={(v) => {
              if (v === "upi" || v === "card") setPaymentMethod(v);
            }}
          >
            <TabsList>
              <TabsTab value="upi">UPI AutoPay</TabsTab>
              <TabsTab value="card">Card / e-NACH</TabsTab>
            </TabsList>
          </Tabs>

          <div className="rounded-xl bg-surface-subdued p-4 space-y-3">
            <div className="flex items-start gap-3">
              {paymentMethod === "upi" ? (
                <WalletIcon
                  className="size-5 text-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <CreditCardIcon
                  className="size-5 text-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {paymentMethod === "upi"
                    ? "Approve mandate in GPay, PhonePe, Paytm or BHIM"
                    : "Complete 3DS Card or Bank e-NACH verification"}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {paymentMethod === "upi"
                    ? "Clicking Continue launches Cashfree Subscriptions Checkout where you select your UPI app or VPA and approve the recurring mandate directly."
                    : "Clicking Continue opens Cashfree's encrypted mandate flow supporting Visa, Mastercard, RuPay standing instructions and e-NACH."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2Icon
                  className="size-3.5 text-success"
                  aria-hidden="true"
                />
                Zero card or VPA data stored on Coridawn
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2Icon
                  className="size-3.5 text-success"
                  aria-hidden="true"
                />
                Pause or cancel anytime in Billing
              </span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-fill-critical-soft px-4 py-3 text-xs text-fill-critical-soft-foreground"
            >
              {error}
            </div>
          )}

          {completedMessage && (
            <div
              role="status"
              className="rounded-xl bg-success/10 px-4 py-3 text-xs text-foreground flex items-center gap-2"
            >
              <CheckCircle2Icon
                className="size-4 shrink-0 text-success"
                aria-hidden="true"
              />
              <span>{completedMessage}</span>
            </div>
          )}

          <div className="space-y-3">
            <Button
              type="submit"
              variant="primary"
              inlineSize="fill"
              loading={submitting}
              data-testid="checkout-submit-btn"
            >
              Continue to Cashfree Checkout · {formatINR(dueToday.toFixed(2))}
            </Button>
            <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5 text-center">
              <LockIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Cancel anytime before {renewalDateStr} · RBI-compliant AutoPay
                mandate.
              </span>
            </p>
          </div>
        </form>

        {/* Right Summary Column */}
        <aside className="lg:col-span-5 space-y-6 rounded-2xl bg-surface p-6 shadow-container">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {plan.name} Plan
              </h2>
              <Badge variant="success-light">14-day trial</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {plan.limitsSummary}
            </p>
            {!promoEligible && promoIneligibleReason && (
              <p className="text-xs text-muted-foreground">
                {promoIneligibleReason}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 py-3 border-y border-border/60">
            <div className="space-y-0.5">
              <span className="text-sm font-medium text-foreground">
                Annual billing
              </span>
              <p className="text-xs text-muted-foreground">
                Save 2 months ({formatINR(String(plan.yearlyPrice))}/yr + GST)
              </p>
            </div>
            <Switch
              checked={interval === "yearly"}
              onCheckedChange={(checked) =>
                setInterval(checked ? "yearly" : "monthly")
              }
              aria-label="Toggle annual billing"
            />
          </div>

          <div className="space-y-4">
            <div className="relative ps-6 space-y-5 before:absolute before:start-2 before:top-2 before:bottom-2 before:w-px before:bg-border">
              <div className="relative flex items-baseline justify-between gap-3">
                <span className="absolute -start-6 top-1.5 size-3.5 rounded-full bg-primary ring-4 ring-surface" />
                <div>
                  <p className="text-sm font-medium text-foreground">Today</p>
                  <p className="text-xs text-muted-foreground">
                    {usePromo
                      ? "14-day introductory trial"
                      : interval === "yearly"
                        ? "Annual plan activation"
                        : "Monthly plan activation"}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {formatINR(dueToday.toFixed(2))}
                </span>
              </div>

              <div className="relative flex items-baseline justify-between gap-3">
                <span className="absolute -start-6 top-1.5 size-3.5 rounded-full border-2 border-border bg-surface" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {renewalDateStr}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {interval === "yearly"
                      ? "Next annual renewal"
                      : "Standard monthly renewal"}
                  </p>
                </div>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {formatINR(
                    String(
                      interval === "yearly"
                        ? plan.yearlyPrice
                        : plan.monthlyPrice,
                    ),
                  )}
                  /{interval === "yearly" ? "yr" : "mo"} + GST
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-border/60 pt-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setGstDialogOpen(true)}
                className="px-0 text-primary underline-offset-4 hover:underline hover:bg-transparent"
              >
                GST tax invoice included
              </Button>
              <span className="text-muted-foreground">SAC 998313 (18%)</span>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-foreground">
                Amount due today
              </span>
              <span className="text-xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatINR(dueToday.toFixed(2))}
              </span>
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={gstDialogOpen} onOpenChange={setGstDialogOpen}>
        <DialogPopup className="max-w-md p-6 space-y-4">
          <DialogTitle className="text-base font-semibold">
            SAC 998313 GST Tax Invoice &amp; ITC
          </DialogTitle>
          <div className="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
            <p>
              Every subscription payment generates a GST-compliant B2B/B2C tax
              invoice under{" "}
              <span className="font-medium text-foreground">SAC 998313</span>{" "}
              (IT Software as a Service, 18% GST).
            </p>
            <p>
              Supplier:{" "}
              <span className="font-medium text-foreground">
                Coridawn Technologies Private Limited
              </span>{" "}
              (GSTIN: 27AABCI1234F1Z5).
            </p>
            <p>
              Your workspace GSTIN:{" "}
              <span className="font-medium text-foreground">
                {companyGstin ||
                  "Not set yet (add in Company Settings for B2B ITC)"}
              </span>
              .
            </p>
          </div>
          <div className="flex justify-end pt-2 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setGstDialogOpen(false)}
            >
              Close
            </Button>
          </div>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
