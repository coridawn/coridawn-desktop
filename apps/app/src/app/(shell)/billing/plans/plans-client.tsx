"use client";

import { useState } from "react";
import Link from "next/link";
import { formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckIcon,
  XIcon,
  ArrowRightIcon,
  LockIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { BILLING_PLANS, type BillingInterval } from "@/modules/billing/types";
import { SubscribeModal } from "@/modules/billing/subscribe-modal";

export function PlansClient({ currentPlanId = "starter" }: { currentPlanId?: string }) {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("yearly");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPlanId, setModalPlanId] = useState<"starter" | "growth" | "pro" | "enterprise">("pro");

  function handleSelectPlan(planId: "starter" | "growth" | "pro" | "enterprise") {
    setModalPlanId(planId);
    setModalOpen(true);
  }

  return (
    <div className="space-y-10 pb-16">
      {/* Top Header & Breadcrumb (Twin 07) */}
      <div className="space-y-4 max-w-3xl mx-auto text-center pt-2">
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/billing" className="hover:text-foreground transition-colors">
            Plan
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">Select plan</span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Select a plan for your business
        </h1>
        <p className="text-sm text-text-secondary max-w-xl mx-auto leading-relaxed">
          Scale your business with transparent accounting, stock, and statutory GST tiers.
          Try any paid plan free for 14 days with zero risk.
        </p>

        {/* Monthly vs Yearly Billing Switcher */}
        <div className="pt-2 flex justify-center">
          <div className="inline-flex items-center p-1 rounded-xl bg-surface-secondary border border-border">
            <Button
              aria-pressed={billingInterval === "monthly"}
              type="button"
              onClick={() => setBillingInterval("monthly")}
              variant={billingInterval === "monthly" ? "secondary" : "ghost"}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all ${
                billingInterval === "monthly"
                  ? "bg-card text-foreground shadow-(--p-shadow-100) font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Monthly billing
            </Button>
            <Button
              aria-pressed={billingInterval === "yearly"}
              type="button"
              onClick={() => setBillingInterval("yearly")}
              variant={billingInterval === "yearly" ? "secondary" : "ghost"}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                billingInterval === "yearly"
                  ? "bg-card text-foreground shadow-(--p-shadow-100) font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>Yearly billing</span>
              <span className="text-3xs bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded-full font-bold">
                Save 20%
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* 4-Tier Pricing Cards Grid (Twin 07) */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 items-stretch max-w-7xl mx-auto">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const price = billingInterval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;

          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-6 flex flex-col justify-between transition-all relative bg-card ${
                plan.highlighted
                  ? "border-primary shadow-(--p-shadow-popover) ring-1 ring-primary"
                  : "border-border shadow-(--p-shadow-container) hover:border-foreground/20"
              }`}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge
                    variant="outline"
                    size="sm"
                    className="bg-primary text-primary-foreground font-semibold px-2.5 shadow-(--p-shadow-100)"
                  >
                    {plan.badge}
                  </Badge>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-foreground">
                      {plan.name}
                    </h2>
                    {isCurrent && (
                      <Badge variant="outline" size="sm" className="bg-surface-subdued text-text-secondary">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-text-secondary min-h-[32px] leading-relaxed">
                    {plan.description}
                  </p>
                </div>

                {/* Price Display */}
                <div className="py-3 border-y border-border">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold tracking-tight text-foreground">
                      {price === 0 ? "Free" : formatINR(String(price))}
                    </span>
                    {price > 0 && (
                      <span className="text-xs text-muted-foreground font-normal">
                        / mo
                      </span>
                    )}
                  </div>
                  <p className="text-3xs text-text-secondary mt-1">
                    {price === 0
                      ? "Free forever with core accounting"
                      : billingInterval === "yearly"
                      ? `Billed annually at ${formatINR(String(price * 12))}/yr`
                      : "Billed monthly, cancel anytime"}
                  </p>
                  <p className="text-3xs text-primary font-medium mt-0.5">
                    {plan.limitsSummary}
                  </p>
                </div>

                {/* Features list */}
                <div className="space-y-2.5 pt-1">
                  <span className="text-2xs font-semibold uppercase tracking-wider text-text-secondary">
                    Included features
                  </span>
                  <ul className="space-y-2 text-xs">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.name}
                        className={`flex items-start gap-2 ${
                          feature.included
                            ? "text-foreground"
                            : "text-muted-foreground/60"
                        }`}
                      >
                        {feature.included ? (
                          <CheckIcon
                            className={`size-3.5 shrink-0 mt-0.5 ${
                              feature.highlight
                                ? "text-primary font-bold"
                                : "text-emerald-600"
                            }`}
                            aria-hidden="true"
                          />
                        ) : (
                          <XIcon
                            className="size-3.5 shrink-0 mt-0.5 text-muted-foreground/40"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            feature.highlight
                              ? "font-semibold text-foreground"
                              : ""
                          }
                        >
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
                    Current Plan
                  </Button>
                ) : (
                  <Button
                    variant={plan.highlighted ? "default" : "outline"}
                    size="default"
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full justify-center h-10 text-xs font-semibold gap-1.5 rounded-full ${
                      plan.highlighted ? "bg-primary text-primary-foreground shadow-(--p-shadow-100)" : ""
                    }`}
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
      <div className="space-y-4 pt-8 max-w-7xl mx-auto">
        <div className="text-center space-y-1">
          <h2 className="text-xl font-semibold text-foreground">
            Compare plan capabilities
          </h2>
          <p className="text-xs text-text-secondary">
            Detailed breakdown of limits, tax modules, and automation tools
            across all tiers.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-(--p-shadow-container)">
          <Table>
            <TableHeader className="bg-surface-subdued">
              <TableRow>
                <TableHead className="w-[30%]">Feature / Limit</TableHead>
                <TableHead className="text-center">Starter</TableHead>
                <TableHead className="text-center">Growth</TableHead>
                <TableHead className="text-center font-semibold text-foreground">Pro (Recommended)</TableHead>
                <TableHead className="text-center">Enterprise</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow>
                <TableCell className="font-medium">User accounts</TableCell>
                <TableCell className="text-center">1 user</TableCell>
                <TableCell className="text-center">3 users</TableCell>
                <TableCell className="text-center font-medium">10 users</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Monthly entries</TableCell>
                <TableCell className="text-center">100 / mo</TableCell>
                <TableCell className="text-center">1,000 / mo</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Inventory items</TableCell>
                <TableCell className="text-center">100 items</TableCell>
                <TableCell className="text-center">2,500 items</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Assistant AI copilot</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center">50 queries / mo</TableCell>
                <TableCell className="text-center font-semibold text-primary">Unlimited</TableCell>
                <TableCell className="text-center font-semibold text-primary">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">GST E-invoicing (IRN) & E-way bills</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center">100 / mo</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Bank statement reconciliation
                </TableCell>
                <TableCell className="text-center text-muted-foreground">
                  —
                </TableCell>
                <TableCell className="text-center">CSV import</TableCell>
                <TableCell className="text-center font-medium text-foreground">Auto-match feeds</TableCell>
                <TableCell className="text-center font-medium text-foreground">Direct Bank API</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Multi-location & Godown stock</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center text-muted-foreground">—</TableCell>
                <TableCell className="text-center font-medium text-foreground">Full support</TableCell>
                <TableCell className="text-center font-medium text-foreground">Full support</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Support channel</TableCell>
                <TableCell className="text-center text-muted-foreground">Community</TableCell>
                <TableCell className="text-center">Email & Chat</TableCell>
                <TableCell className="text-center font-medium">Priority WhatsApp</TableCell>
                <TableCell className="text-center font-medium">Dedicated CA Manager</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Statutory Trust & Guarantee Banner */}
      <div className="max-w-7xl mx-auto rounded-2xl border border-border bg-surface-subdued p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="space-y-1 text-center md:text-left">
          <div className="flex items-center justify-center md:justify-start gap-2 text-foreground font-semibold text-sm">
            <LockIcon className="size-4 text-emerald-600" aria-hidden="true" />
            <span>100% Statutory Compliant · RBI Recurring Guidelines · GST Credit</span>
          </div>
          <p className="text-xs text-text-secondary">
            All plans include a full tax invoice with 18% GST input credit (ITC) for your business. Cancel anytime with 1 click.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => handleSelectPlan("pro")}
          className="rounded-full px-5 h-9 font-semibold shrink-0"
        >
          Start 14-day free trial
        </Button>
      </div>

      {/* Reusable Subscribe Modal */}
      <SubscribeModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialPlanId={modalPlanId}
      />
    </div>
  );
}
