"use client";

import { useState } from "react";
import { Dialog, DialogPopup, DialogTitle } from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import {
  CheckIcon,
  LockIcon,
  SparklesIcon,
  CreditCardIcon,
  PhoneIcon,
  BuildingIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import type { PlanDefinition, BillingInterval } from "./types";

export interface CheckoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: PlanDefinition;
  interval: BillingInterval;
  onSuccess?: () => void;
}

export function CheckoutDialog({
  open,
  onOpenChange,
  plan,
  interval,
  onSuccess,
}: CheckoutDialogProps) {
  const [method, setMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const price = interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
  const isYearly = interval === "yearly";
  const intervalLabel = isYearly ? "year" : "month";

  const handleSubscribe = async () => {
    setSubmitting(true);
    // Simulate authorization / Cashfree drop-in checkout flow
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setSubmitting(false);
    setConfirmed(true);
    setTimeout(() => {
      onSuccess?.();
      onOpenChange(false);
      setConfirmed(false);
    }, 1500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-3xl overflow-hidden p-0 border border-border bg-card shadow-popover">
        <div className="grid md:grid-cols-[1.1fr_1.3fr]">
          {/* Left Panel: Plan Summary & Value */}
          <div className="bg-surface-subdued p-6 border-b md:border-b-0 md:border-r border-border flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Badge variant="outline" size="sm" className="bg-card font-medium">
                  14-Day Free Trial
                </Badge>
                {isYearly && (
                  <Badge variant="outline" size="sm" className="bg-card text-emerald-600 font-medium">
                    Save 20%
                  </Badge>
                )}
              </div>

              <div>
                <h3 className="text-xl font-semibold text-foreground tracking-tight">
                  {plan.name} Plan
                </h3>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-foreground tabular-nums">
                    {price}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / {intervalLabel}
                  </span>
                </div>
                <p className="mt-2 text-xs text-text-secondary leading-relaxed">
                  {plan.description}
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Included in this plan
                </span>
                <ul className="space-y-2 text-xs">
                  {plan.features.slice(0, 5).map((f) => (
                    <li key={f.name} className="flex items-center gap-2 text-foreground">
                      <CheckIcon className="size-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>{f.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <LockIcon className="size-3.5 text-emerald-600" aria-hidden="true" />
                <span>Cancel or switch anytime</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-normal">
                No questions asked. Upgrades take effect immediately; downgrades activate at the end of the billing period.
              </p>
            </div>
          </div>

          {/* Right Panel: Payment Method & Authorization */}
          <div className="p-6 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <DialogTitle className="text-sm font-semibold text-foreground">
                  Complete authorization
                </DialogTitle>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close dialog"
                  className="size-7"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>

              {confirmed ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                    <CheckIcon className="size-6" aria-hidden="true" />
                  </div>
                  <h4 className="text-base font-semibold text-foreground">
                    Subscription activated!
                  </h4>
                  <p className="text-xs text-muted-foreground max-w-xs">
                    Your {plan.name} plan is now active. All entitlements and features have been unlocked.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      Choose payment mandate
                    </span>
                    <div className="grid gap-2">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setMethod("upi")}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setMethod("upi");
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                          method === "upi"
                            ? "border-primary bg-surface-subdued ring-1 ring-primary"
                            : "border-border bg-card hover:bg-surface-hover"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <PhoneIcon className="size-4 text-primary" aria-hidden="true" />
                          <div>
                            <span className="font-semibold text-foreground block">UPI Autopay</span>
                            <span className="text-[11px] text-muted-foreground">Google Pay, PhonePe, Paytm, BHIM</span>
                          </div>
                        </div>
                        <Badge variant="outline" size="sm" className="bg-card text-emerald-600">
                          Recommended
                        </Badge>
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setMethod("card")}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setMethod("card");
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                          method === "card"
                            ? "border-primary bg-surface-subdued ring-1 ring-primary"
                            : "border-border bg-card hover:bg-surface-hover"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <CreditCardIcon className="size-4 text-foreground" aria-hidden="true" />
                          <div>
                            <span className="font-semibold text-foreground block">Credit / Debit Card</span>
                            <span className="text-[11px] text-muted-foreground">Visa, Mastercard, RuPay recurring</span>
                          </div>
                        </div>
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setMethod("netbanking")}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setMethod("netbanking");
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                          method === "netbanking"
                            ? "border-primary bg-surface-subdued ring-1 ring-primary"
                            : "border-border bg-card hover:bg-surface-hover"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <BuildingIcon className="size-4 text-foreground" aria-hidden="true" />
                          <div>
                            <span className="font-semibold text-foreground block">NetBanking e-Mandate</span>
                            <span className="text-[11px] text-muted-foreground">HDFC, ICICI, SBI, Axis, Kotak</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-border text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Subscription fee</span>
                      <span className="tabular-nums font-medium text-foreground">{price}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>GST (18%)</span>
                      <span className="text-emerald-600 font-medium">Included</span>
                    </div>
                    <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border">
                      <span>Total due now</span>
                      <span className="tabular-nums text-sm">{price}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {!confirmed && (
              <div className="space-y-2">
                <Button
                  primaryCta
                  size="default"
                  onClick={handleSubscribe}
                  disabled={submitting}
                  className="w-full justify-center h-10 gap-2"
                >
                  {submitting ? (
                    <>
                      <Spinner className="size-4" aria-hidden="true" />
                      Connecting with Cashfree…
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="size-4" aria-hidden="true" />
                      Authorize {price} / {intervalLabel}
                    </>
                  )}
                </Button>
                <p className="text-[10px] text-center text-muted-foreground">
                  Secured by Cashfree Payments · RBI Recurring Mandate Compliant
                </p>
              </div>
            )}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
