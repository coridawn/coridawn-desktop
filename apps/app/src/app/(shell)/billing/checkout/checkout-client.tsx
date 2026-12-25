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
  DialogFooter,
  DialogHeader,
  DialogPanel,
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
  const [expressLoading, setExpressLoading] = useState(false);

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

  async function initiateCashfree(method: "upi" | "card", isExpress = false) {
    setError(null);
    if (isExpress) setExpressLoading(true);
    setSubmitting(true);

    try {
      const returnPath = hrefFor("/billing/checkout/return");
      const res = await startCheckoutAction({
        planName: plan.id,
        interval,
        paymentMethod: method,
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
      setExpressLoading(false);
    }
  }

  function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    void initiateCashfree(paymentMethod, false);
  }

  function handleExpressUpi() {
    setPaymentMethod("upi");
    void initiateCashfree("upi", true);
  }

  return (
    <div className="cd-motion-fade-up mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="icon"
            className="size-8 rounded-full"
            aria-label="Back to plans"
            render={<Link href={hrefFor("/billing/plans")} />}
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Checkout
          </h1>
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          {companyName}
        </span>
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-12">
        {/* Left Hosted Cashfree AutoPay Card (Shopify Checkout structure) */}
        <form
          onSubmit={handleSubscribe}
          className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 lg:col-span-7"
        >
          {/* Express Cashfree Payments UPI AutoPay Pill Button */}
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              inlineSize="fill"
              loading={expressLoading}
              disabled={submitting}
              data-testid="checkout-cashfree-upi-express"
              onClick={handleExpressUpi}
              className="cd-btn-cashfree h-11 rounded-full border-0 text-sm font-semibold"
            >
              <WalletIcon className="size-4" aria-hidden="true" />
              <span>Cashfree Payments</span>
              <Badge
                variant="secondary"
                className="ms-1 bg-card text-foreground font-semibold"
              >
                UPI AutoPay
              </Badge>
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              One-tap automatic mandate via GPay, PhonePe, Paytm, or BHIM
            </p>
          </div>

          {/* Hairline OR Divider */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            <span>or choose payment rail</span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>

          {/* Centered Segmented Rail Picker */}
          <div className="flex justify-center">
            <Tabs
              value={paymentMethod}
              onValueChange={(v) => {
                if (v === "upi" || v === "card") setPaymentMethod(v);
              }}
            >
              <TabsList className="rounded-full bg-surface-secondary p-1">
                <TabsTab
                  value="card"
                  className="rounded-full px-4 transition-colors"
                >
                  Card / e-NACH
                </TabsTab>
                <TabsTab
                  value="upi"
                  className="rounded-full px-4 transition-colors"
                >
                  UPI AutoPay
                </TabsTab>
              </TabsList>
            </Tabs>
          </div>

          {/* Animated Rail Description Panel */}
          <div
            key={paymentMethod}
            className="cd-motion-slide-swap flex flex-col gap-3 rounded-xl bg-surface-subdued p-4"
          >
            <div className="flex items-start gap-3">
              {paymentMethod === "upi" ? (
                <WalletIcon
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              ) : (
                <CreditCardIcon
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              )}
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-foreground">
                  {paymentMethod === "upi"
                    ? "Approve mandate in your UPI app"
                    : "Complete 3DS Card or Bank e-NACH verification"}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {paymentMethod === "upi"
                    ? "Launches Cashfree's RBI-compliant checkout where you select your UPI app or enter your VPA safely to authorize automatic renewals."
                    : "Opens Cashfree's encrypted mandate flow supporting Visa, Mastercard, RuPay standing instructions, and bank e-NACH."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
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
              className="cd-motion-fade-up rounded-xl bg-fill-critical-soft px-4 py-3 text-xs text-fill-critical-soft-foreground"
            >
              {error}
            </div>
          )}

          {completedMessage && (
            <div
              role="status"
              className="cd-motion-fade-up flex items-center gap-2 rounded-xl bg-badge-success px-4 py-3 text-xs text-badge-success-foreground"
            >
              <CheckCircle2Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{completedMessage}</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <Button
              type="submit"
              variant="primary"
              inlineSize="fill"
              loading={submitting && !expressLoading}
              disabled={expressLoading}
              data-testid="checkout-submit-btn"
              className="h-11 text-sm font-semibold"
            >
              Subscribe · {formatINR(dueToday.toFixed(2))}
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-center text-xs leading-relaxed text-muted-foreground">
              <LockIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Change or cancel anytime before {renewalDateStr}. Auto-renews
                with {plan.name} plan plus applicable 18% GST.
              </span>
            </p>
          </div>
        </form>

        {/* Right Borderless Summary Column (clean editorial canvas layout) */}
        <aside className="flex flex-col gap-6 py-1 lg:col-span-5">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Summary
            </span>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {plan.name} plan
              </h2>
              <span
                key={`price-${interval}`}
                className="cd-motion-fade-up text-sm font-medium tabular-nums text-foreground"
              >
                {formatINR(
                  String(
                    interval === "yearly"
                      ? plan.yearlyPrice
                      : plan.monthlyPrice,
                  ),
                )}
                /{interval === "yearly" ? "yr" : "mo"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Badge variant="success-light">14-day trial</Badge>
              <span className="text-xs text-muted-foreground">
                {plan.limitsSummary}
              </span>
            </div>
            {!promoEligible && promoIneligibleReason && (
              <p className="text-xs text-muted-foreground">
                {promoIneligibleReason}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-y border-border py-3.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                Yearly billing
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

          {/* Crisp Vertical Billing Timeline */}
          <div
            key={`timeline-${interval}`}
            className="cd-motion-fade-up relative flex flex-col gap-5 ps-6 before:absolute before:bottom-2 before:start-1.5 before:top-2 before:w-px before:bg-border"
          >
            <div className="relative flex items-baseline justify-between gap-3">
              <span className="absolute -start-6 top-1 size-3 rounded-full bg-primary ring-4 ring-page-bg" />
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
              <span className="absolute -start-6 top-1 size-3 rounded-full border-2 border-border-strong bg-page-bg" />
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

          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <div className="flex items-center justify-between text-xs">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setGstDialogOpen(true)}
                className="px-0 text-primary underline decoration-border-strong underline-offset-4 hover:bg-transparent hover:underline"
              >
                GST tax invoice included
              </Button>
              <span className="text-muted-foreground">SAC 998313 (18%)</span>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">
                  Amount due today
                </span>
                <span className="text-xs text-muted-foreground">
                  Incl. applicable taxes
                </span>
              </div>
              <span
                key={`due-${interval}`}
                className="cd-motion-fade-up text-xl font-semibold tracking-tight tabular-nums text-foreground"
              >
                {formatINR(dueToday.toFixed(2))}
              </span>
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={gstDialogOpen} onOpenChange={setGstDialogOpen}>
        <DialogPopup size="sm">
          <DialogHeader>
            <DialogTitle>SAC 998313 GST Tax Invoice &amp; ITC</DialogTitle>
          </DialogHeader>
          <DialogPanel className="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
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
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setGstDialogOpen(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
