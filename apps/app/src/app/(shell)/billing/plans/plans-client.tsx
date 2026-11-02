"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckIcon,
  XIcon,
  SparklesIcon,
  ChevronLeftIcon,
  ArrowRightIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { BILLING_PLANS, type BillingInterval, type PlanDefinition } from "@/modules/billing/types";
import { CheckoutDialog } from "@/modules/billing/checkout-dialog";

export function PlansClient({ currentPlanId = "starter" }: { currentPlanId?: string }) {
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  const [checkoutPlan, setCheckoutPlan] = useState<PlanDefinition | null>(null);

  return (
    <div className="space-y-10 pb-16">
      {/* Top Header & Interval Switch */}
      <div className="text-center space-y-4 max-w-2xl mx-auto pt-4">
        <Link
          href="/billing"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
        >
          <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
          Back to Billing
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Simple, transparent pricing
        </h1>
        <p className="text-sm text-text-secondary">
          Pick the plan that fits your business stage. Every plan includes a 14-day free Pro trial.
        </p>

        {/* Monthly / Annual Toggle */}
        <div className="inline-flex items-center p-1 rounded-full border border-border bg-surface-subdued">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setInterval("monthly")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setInterval("monthly");
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all ${
              interval === "monthly"
                ? "bg-card text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Monthly billing
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => setInterval("yearly")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setInterval("yearly");
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all flex items-center gap-1.5 ${
              interval === "yearly"
                ? "bg-card text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>Annual billing</span>
            <Badge variant="outline" size="sm" className="bg-emerald-500/10 text-emerald-600 border-0 font-medium">
              Save 20%
            </Badge>
          </div>
        </div>
      </div>

      {/* 4-Tier Pricing Cards Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 items-stretch">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const price = interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
          const intervalLabel = interval === "yearly" ? "/ year" : "/ month";

          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-6 flex flex-col justify-between transition-all relative bg-card ${
                plan.highlighted
                  ? "border-primary shadow-popover ring-1 ring-primary"
                  : "border-border shadow-card hover:border-border"
              }`}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge variant="outline" size="sm" className="bg-primary text-primary-foreground font-semibold px-2.5 shadow-xs">
                    {plan.badge}
                  </Badge>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-foreground">{plan.name}</h2>
                    {isCurrent && (
                      <Badge variant="outline" size="sm" className="bg-surface-subdued text-text-secondary">
                        Current
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-text-secondary min-h-[32px]">
                    {plan.description}
                  </p>
                </div>

                <div className="py-2 border-y border-border">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
                      {price}
                    </span>
                    {plan.id !== "enterprise" && (
                      <span className="text-xs text-muted-foreground">{intervalLabel}</span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-secondary mt-1">
                    {plan.limitsSummary}
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                    Key features
                  </span>
                  <ul className="space-y-2 text-xs">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.name}
                        className={`flex items-start gap-2 ${
                          feature.included ? "text-foreground" : "text-muted-foreground/60"
                        }`}
                      >
                        {feature.included ? (
                          <CheckIcon
                            className={`size-3.5 shrink-0 mt-0.5 ${
                              feature.highlight ? "text-primary font-bold" : "text-emerald-600"
                            }`}
                            aria-hidden="true"
                          />
                        ) : (
                          <XIcon className="size-3.5 shrink-0 mt-0.5 text-muted-foreground/40" aria-hidden="true" />
                        )}
                        <span className={feature.highlight ? "font-semibold text-foreground" : ""}>
                          {feature.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-6 mt-6 border-t border-border">
                {isCurrent ? (
                  <Button
                    variant="outline"
                    size="default"
                    disabled
                    className="w-full justify-center h-10 text-xs font-medium"
                  >
                    Active plan
                  </Button>
                ) : plan.id === "enterprise" ? (
                  <Button
                    variant="outline"
                    size="default"
                    render={<Link href="mailto:sales@indisoftpro.com?subject=Enterprise%20Inquiry" />}
                    className="w-full justify-center h-10 text-xs font-semibold"
                  >
                    Contact sales
                  </Button>
                ) : (
                  <Button
                    primaryCta={plan.highlighted}
                    variant={plan.highlighted ? "default" : "outline"}
                    size="default"
                    onClick={() => setCheckoutPlan(plan)}
                    className="w-full justify-center h-10 text-xs font-semibold gap-1.5"
                  >
                    <span>{plan.ctaText}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Feature Comparison Matrix */}
      <div className="space-y-4 pt-6">
        <div className="text-center space-y-1">
          <h2 className="text-xl font-semibold text-foreground">
            Compare plan capabilities
          </h2>
          <p className="text-xs text-text-secondary">
            Detailed breakdown of limits, tax modules, and automation tools across all tiers.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader className="bg-surface-subdued">
              <TableRow>
                <TableHead className="w-[30%]">Feature / Limit</TableHead>
                <TableHead className="text-center">Starter</TableHead>
                <TableHead className="text-center">Growth</TableHead>
                <TableHead className="text-center font-semibold text-foreground">Pro</TableHead>
                <TableHead className="text-center">Enterprise</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow>
                <TableCell className="font-medium">User accounts</TableCell>
                <TableCell className="text-center">1 user</TableCell>
                <TableCell className="text-center">3 users</TableCell>
                <TableCell className="text-center font-medium">10 users</TableCell>
                <TableCell className="text-center">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Monthly entries</TableCell>
                <TableCell className="text-center">100 / mo</TableCell>
                <TableCell className="text-center">1,000 / mo</TableCell>
                <TableCell className="text-center font-medium text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Inventory items</TableCell>
                <TableCell className="text-center">100 items</TableCell>
                <TableCell className="text-center">2,500 items</TableCell>
                <TableCell className="text-center font-medium text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Sidekick AI assistant</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center">50 queries / mo</TableCell>
                <TableCell className="text-center font-medium text-primary">Unlimited</TableCell>
                <TableCell className="text-center font-medium text-primary">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">GST E-invoicing & E-way bills</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center">100 / mo</TableCell>
                <TableCell className="text-center font-medium text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Bank statement reconciliation</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center">CSV import</TableCell>
                <TableCell className="text-center font-medium">Auto-match feeds</TableCell>
                <TableCell className="text-center font-medium">Direct API</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Dedicated support</TableCell>
                <TableCell className="text-center">Community</TableCell>
                <TableCell className="text-center">Email</TableCell>
                <TableCell className="text-center font-medium">Priority WhatsApp</TableCell>
                <TableCell className="text-center font-medium">Dedicated CA Manager</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Checkout Dialog */}
      {checkoutPlan && (
        <CheckoutDialog
          open={Boolean(checkoutPlan)}
          onOpenChange={(open) => !open && setCheckoutPlan(null)}
          plan={checkoutPlan}
          interval={interval}
          onSuccess={() => {
            // refresh
          }}
        />
      )}
    </div>
  );
}
