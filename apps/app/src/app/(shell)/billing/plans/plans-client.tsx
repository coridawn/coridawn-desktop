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

export function PlansClient({
  currentPlanId = "starter",
}: {
  currentPlanId?: string;
}) {
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("yearly");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPlanId, setModalPlanId] = useState<
    "starter" | "growth" | "pro" | "enterprise"
  >("growth");

  function handleSelectPlan(
    planId: "starter" | "growth" | "pro" | "enterprise",
  ) {
    setModalPlanId(planId);
    setModalOpen(true);
  }

  return (
    <div className="space-y-10 pb-16">
      {/* Top Header & Breadcrumb (Twin 07) */}
      <div className="space-y-4 max-w-3xl mx-auto text-center pt-2">
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Link
            href="/billing"
            className="hover:text-foreground transition-colors"
          >
            Plan
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">Select plan</span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Select a plan for your business
        </h1>
        <p className="text-sm text-text-secondary max-w-xl mx-auto leading-relaxed">
          Scale your business with transparent accounting, stock, and statutory
          GST tiers. Try any paid plan free for 14 days with zero risk.
        </p>

        {/* Monthly vs Yearly Billing Switcher */}
        <div className="pt-2 flex justify-center">
          <div className="inline-flex items-center p-1 rounded-xl bg-surface-secondary border border-border">
            <Button
              aria-pressed={billingInterval === "monthly"}
              type="button"
              onClick={() => setBillingInterval("monthly")}
              variant={billingInterval === "monthly" ? "secondary" : "ghost"}
              className={`px-4 rounded-control transition-colors ${
                billingInterval === "monthly"
                  ? "bg-card text-foreground shadow-100 font-semibold"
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
              className={`px-4 rounded-control text-label font-medium transition-colors flex items-center gap-1.5 ${
                billingInterval === "yearly"
                  ? "bg-card text-foreground shadow-100 font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>Yearly billing</span>
              <span className="text-badge bg-badge-success text-badge-success-foreground px-1.5 py-0.5 rounded-full font-semibold">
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
          const price =
            billingInterval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;

          return (
            <div
              key={plan.id}
              className={`rounded-card border-0 p-[var(--space-gutter)] flex flex-col justify-between transition-colors relative bg-card ${
                plan.highlighted
                  ? "shadow-popover ring-1 ring-primary"
                  : "shadow-container"
              }`}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge
                    variant="default"
                    size="sm"
                    className="font-semibold px-2.5 shadow-100"
                  >
                    {plan.badge}
                  </Badge>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-heading-sm text-foreground">
                      {plan.name}
                    </h2>
                    {isCurrent && (
                      <Badge variant="neutral" size="sm">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-caption min-h-[32px] leading-relaxed">
                    {plan.description}
                  </p>
                </div>

                {/* Price Display */}
                <div className="py-3 border-y border-border">
                  <div className="flex items-baseline gap-1">
                    <span className="text-title tracking-tight text-foreground tabular-nums">
                      {price === 0 ? "Free" : formatINR(String(price))}
                    </span>
                    {price > 0 && (
                      <span className="text-caption font-normal">/ mo</span>
                    )}
                  </div>
                  <p className="text-caption mt-1">
                    {price === 0
                      ? "Free forever with core accounting"
                      : billingInterval === "yearly"
                        ? `Billed annually at ${formatINR(String(price * 12))}/yr`
                        : "Billed monthly, cancel anytime"}
                  </p>
                  <p className="text-caption text-primary font-medium mt-0.5">
                    {plan.limitsSummary}
                  </p>
                </div>

                {/* Features list */}
                <div className="space-y-2.5 pt-1">
                  <span className="text-caption font-semibold uppercase tracking-wider">
                    Included features
                  </span>
                  <ul className="space-y-2 text-xs">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.name}
                        className={`flex items-start gap-2 ${
                          feature.included
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }`}
                      >
                        {feature.included ? (
                          <CheckIcon
                            className={`size-3.5 shrink-0 mt-0.5 ${
                              feature.highlight
                                ? "text-primary font-bold"
                                : "text-success"
                            }`}
                            aria-hidden="true"
                          />
                        ) : (
                          <XIcon
                            className="size-3.5 shrink-0 mt-0.5 text-muted-foreground"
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
                    className={`w-full justify-center gap-1.5 ${
                      plan.highlighted
                        ? "bg-primary text-primary-foreground shadow-100"
                        : ""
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

        <div className="overflow-hidden rounded-card border-0 bg-card shadow-container">
          <Table>
            <TableHeader className="bg-surface-subdued">
              <TableRow>
                <TableHead className="w-[30%]">Feature / Limit</TableHead>
                <TableHead className="text-center">Starter</TableHead>
                <TableHead className="text-center font-semibold text-foreground">
                  Growth (Most Popular)
                </TableHead>
                <TableHead className="text-center">Business</TableHead>
                <TableHead className="text-center">
                  Practice / Enterprise
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow>
                <TableCell className="font-medium">
                  Companies / GSTINs
                </TableCell>
                <TableCell className="text-center">1 Company</TableCell>
                <TableCell className="text-center font-medium">
                  Up to 3 Companies
                </TableCell>
                <TableCell className="text-center font-medium">
                  Up to 10 Companies
                </TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">
                  50 Client Companies
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  User accounts & roles
                </TableCell>
                <TableCell className="text-center">1 user</TableCell>
                <TableCell className="text-center font-medium">
                  5 users
                </TableCell>
                <TableCell className="text-center font-medium">
                  15 users
                </TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">
                  Unlimited
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Sales, Purchase & Accounting Books
                </TableCell>
                <TableCell className="text-center">Unlimited</TableCell>
                <TableCell className="text-center">Unlimited</TableCell>
                <TableCell className="text-center">Unlimited</TableCell>
                <TableCell className="text-center">Unlimited</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Inventory & Multi-Branch Tracking
                </TableCell>
                <TableCell className="text-center text-muted-foreground">
                  Basic
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  Batches, Warehouses & Alerts
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  Multi-Branch & Cost Centers
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  Multi-Entity Portal
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Assistant AI & Receipt OCR
                </TableCell>
                <TableCell className="text-center">50 / mo</TableCell>
                <TableCell className="text-center font-semibold text-primary">
                  500 / mo
                </TableCell>
                <TableCell className="text-center font-semibold text-primary">
                  Unlimited
                </TableCell>
                <TableCell className="text-center font-semibold text-primary">
                  Unlimited
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  GST Exports, E-Invoicing (IRN) & E-Way Bills
                </TableCell>
                <TableCell className="text-center">GSTR-1/2B/3B</TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">
                  1-Click IRN & E-Way Bill
                </TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">
                  IRN + Approvals & Audit Trail
                </TableCell>
                <TableCell className="text-center font-semibold text-emerald-600">
                  Bulk GST + CA Client Portal
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Bank reconciliation & reminders
                </TableCell>
                <TableCell className="text-center text-muted-foreground">
                  —
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  Statement Import & Auto-Match
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  WhatsApp Reminders & Webhooks
                </TableCell>
                <TableCell className="text-center font-medium text-foreground">
                  API, IP Locks & Daily Backups
                </TableCell>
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
            <span>
              100% Statutory Compliant · RBI Recurring Guidelines · GST Credit
            </span>
          </div>
          <p className="text-xs text-text-secondary">
            All plans include a full tax invoice with 18% GST input credit (ITC)
            for your business. Cancel anytime with 1 click.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => handleSelectPlan("growth")}
          className="rounded-full px-5 font-semibold shrink-0"
        >
          Start 14-day Growth trial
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
