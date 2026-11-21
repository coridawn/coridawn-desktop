"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@indisoftpro/i18n";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  CheckIcon,
  LockIcon,
  SparklesIcon,
  TaxesIcon,
  WarehouseIcon,
  ArrowRightIcon,
  LoaderIcon,
  CheckCircle2Icon,
  AlertTriangleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { CheckoutSessionOutput } from "@indisoftpro/services";
import { useCompanyHref } from "@/lib/company-urls";
import { BILLING_PLANS, type BillingInterval, type PlanId } from "./types";
import { startCheckoutAction } from "@/app/(shell)/billing/actions";

const FALLBACK_RENDER_TIME_MS = Date.now();

export interface SubscribeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlanId?: PlanId | "enterprise";
  trialDaysLeft?: number;
  promoEligible?: boolean;
  promoIneligibleReason?: string | null;
  onSuccess?: (result: CheckoutSessionOutput) => void;
}

function normalizeInitialPlan(id?: PlanId | "enterprise"): PlanId {
  if (id === "enterprise" || id === "scale") return "scale";
  if (id === "growth" || id === "pro" || id === "starter") return id;
  return "pro";
}

export function SubscribeModal({
  open,
  onOpenChange,
  initialPlanId = "pro",
  trialDaysLeft = 14,
  promoEligible = true,
  promoIneligibleReason = null,
  onSuccess,
}: SubscribeModalProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>(
    normalizeInitialPlan(initialPlanId),
  );
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("monthly");
  const [usePromo, setUsePromo] = useState<boolean>(promoEligible);
  const [paymentMethod, setPaymentMethod] = useState<
    "upi" | "card" | "netbanking"
  >("upi");
  const [upiId, setUpiId] = useState("merchant@okhdfcbank");
  const [cardNumber, setCardNumber] = useState("4111 2222 3333 4444");
  const [cardExpiry, setCardExpiry] = useState("12/28");
  const [cardCvv, setCardCvv] = useState("123");
  const [selectedBank, setSelectedBank] = useState("HDFC Bank");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successResult, setSuccessResult] =
    useState<CheckoutSessionOutput | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedPlanId(normalizeInitialPlan(initialPlanId));
      setUsePromo(promoEligible);
      setError(null);
      setSuccessResult(null);
    }
  }, [open, initialPlanId, promoEligible]);

  const currentPlan =
    BILLING_PLANS.find((p) => p.id === selectedPlanId) ?? BILLING_PLANS[0]!;

  const regularSubtotal = new Decimal(
    billingInterval === "yearly"
      ? currentPlan.yearlyPrice
      : currentPlan.monthlyPrice,
  );
  const regularGst = regularSubtotal
    .times("0.18")
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const regularTotal = regularSubtotal.plus(regularGst);

  const promoGross = new Decimal(currentPlan.promoPriceInclGst).toDecimalPlaces(
    2,
  );
  const promoBase = promoGross
    .dividedBy("1.18")
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const promoTax = promoGross.minus(promoBase);

  const dueTodayTotal = usePromo && promoEligible ? promoGross : regularTotal;
  const dueTodayBase = usePromo && promoEligible ? promoBase : regularSubtotal;
  const dueTodayGst = usePromo && promoEligible ? promoTax : regularGst;

  const renewalDate = new Date(
    FALLBACK_RENDER_TIME_MS +
      (usePromo && promoEligible ? 14 : 30) * 24 * 60 * 60 * 1000,
  );
  const renewalDateStr = `${String(renewalDate.getDate()).padStart(2, "0")}/${String(
    renewalDate.getMonth() + 1,
  ).padStart(2, "0")}/${renewalDate.getFullYear()}`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const cardDigits = cardNumber.replace(/\D/g, "");
      const res = await startCheckoutAction({
        planName: selectedPlanId,
        interval: billingInterval,
        paymentMethod,
        upiId: paymentMethod === "upi" ? upiId : undefined,
        cardLast4: paymentMethod === "card" ? cardDigits.slice(-4) : undefined,
        cardBrand: paymentMethod === "card" ? "visa" : undefined,
        usePromo: usePromo && promoEligible,
        strictPromo: false,
        returnUrl: hrefFor("/billing"),
      });

      if (!res.ok) {
        setError(res.error || "Failed to start checkout. Please try again.");
        setLoading(false);
        return;
      }

      setSuccessResult(res.data);
      if (onSuccess) {
        onSuccess(res.data);
      }

      if (res.data.paymentUrl && res.data.paymentUrl.startsWith("http")) {
        window.location.href = res.data.paymentUrl;
      } else {
        setTimeout(() => {
          onOpenChange(false);
          router.refresh();
        }, 900);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during subscription.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        className="max-w-4xl lg:max-w-5xl p-0 overflow-hidden rounded-[var(--radius-modal)] border-0 bg-card shadow-dialog"
        showCloseButton={true}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 min-h-[580px]">
          {/* Left Pane (Dark Charcoal Canvas) */}
          <div className="bg-shell-bg text-shell-text p-7 md:p-9 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-badge font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                  <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                  {trialDaysLeft > 0
                    ? `${trialDaysLeft}-day free trial · Zero voucher caps`
                    : "Promo first period · Zero voucher caps"}
                </span>
              </div>

              <div className="space-y-2">
                <DialogTitle className="text-title font-bold tracking-tight text-shell-hover-text leading-tight">
                  Scale your accounting with Indisoftpro
                </DialogTitle>
                <p className="text-body text-shell-text leading-relaxed">
                  Unlimited double-entry vouchers across every tier, free
                  external CA access, statutory GST exports, and management
                  reporting.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <TaxesIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Unlimited Vouchers & Automated GST
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      Zero invoice caps on Starter, Growth, Pro, and Scale. Full
                      GSTR-1/2B/3B compliance.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-primary/20 text-primary-foreground flex items-center justify-center shrink-0">
                    <SparklesIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Free External CA Seats Included
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      Invite your Chartered Accountant or CMA auditor without
                      using paid team seats.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                    <WarehouseIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Cost Centres & Report Studio (Pro / Scale)
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      Departmental P&amp;L, budgets, cost allocations, and
                      guarded SQL BI analytics.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-shell-border">
              <div className="space-y-1 text-caption text-shell-text-muted">
                <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <CheckIcon className="size-3 shrink-0" aria-hidden="true" />
                  <span>
                    Cancel anytime · Full tax invoice with 18% GST input credit
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <LockIcon
                    className="size-3 shrink-0 text-shell-text-muted"
                    aria-hidden="true"
                  />
                  <span>
                    Cashfree Subscriptions · RBI e-mandate pre-debit notice
                  </span>
                </div>
              </div>

              <Link
                href={hrefFor("/billing/plans")}
                onClick={() => onOpenChange(false)}
                className="inline-flex items-center gap-1.5 text-label text-shell-text hover:text-shell-hover-text transition-colors group"
              >
                <span>See all plans and full feature comparison</span>
                <ArrowRightIcon
                  className="size-3 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>

          {/* Right Pane (Light Card Surface) */}
          <div className="bg-card text-foreground p-7 md:p-9 flex flex-col justify-between space-y-5">
            <form
              onSubmit={handleSubmit}
              className="flex flex-col justify-between h-full space-y-4"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-1">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">
                      Select plan & billing
                    </h3>
                    <p className="text-xs text-text-secondary">
                      Annual plan saves 2 months (10× monthly)
                    </p>
                  </div>

                  <div className="inline-flex p-0.5 rounded-control bg-surface-secondary border border-border-subdued text-label">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setBillingInterval("monthly")}
                      className={`text-label font-medium transition-colors ${
                        billingInterval === "monthly"
                          ? "bg-card text-foreground shadow-100 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Monthly
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setBillingInterval("yearly")}
                      className={`text-label font-medium transition-colors flex items-center gap-1.5 ${
                        billingInterval === "yearly"
                          ? "bg-card text-foreground shadow-100 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span>Annual</span>
                      <span className="text-badge bg-badge-success text-badge-success-foreground px-1.5 py-0.5 rounded-full font-semibold">
                        2 mo free
                      </span>
                    </Button>
                  </div>
                </div>

                {/* 4 Plan Selector Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  {BILLING_PLANS.map((plan) => {
                    const isSelected = selectedPlanId === plan.id;
                    const price =
                      billingInterval === "yearly"
                        ? Math.round(plan.yearlyPrice / 12)
                        : plan.monthlyPrice;

                    return (
                      <Button
                        key={plan.id}
                        type="button"
                        variant="outline"
                        data-testid={`modal-plan-${plan.id}`}
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`h-auto w-full flex-col items-start justify-start text-left p-3 rounded-card transition-shadow relative ${
                          isSelected
                            ? "bg-primary/5 ring-1 ring-primary shadow-100"
                            : "bg-card"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-label font-semibold text-foreground">
                            {plan.name}
                          </span>
                          <Badge variant="success-light" size="xs">
                            ₹{plan.promoPriceInclGst} promo
                          </Badge>
                        </div>
                        <div className="mt-1 flex items-baseline gap-1">
                          <span className="text-heading-sm font-bold text-foreground tabular-nums">
                            {formatINR(String(price))}
                          </span>
                          <span className="text-caption">/mo</span>
                        </div>
                      </Button>
                    );
                  })}
                </div>

                {/* Promo Option */}
                {promoEligible ? (
                  <label className="flex items-start gap-2.5 rounded-card border border-border-subdued bg-surface-subdued p-2.5 text-xs cursor-pointer">
                    <Checkbox
                      checked={usePromo}
                      onCheckedChange={(checked) =>
                        setUsePromo(Boolean(checked))
                      }
                    />
                    <span className="leading-snug text-foreground">
                      <span className="font-semibold">
                        Claim first 14-day promo for ₹
                        {currentPlan.promoPriceInclGst} (incl. GST)
                      </span>{" "}
                      — 1× per card, UPI ID, and GSTIN. Standard{" "}
                      {formatINR(
                        String(
                          billingInterval === "yearly"
                            ? currentPlan.yearlyPrice
                            : currentPlan.monthlyPrice,
                        ),
                      )}{" "}
                      + GST applies from cycle 2.
                    </span>
                  </label>
                ) : (
                  <div
                    role="status"
                    data-testid="promo-ineligible-notice"
                    className="flex items-start gap-2 rounded-card border border-warning/30 bg-warning/10 p-2.5 text-xs text-foreground"
                  >
                    <AlertTriangleIcon
                      className="size-4 shrink-0 text-warning-foreground dark:text-warning mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      {promoIneligibleReason ||
                        "Promo price already claimed — standard subscription pricing applies."}
                    </span>
                  </div>
                )}

                {/* Payment Method Selector */}
                <div className="space-y-2">
                  <span className="text-label font-medium text-foreground block">
                    Payment method
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-0.5 rounded-control bg-surface-secondary border border-border-subdued">
                    {(
                      [
                        { id: "upi", label: "UPI AutoPay" },
                        { id: "card", label: "Debit/Credit Card" },
                        { id: "netbanking", label: "Net Banking" },
                      ] as const
                    ).map((m) => (
                      <Button
                        key={m.id}
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`text-label font-medium transition-colors text-center ${
                          paymentMethod === m.id
                            ? "bg-card text-foreground shadow-100 font-semibold"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {m.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {paymentMethod === "upi" && (
                  <div className="space-y-1">
                    <span className="text-label font-medium text-foreground block">
                      UPI ID / VPA
                    </span>
                    <Input
                      aria-label="UPI ID / VPA"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="username@okhdfcbank"
                      required
                    />
                  </div>
                )}

                {paymentMethod === "card" && (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <span className="text-label font-medium text-foreground block">
                        Card number
                      </span>
                      <Input
                        aria-label="Card number"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4111 2222 3333 4444"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        aria-label="Expiry"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        placeholder="MM/YY"
                        required
                      />
                      <Input
                        aria-label="CVV"
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value)}
                        placeholder="123"
                        maxLength={4}
                        required
                      />
                    </div>
                  </div>
                )}

                {paymentMethod === "netbanking" && (
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {[
                      "HDFC Bank",
                      "ICICI Bank",
                      "State Bank of India",
                      "Axis Bank",
                    ].map((bank) => (
                      <Button
                        key={bank}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedBank(bank)}
                        className={`rounded-lg border text-center font-medium ${
                          selectedBank === bank
                            ? "border-primary bg-primary/5 text-foreground font-semibold"
                            : "border-border text-muted-foreground"
                        }`}
                      >
                        {bank}
                      </Button>
                    ))}
                  </div>
                )}

                {/* Order Summary Box */}
                <div className="p-3 rounded-xl bg-surface-subdued border border-border space-y-1.5 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      {currentPlan.name}{" "}
                      {usePromo && promoEligible
                        ? "(14-day promo)"
                        : billingInterval === "yearly"
                          ? "(Annual 10×)"
                          : "(Monthly)"}
                    </span>
                    <span className="tabular-nums font-medium text-foreground">
                      {formatINR(dueTodayBase.toFixed(2))}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>GST (18%)</span>
                    <span className="tabular-nums font-medium text-foreground">
                      {formatINR(dueTodayGst.toFixed(2))}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-border/60 flex justify-between font-semibold text-foreground">
                    <span>Due today (incl. 18% GST)</span>
                    <span className="text-success-foreground dark:text-success font-bold tabular-nums">
                      {formatINR(dueTodayTotal.toFixed(2))}
                    </span>
                  </div>
                  <p className="text-caption pt-0.5 tabular-nums">
                    Next cycle {formatINR(regularTotal.toFixed(2))} (incl. GST)
                    on {renewalDateStr}.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs"
                >
                  {error}
                </div>
              )}

              {successResult && (
                <div
                  role="status"
                  className="p-2.5 rounded-lg bg-success/10 border border-success/20 text-success-foreground dark:text-success text-xs font-medium flex items-start gap-1.5"
                >
                  <CheckCircle2Icon
                    className="size-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{successResult.message}</span>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-border">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  data-testid="subscribe-submit-btn"
                  disabled={loading || Boolean(successResult)}
                  className="w-full rounded-full font-semibold gap-2"
                >
                  {loading ? (
                    <>
                      <LoaderIcon
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Authorizing subscription...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {usePromo && promoEligible
                          ? `Activate ${currentPlan.name} for ₹${currentPlan.promoPriceInclGst}`
                          : `Subscribe to ${currentPlan.name} (${formatINR(dueTodayTotal.toFixed(2))})`}
                      </span>
                      <ArrowRightIcon className="size-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
                <p className="text-center text-caption leading-relaxed">
                  Secured by Cashfree Subscriptions · Cancel anytime in 1 click.
                </p>
              </div>
            </form>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
