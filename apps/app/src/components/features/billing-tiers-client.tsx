"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import {
  AI_BOOSTER_CREDITS,
  AI_BOOSTER_PRICE_INR,
  BILLING_TIERS,
  GST_RATE_PERCENT,
} from "@/features/billing/tiers";
import { useCompanyHref } from "@/lib/company-urls";

const TIER_ORDER = [
  "launch",
  "starter",
  "growth",
  "scale_erp",
  "ca_partner_portal",
] as const;

export function BillingTiersClient({
  currentPlanName = "Launch",
}: {
  currentPlanName?: string;
}) {
  const hrefFor = useCompanyHref();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Billing, Plans &amp; AI Credits
            </h1>
            <Badge variant="success-light">Current: {currentPlanName}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Transparent annual Cashfree plans with included AI credits and a
            free CA Partner Portal. All amounts exclude {GST_RATE_PERCENT}% GST.
          </p>
        </div>
        <Button
          render={<Link href={hrefFor("/billing")} />}
          size="sm"
          variant="secondary"
        >
          Manage Subscription
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {TIER_ORDER.map((id) => {
          const tier = BILLING_TIERS[id];
          const isFree = tier.annualPriceInr === "0.00";
          return (
            <Card key={tier.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-sm font-semibold">
                    {tier.name}
                  </CardTitle>
                  {tier.multiClientWorkspace ? (
                    <Badge variant="info-light">Partner Portal</Badge>
                  ) : tier.id === "growth" ? (
                    <Badge variant="success-light">Popular</Badge>
                  ) : null}
                </div>
                <CardDescription className="text-base font-semibold text-foreground tabular-nums">
                  {isFree ? "₹0" : `₹${tier.annualPriceInr} / yr`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-xs text-muted-foreground">
                <div>
                  Included AI credits:{" "}
                  <strong className="text-foreground tabular-nums">
                    {tier.includedAiCreditsPerYear.toLocaleString("en-IN")} / yr
                  </strong>
                </div>
                <div>
                  Companies:{" "}
                  <strong className="text-foreground">
                    {tier.maxCompanies ?? "Unlimited"}
                  </strong>
                </div>
                <div>
                  Users:{" "}
                  <strong className="text-foreground">
                    {tier.maxUsers ?? "Unlimited"}
                  </strong>
                </div>
                {tier.annualTurnoverCapInr ? (
                  <div>
                    Turnover guardrail: ₹{tier.annualTurnoverCapInr} / yr
                  </div>
                ) : null}
                {tier.readAuditOnly ? (
                  <div>External CA Read-Audit access included</div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}

        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="text-sm font-semibold">
                AI Credit Booster
              </CardTitle>
              <Badge variant="ai-light">Top-up</Badge>
            </div>
            <CardDescription className="text-base font-semibold text-foreground tabular-nums">
              ₹{AI_BOOSTER_PRICE_INR} / {AI_BOOSTER_CREDITS} credits
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            One-time booster pack metered atomically through{" "}
            <code className="text-foreground">ai_credit_ledger</code> for high
            volume Paper-to-Books and Copilot workloads.
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
