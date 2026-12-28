"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
import { GST_STATE_MAP, validateGstin } from "@coridawn/tax";
import type { AccountBillingProfileData } from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { CheckCircle2Icon, LockIcon } from "@coridawn/ui/components/ui/icons";
import { BILLING_PLANS, type PlanId } from "@/modules/billing/types";
import { useCompanyHref } from "@/lib/company-urls";
import { updateBillingProfileAction } from "@/modules/settings/account-actions";
import { startCheckoutAction } from "@/app/(shell)/billing/actions";

const PLATFORM_STATE_CODE = "27";

const INDIAN_STATES = Array.from(GST_STATE_MAP.entries())
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export interface CheckoutClientProps {
  initialPlanId: PlanId;
  companyName: string;
  companyGstin?: string | null;
  billingProfile?: AccountBillingProfileData | null;
  isDemo?: boolean;
}

function formatWholeINR(val: string): string {
  return formatINR(val).replace(/\.00$/, "");
}

export function CheckoutClient({
  initialPlanId,
  companyName,
  companyGstin,
  billingProfile,
  isDemo = false,
}: CheckoutClientProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();

  const [legalName, setLegalName] = useState(
    billingProfile?.legalName || companyName || "",
  );
  const [gstin, setGstin] = useState(
    billingProfile?.gstin || companyGstin || "",
  );
  const [address, setAddress] = useState(billingProfile?.address || "");
  const [city, setCity] = useState(billingProfile?.city || "");
  const [pincode, setPincode] = useState(billingProfile?.pincode || "");
  const [stateCode, setStateCode] = useState(
    billingProfile?.stateCode || PLATFORM_STATE_CODE,
  );
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan =
    BILLING_PLANS.find((p) => p.id === initialPlanId) ?? BILLING_PLANS[1]!;

  const monthlyStr = new Decimal(plan.monthlyPrice).toFixed(0);
  const regularBase = new Decimal(plan.yearlyPrice).toDecimalPlaces(2);
  const isIntraState = stateCode === PLATFORM_STATE_CODE;

  const cgst = isIntraState
    ? regularBase.times("0.09").toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : new Decimal(0);
  const sgst = isIntraState
    ? regularBase.times("0.09").toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : new Decimal(0);
  const igst = isIntraState
    ? new Decimal(0)
    : regularBase.times("0.18").toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const dueToday = regularBase.plus(cgst).plus(sgst).plus(igst);

  const cleanGstin = gstin.trim().toUpperCase();
  const gstinCheck =
    cleanGstin.length === 15 ? validateGstin(cleanGstin) : null;
  const isGstinValid = Boolean(gstinCheck?.valid);

  const renewalDate = new Date();
  renewalDate.setDate(renewalDate.getDate() + 365);
  const renewalDateStr = renewalDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isDemo) {
      router.push("/companies/new");
      return;
    }

    if (legalName.trim().length < 2) {
      setError("Enter your business or legal name for the GST tax invoice.");
      return;
    }

    if (cleanGstin && !isGstinValid) {
      setError(
        gstinCheck?.reason ??
          "Enter a valid 15-character GSTIN, or leave it blank.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const saveRes = await updateBillingProfileAction({
        legalName: legalName.trim(),
        gstin: cleanGstin,
        stateCode,
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
      });
      if (!saveRes.ok) {
        setError(saveRes.error);
        return;
      }

      const returnPath = hrefFor("/billing/checkout/return");
      const res = await startCheckoutAction({
        planName: plan.id,
        interval: "yearly",
        paymentMethod: "upi",
        usePromo: false,
        strictPromo: false,
        returnUrl: returnPath,
      });

      if (!res.ok) {
        setError(res.error || "Unable to initiate Cashfree Payments session.");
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

      router.push(
        `${returnPath}?subscription_id=${encodeURIComponent(data.subscriptionId)}&status=SUCCESS&mode=${data.providerMode ?? "mock"}`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col">
      <h1 className="mb-4 text-3xl font-semibold tracking-tight text-foreground">
        Checkout
      </h1>

      {/* 2-Column Above-the-Fold Grid */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left Column — Crisp Elevated Cashfree GST Billing Card */}
        <form
          onSubmit={handleSubmit}
          className="cd-plan-card flex flex-col gap-3.5 p-5 lg:col-span-7"
        >
          {/* Compact Cashfree Payments Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
            <div className="flex items-center gap-2">
              <LockIcon className="size-4 text-primary" aria-hidden="true" />
              <span className="text-sm font-semibold text-foreground">
                Cashfree Payments
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              UPI AutoPay · Cards · NetBanking
            </span>
          </div>

          {/* Compact 4-Row Billing & Tax Profile */}
          <div className="flex flex-col gap-2.5">
            <p className="text-xs font-medium text-foreground">
              Business details for 18% GST tax invoice
            </p>

            {/* Row 1: Business / legal name | GSTIN */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="co-legal-name" className="text-xs">
                  Business / legal name
                </Label>
                <Input
                  id="co-legal-name"
                  size="md"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Sharma Trading Pvt. Ltd."
                  required
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="co-gstin" className="text-xs">
                  GSTIN (optional)
                </Label>
                <div className="relative flex items-center">
                  <Input
                    id="co-gstin"
                    size="md"
                    value={gstin}
                    onChange={(e) => {
                      const v = e.target.value.toUpperCase().slice(0, 15);
                      setGstin(v);
                      if (v.length >= 2 && GST_STATE_MAP.has(v.slice(0, 2))) {
                        setStateCode(v.slice(0, 2));
                      }
                    }}
                    placeholder="27AAAAA0000A1Z5"
                    aria-invalid={cleanGstin.length === 15 && !isGstinValid}
                    className={
                      isGstinValid
                        ? "pe-22 uppercase tabular-nums"
                        : "uppercase tabular-nums"
                    }
                  />
                  {isGstinValid && (
                    <Badge
                      variant="success-light"
                      className="pointer-events-none absolute end-2 gap-1"
                    >
                      <CheckCircle2Icon className="size-3" aria-hidden="true" />
                      <span>18% ITC</span>
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Registered address */}
            <div className="flex flex-col gap-1">
              <Label htmlFor="co-address" className="text-xs">
                Registered address
              </Label>
              <Input
                id="co-address"
                size="md"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Building, street, locality"
              />
            </div>

            {/* Row 3: City | PIN code */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="co-city" className="text-xs">
                  City
                </Label>
                <Input
                  id="co-city"
                  size="md"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Pune"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="co-pin" className="text-xs">
                  PIN code
                </Label>
                <Input
                  id="co-pin"
                  size="md"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) =>
                    setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="411014"
                  className="tabular-nums"
                />
              </div>
            </div>

            {/* Row 4: State / place of supply | Phone (+91) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="co-state" className="text-xs">
                  State / place of supply
                </Label>
                <Select
                  value={stateCode}
                  onValueChange={(v) => {
                    if (typeof v === "string") setStateCode(v);
                  }}
                >
                  <SelectTrigger id="co-state" size="md" className="w-full">
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectPopup>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="co-phone" className="text-xs">
                  Phone (optional)
                </Label>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 z-10 text-xs font-medium text-muted-foreground"
                  >
                    +91
                  </span>
                  <Input
                    id="co-phone"
                    size="md"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className="ps-11 tabular-nums"
                  />
                </div>
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}

          {/* Full-Width Tactile Pill Submit CTA */}
          <Button
            type="submit"
            variant="primary"
            shape="pill"
            inlineSize="fill"
            size="md"
            loading={submitting}
            disabled={submitting}
            data-testid="checkout-cashfree-submit"
            className="cd-btn-tactile-pill mt-1"
          >
            {isDemo
              ? "Create my real company first"
              : `Pay ${formatINR(dueToday.toFixed(2))} securely`}
          </Button>

          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            Cancel anytime before renewal. Auto-renews on {renewalDateStr} via
            Cashfree Payments.
          </p>
        </form>

        {/* Right Column — Borderless Order Summary */}
        <aside
          aria-label="Order summary"
          className="pt-1 lg:sticky lg:top-6 lg:col-span-5"
        >
          <p className="mb-3 text-xs font-medium text-muted-foreground">
            Summary
          </p>

          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-foreground">
                {plan.displayName} plan
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                {formatWholeINR(monthlyStr)}/mo × 12 months
              </p>
            </div>
            <p className="text-base font-semibold tabular-nums text-foreground">
              {formatINR(regularBase.toFixed(2))}
            </p>
          </div>

          {/* Non-Overlapping Vertical Stepped Billing Timeline */}
          <ol
            aria-label="Billing timeline"
            className="my-4 flex flex-col border-y border-border/50 py-3.5"
          >
            <li
              data-testid="timeline-step-today"
              className="cd-timeline-step"
            >
              <div className="flex flex-col items-center">
                <span
                  aria-hidden="true"
                  data-timeline-dot="today"
                  className="mt-1.5 size-2.5 shrink-0 rounded-full bg-foreground"
                />
                <span
                  aria-hidden="true"
                  className="mt-1 min-h-6 w-0.5 flex-1 bg-border"
                />
              </div>
              <div data-timeline-label="today" className="min-w-0 pb-3.5">
                <p className="text-sm font-medium text-foreground">Today</p>
                <p className="text-xs text-muted-foreground">
                  Annual plan begins
                </p>
              </div>
              <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                {formatINR(dueToday.toFixed(2))}
              </span>
            </li>

            <li
              data-testid="timeline-step-renewal"
              className="cd-timeline-step"
            >
              <div className="flex flex-col items-center">
                <span
                  aria-hidden="true"
                  data-timeline-dot="renewal"
                  className="mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-muted-foreground bg-background"
                />
              </div>
              <div data-timeline-label="renewal" className="min-w-0">
                <p className="text-sm text-foreground">{renewalDateStr}</p>
                <p className="text-xs text-muted-foreground">
                  Annual renewal (incl. GST)
                </p>
              </div>
              <span className="shrink-0 text-sm tabular-nums text-foreground">
                {formatINR(dueToday.toFixed(2))}/yr
              </span>
            </li>
          </ol>

          {/* Exact Multiplication & Tax Breakdown */}
          <div className="flex flex-col gap-2 border-b border-border/50 pb-3.5 text-xs tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">
                {plan.displayName} plan ({formatWholeINR(monthlyStr)}/mo × 12
                months)
              </span>
              <span className="text-foreground">
                {formatINR(regularBase.toFixed(2))}
              </span>
            </div>

            {isIntraState ? (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">CGST (9%)</span>
                  <span className="text-foreground">
                    {formatINR(cgst.toFixed(2))}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">SGST (9%)</span>
                  <span className="text-foreground">
                    {formatINR(sgst.toFixed(2))}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">IGST (18%)</span>
                <span className="text-foreground">
                  {formatINR(igst.toFixed(2))}
                </span>
              </div>
            )}
          </div>

          {/* Total Due Today */}
          <div className="flex items-baseline justify-between gap-2 pt-3.5">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Total due today
              </p>
              <p className="text-xs text-muted-foreground">
                18% GST tax invoice · ITC eligible
              </p>
            </div>
            <p className="tabular-nums">
              <span className="text-lg font-semibold tracking-tight text-foreground">
                {formatINR(dueToday.toFixed(2))}
              </span>
              <span className="ms-1 text-xs font-medium text-muted-foreground">
                INR
              </span>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
