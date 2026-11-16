"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatINR } from "@indisoftpro/i18n";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  CheckIcon,
  LockIcon,
  SparklesIcon,
  TaxesIcon,
  WarehouseIcon,
  ArrowRightIcon,
  LoaderIcon,
  CheckCircle2Icon,
} from "@indisoftpro/ui/components/ui/icons";
import type { CheckoutSessionOutput } from "@indisoftpro/services";
import {
  BILLING_PLANS,
  type BillingInterval,
  type PlanDefinition,
} from "./types";
import { startCheckoutAction } from "@/app/(shell)/billing/actions";

// Module-scope trial-end reference timestamp (avoids impure clock reads during React render).
const FALLBACK_RENDER_TIME_MS = Date.now();

export interface SubscribeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlanId?: "starter" | "growth" | "pro" | "enterprise";
  trialDaysLeft?: number;
  onSuccess?: (result: CheckoutSessionOutput) => void;
}

export function SubscribeModal({
  open,
  onOpenChange,
  initialPlanId = "growth",
  trialDaysLeft = 14,
  onSuccess,
}: SubscribeModalProps) {
  const router = useRouter();
  const [selectedPlanId, setSelectedPlanId] =
    useState<PlanDefinition["id"]>(initialPlanId);
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("yearly");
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

  const currentPlan =
    BILLING_PLANS.find((p) => p.id === selectedPlanId) || BILLING_PLANS[1]!;

  // Calculate pricing
  const baseMonthly =
    billingInterval === "yearly"
      ? currentPlan.yearlyPrice
      : currentPlan.monthlyPrice;
  const subtotal =
    billingInterval === "yearly" ? baseMonthly * 12 : baseMonthly;
  const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
  const totalAmount = subtotal + gstAmount;

  // Format first charge date (14 days from today)
  const chargeDate = new Date(
    FALLBACK_RENDER_TIME_MS + 14 * 24 * 60 * 60 * 1000,
  );
  const chargeDateStr = `${String(chargeDate.getDate()).padStart(2, "0")}/${String(
    chargeDate.getMonth() + 1,
  ).padStart(2, "0")}/${chargeDate.getFullYear()}`;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await startCheckoutAction({
        planName: selectedPlanId,
        interval: billingInterval,
        paymentMethod,
        upiId: paymentMethod === "upi" ? upiId : undefined,
        returnUrl: "/billing",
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

      // If checkout URL is an external gateway redirect, navigate there
      if (res.data.paymentUrl && res.data.paymentUrl.startsWith("http")) {
        window.location.href = res.data.paymentUrl;
      } else {
        setTimeout(() => {
          onOpenChange(false);
          router.refresh();
        }, 1200);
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
          {/* Left Pane (Dark Charcoal Canvas - Ref 09 Twin) */}
          <div className="bg-shell-bg text-shell-text p-7 md:p-9 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-badge font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                  <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                  {trialDaysLeft}-day free trial · Full access
                </span>
              </div>

              <div className="space-y-2">
                <DialogTitle className="text-title font-bold tracking-tight text-shell-hover-text leading-tight">
                  Scale your accounting with Indisoftpro
                </DialogTitle>
                <p className="text-body text-shell-text leading-relaxed">
                  Start your risk-free trial today. Unlimited double-entry
                  vouchers, automated GST returns, and instant answers from your
                  AI copilot.
                </p>
              </div>

              {/* Value proposition tiles */}
              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <TaxesIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Automated GST & E-Invoicing
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      GSTR-1, GSTR-3B registers, and direct e-invoicing with QR
                      generation.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-primary/20 text-primary-foreground flex items-center justify-center shrink-0">
                    <SparklesIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Assistant AI Accounting Copilot
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      Ask questions, create voucher drafts, and generate
                      audit-ready financial reports.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-2.5 rounded-card bg-shell-nav-hover-bg border border-shell-border">
                  <div className="size-8 rounded-control bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                    <WarehouseIcon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5">
                    <h4 className="text-label font-semibold text-shell-hover-text">
                      Inventory & Multi-Location Stock
                    </h4>
                    <p className="text-caption text-shell-text-muted">
                      Real-time stock valuation, low stock alerts, and automated
                      HSN/SAC lookups.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom trust footer & plans link */}
            <div className="space-y-4 pt-4 border-t border-shell-border">
              <div className="space-y-1 text-caption text-shell-text-muted">
                <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <CheckIcon className="size-3 shrink-0" aria-hidden="true" />
                  <span>
                    No charges today · Cancel anytime with 1 click in Settings
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <LockIcon
                    className="size-3 shrink-0 text-shell-text-muted"
                    aria-hidden="true"
                  />
                  <span>
                    Statutory recurring guidelines · 256-bit TLS bank encryption
                  </span>
                </div>
              </div>

              <Link
                href="/billing/plans"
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

          {/* Right Pane (Light Card Surface - Ref 09 Twin) */}
          <div className="bg-card text-foreground p-7 md:p-9 flex flex-col justify-between space-y-6">
            <form
              onSubmit={handleSubmit}
              className="flex flex-col justify-between h-full space-y-5"
            >
              <div className="space-y-4">
                {/* Header & Billing Cycle Toggle */}
                <div className="flex items-center justify-between pb-1">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">
                      Select plan & billing
                    </h3>
                    <p className="text-xs text-text-secondary">
                      Choose cycle and payment method
                    </p>
                  </div>

                  {/* Monthly / Yearly cycle toggle */}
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
                      <span>Yearly</span>
                      <span className="text-badge bg-badge-success text-badge-success-foreground px-1.5 py-0.5 rounded-full font-semibold">
                        -20%
                      </span>
                    </Button>
                  </div>
                </div>

                {/* Plan Selection Buttons */}
                <div className="grid grid-cols-2 gap-2.5">
                  {BILLING_PLANS.filter(
                    (p) => p.id === "growth" || p.id === "pro",
                  ).map((plan) => {
                    const isSelected = selectedPlanId === plan.id;
                    const price =
                      billingInterval === "yearly"
                        ? plan.yearlyPrice
                        : plan.monthlyPrice;

                    return (
                      <Button
                        key={plan.id}
                        type="button"
                        variant="outline"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`h-auto w-full flex-col items-start justify-start text-left p-3 rounded-card transition-shadow relative ${
                          isSelected
                            ? "bg-primary/5 ring-1 ring-primary shadow-100"
                            : "bg-card"
                        }`}
                      >
                        {plan.highlighted && (
                          <div className="absolute -top-2.5 right-2">
                            <span className="text-badge font-semibold uppercase tracking-wider bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full shadow-100">
                              Most popular
                            </span>
                          </div>
                        )}
                        <div className="text-label font-semibold text-foreground">
                          {plan.name}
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

                {/* Payment Method Selector */}
                <div className="space-y-2 pt-1">
                  <span className="text-label font-medium text-foreground block">
                    Payment method
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-0.5 rounded-control bg-surface-secondary border border-border-subdued">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setPaymentMethod("upi")}
                      className={`text-label font-medium transition-colors text-center ${
                        paymentMethod === "upi"
                          ? "bg-card text-foreground shadow-100 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      UPI AutoPay
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setPaymentMethod("card")}
                      className={`text-label font-medium transition-colors text-center ${
                        paymentMethod === "card"
                          ? "bg-card text-foreground shadow-100 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Debit/Credit Card
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setPaymentMethod("netbanking")}
                      className={`text-label font-medium transition-colors text-center ${
                        paymentMethod === "netbanking"
                          ? "bg-card text-foreground shadow-100 font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Net Banking
                    </Button>
                  </div>
                </div>

                {/* Payment Details Input */}
                {paymentMethod === "upi" && (
                  <div className="space-y-1.5">
                    <span className="text-label font-medium text-foreground block">
                      UPI ID / VPA
                    </span>
                    <Input
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="username@okhdfcbank"
                      required
                    />
                    <p className="text-caption">
                      Works with Google Pay, PhonePe, Paytm, and BHIM AutoPay.
                    </p>
                  </div>
                )}

                {paymentMethod === "card" && (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <span className="text-label font-medium text-foreground block">
                        Card number
                      </span>
                      <Input
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4111 2222 3333 4444"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground block">
                          Expiry
                        </span>
                        <Input
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/YY"
                          className="h-9 text-sm"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground block">
                          CVV
                        </span>
                        <Input
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value)}
                          placeholder="123"
                          className="h-9 text-sm"
                          maxLength={4}
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === "netbanking" && (
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-foreground block">
                      Select bank
                    </span>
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
                          className={`rounded-lg border text-center font-medium transition-colors ${
                            selectedBank === bank
                              ? "border-primary bg-primary/5 text-foreground font-semibold"
                              : "border-border hover:border-foreground/30 text-muted-foreground"
                          }`}
                        >
                          {bank}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Order Summary Box */}
                <div className="p-3 rounded-xl bg-surface-subdued border border-border space-y-1.5 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      {currentPlan?.name} (
                      {billingInterval === "yearly"
                        ? "Billed yearly"
                        : "Billed monthly"}
                      )
                    </span>
                    <span className="tabular-nums font-medium text-foreground">
                      {formatINR(subtotal.toFixed(2))}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>GST (18%)</span>
                    <span className="tabular-nums font-medium text-foreground">
                      {formatINR(gstAmount.toFixed(2))}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-border/60 flex justify-between font-semibold text-foreground">
                    <span>Total due today (14-day trial)</span>
                    <span className="text-emerald-600 font-bold tabular-nums">
                      {formatINR("0.00")}
                    </span>
                  </div>
                  <p className="text-caption pt-0.5 tabular-nums">
                    First regular charge of {formatINR(totalAmount.toFixed(2))}{" "}
                    on {chargeDateStr}.
                  </p>
                </div>
              </div>

              {/* Error banner */}
              {error && (
                <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                  {error}
                </div>
              )}

              {/* Success notification */}
              {successResult && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-xs font-medium flex items-center gap-1.5">
                  <CheckCircle2Icon
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Subscription initiated successfully! Redirecting...
                  </span>
                </div>
              )}

              {/* Submit CTA */}
              <div className="space-y-2 pt-2 border-t border-border">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={loading || !!successResult}
                  className="w-full rounded-full font-semibold gap-2"
                >
                  {loading ? (
                    <>
                      <LoaderIcon
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Processing e-mandate...</span>
                    </>
                  ) : (
                    <>
                      <span>Start 14-day free trial</span>
                      <ArrowRightIcon className="size-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
                <p className="text-center text-caption leading-relaxed">
                  Secured by Cashfree Subscriptions. Recurring mandate will be
                  registered. Cancel anytime in 1 click.
                </p>
              </div>
            </form>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
