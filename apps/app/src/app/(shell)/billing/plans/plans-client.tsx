"use client";

import { useState } from "react";
import Link from "next/link";
import { formatINR } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@coridawn/ui/components/ui/accordion";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import {
  CheckCircle2Icon,
  CheckIcon,
  LockIcon,
  MinusIcon,
  ReceiptIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyHref } from "@/lib/company-urls";
import {
  BILLING_PLANS,
  type BillingInterval,
  type PlanId,
} from "@/modules/billing/types";

type CellValue = boolean | string;

interface ComparisonItem {
  id: string;
  capability: string;
  starter: CellValue;
  growth: CellValue;
  pro: CellValue;
  scale: CellValue;
}

interface ComparisonGroup {
  group: string;
  rows: ComparisonItem[];
}

const SHORT_SUBTITLES: Record<PlanId, string> = {
  starter: "Solo GST books, zero limits",
  growth: "E-invoicing, banking & Scout AI",
  pro: "Cost centres, budgets & approvals",
  scale: "Multi-entity audit & SQL studio",
};

const COMPARISON_GROUPS: ComparisonGroup[] = [
  {
    group: "Workspace",
    rows: [
      {
        id: "companies",
        capability: "Companies / GSTINs",
        starter: "1",
        growth: "2",
        pro: "5",
        scale: "15",
      },
      {
        id: "users",
        capability: "Team users + Free CA seats",
        starter: "2 + 1 CA",
        growth: "5 + 1 CA",
        pro: "15 + 2 CA",
        scale: "50 + 5 CA",
      },
      {
        id: "vouchers",
        capability: "Monthly vouchers",
        starter: "Unlimited",
        growth: "Unlimited",
        pro: "Unlimited",
        scale: "Unlimited",
      },
    ],
  },
  {
    group: "Accounting & GST",
    rows: [
      {
        id: "gstr",
        capability: "GSTR-1, GSTR-2B, GSTR-3B & HSN",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        id: "einvoice",
        capability: "One-click e-Invoice (IRN) & e-Way Bill",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        id: "tally_import",
        capability: "Tally XML & Excel guided import",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
    ],
  },
  {
    group: "Automation & Controls",
    rows: [
      {
        id: "scout_ai",
        capability: "Scout AI assistant & draft parser",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        id: "bank_matching",
        capability: "Bank statement matching & reminders",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        id: "cost_centres",
        capability: "Cost & profit centres + budgets",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
      {
        id: "approvals",
        capability: "PO / SO approval workflows & multi-godown",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
    ],
  },
  {
    group: "Reporting & Support",
    rows: [
      {
        id: "visual_reports",
        capability: "Visual Report Studio & CA Audit Pack",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
      {
        id: "sql_studio",
        capability: "Guarded SQL Studio & multi-company group view",
        starter: false,
        growth: false,
        pro: false,
        scale: true,
      },
    ],
  },
];

const EVERY_PLAN_INCLUDES = [
  {
    title: "Your exports stay open forever",
    description:
      "Even if a plan is paused or cancelled, Trial Balance, Ledgers, and GSTR JSON exports remain downloadable.",
    icon: LockIcon,
  },
  {
    title: "Free external CA seats",
    description:
      "Invite your Chartered Accountant or auditor without spending paid team seats on any tier.",
    icon: CheckCircle2Icon,
  },
  {
    title: "18% GST SAC 998313 Invoices",
    description:
      "Automatic CGST+SGST or IGST tax invoices with your company GSTIN ready for B2B Input Tax Credit.",
    icon: ReceiptIcon,
  },
] as const;

const BILLING_FAQS = [
  {
    id: "trial-vs-promo",
    question: "How does the 14-day ₹20 introductory offer work?",
    answer:
      "New workspaces get a full 14-day evaluation period plus a one-time first-period promo (starting at ₹20 incl. 18% GST on Starter) when authorizing Cashfree AutoPay. Subsequent renewals bill at standard monthly or annual rates.",
  },
  {
    id: "proration",
    question: "What happens if I upgrade or switch plans mid-cycle?",
    answer:
      "Upgrades prorate unused days from your active cycle toward the new tier automatically. You can also switch between monthly and annual billing directly from checkout or Billing settings.",
  },
  {
    id: "pause-cancel",
    question: "Can I pause or cancel AutoPay at any time?",
    answer:
      "Yes. Manage AutoPay directly in Billing Settings to pause, resume, or schedule cancellation at period end with zero lock-in fees or exit penalties.",
  },
  {
    id: "gst-itc",
    question: "Will I receive a B2B GST invoice to claim Input Tax Credit?",
    answer:
      "Yes. Add your company GSTIN in Settings and every subscription payment generates a downloadable SAC 998313 GST tax invoice with Supplier GSTIN 27AABCI1234F1Z5.",
  },
] as const;

function MatrixCell({
  value,
  highlighted = false,
}: {
  value: CellValue;
  highlighted?: boolean;
}) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="inline-flex size-5 items-center justify-center rounded-full bg-foreground text-background">
        <CheckIcon className="size-3" aria-label="Included" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center">
        <MinusIcon
          className="size-4 text-muted-foreground"
          aria-label="Not included"
        />
      </span>
    );
  }
  return (
    <span
      className={
        highlighted
          ? "text-sm font-semibold tabular-nums text-foreground"
          : "text-sm tabular-nums text-foreground"
      }
    >
      {value}
    </span>
  );
}

export function PlansClient({
  currentPlanId,
  subscriptionStatus,
  trialDaysLeft = 14,
  promoEligible = true,
  promoIneligibleReason = null,
}: {
  currentPlanId: PlanId;
  subscriptionStatus: string;
  trialDaysLeft?: number;
  promoEligible?: boolean;
  promoIneligibleReason?: string | null;
}) {
  const hrefFor = useCompanyHref();
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("monthly");

  const isActivePaid = subscriptionStatus === "active";
  const isTrial =
    subscriptionStatus === "trialing" || subscriptionStatus === "setup";

  return (
    <div className="cd-motion-fade-up flex flex-col gap-10 pb-10">
      {/* Calm Value Strip & Interval Switch */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col gap-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Plans built for Indian GST books
            </h1>
            {isTrial ? (
              <Badge variant="info-light">{trialDaysLeft}d trial active</Badge>
            ) : isActivePaid ? (
              <Badge variant="success-light">
                Current: {currentPlanId.toUpperCase()}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Start with a 14-day trial on any tier. Unlimited vouchers,
            double-entry locks, and free external CA seats are included on every
            plan.
          </p>
          {isActivePaid && (
            <p className="text-xs text-muted-foreground">
              Upgrading mid-cycle automatically credits your remaining paid days
              pro-rata toward the new tier.
            </p>
          )}
          {!promoEligible && promoIneligibleReason && (
            <p className="text-xs text-muted-foreground">
              {promoIneligibleReason}
            </p>
          )}
        </div>

        <Tabs
          value={billingInterval}
          onValueChange={(v) => {
            if (v === "monthly" || v === "yearly") setBillingInterval(v);
          }}
        >
          <TabsList className="rounded-full bg-surface-secondary p-1">
            <TabsTab value="monthly" className="rounded-full">
              Monthly
            </TabsTab>
            <TabsTab value="yearly" className="rounded-full">
              <span>Annual</span>
              <Badge
                variant="success-light"
                className="ms-1.5 shrink-0 whitespace-nowrap"
              >
                Save 2 months
              </Badge>
            </TabsTab>
          </TabsList>
        </Tabs>
      </div>

      {/* 4 Plan Cards */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4 items-stretch">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = isActivePaid && plan.id === currentPlanId;
          const regularMonthly =
            billingInterval === "yearly"
              ? Math.round(plan.yearlyPrice / 12)
              : plan.monthlyPrice;
          const showPromo = promoEligible && billingInterval === "monthly";
          // Avoid duplicating limitsSummary which is rendered as the first line
          const extraFeatures = plan.features.filter(
            (f) =>
              f.included &&
              !/Company|Companies|Team Users|External CA|CA Seats/i.test(
                f.name,
              ),
          );
          const checkoutHref = hrefFor(
            `/billing/checkout?plan=${plan.id}&interval=${billingInterval}`,
          );

          return (
            <div
              key={`${plan.id}-${billingInterval}`}
              data-testid={`plan-card-${plan.id}`}
              className={`cd-motion-lift cd-motion-fade-up flex flex-col gap-5 rounded-2xl bg-card p-6 ${
                plan.highlighted
                  ? "ring-2 ring-primary"
                  : "border border-border"
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    {plan.name}
                  </h2>
                  {isCurrent ? (
                    <Badge variant="success-light">Current plan</Badge>
                  ) : plan.badge ? (
                    <Badge
                      variant={plan.highlighted ? "primary-light" : "outline"}
                    >
                      {plan.badge}
                    </Badge>
                  ) : (
                    <Badge variant="success-light">14-day trial</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {SHORT_SUBTITLES[plan.id]}
                </p>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-baseline gap-2 flex-wrap">
                  {showPromo && (
                    <span className="text-sm text-muted-foreground line-through tabular-nums">
                      {formatINR(String(regularMonthly))}
                    </span>
                  )}
                  <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {showPromo
                      ? `₹${plan.promoPriceInclGst}`
                      : formatINR(String(regularMonthly))}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    /mo + GST
                  </span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {billingInterval === "yearly"
                    ? `Billed ${formatINR(String(plan.yearlyPrice))}/yr + GST`
                    : `Then ${formatINR(String(plan.monthlyPrice))}/mo + GST`}
                </p>
              </div>

              {isCurrent ? (
                <Button
                  type="button"
                  variant="secondary"
                  inlineSize="fill"
                  disabled
                >
                  Current plan
                </Button>
              ) : (
                <Button
                  variant="primary"
                  inlineSize="fill"
                  data-testid={`choose-plan-${plan.id}`}
                  className="h-10 text-sm font-semibold"
                  render={<Link href={checkoutHref} />}
                >
                  {isActivePaid
                    ? `Switch to ${plan.name}`
                    : showPromo
                      ? `Start for ₹${plan.promoPriceInclGst}`
                      : `Choose ${plan.name}`}
                </Button>
              )}

              <ul className="flex-1 divide-y divide-border-subdued border-t border-border-subdued pt-2 text-xs">
                <li className="py-2.5 flex items-start gap-2.5 text-foreground font-medium">
                  <CheckIcon
                    className="size-3.5 shrink-0 mt-0.5 text-success"
                    aria-hidden="true"
                  />
                  <span>{plan.limitsSummary}</span>
                </li>
                {extraFeatures.map((feature) => (
                  <li
                    key={feature.name}
                    className="py-2.5 flex items-start gap-2.5 text-foreground"
                  >
                    <CheckIcon
                      className="size-3.5 shrink-0 mt-0.5 text-success"
                      aria-hidden="true"
                    />
                    <span>{feature.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* 3-Item What You Get On Every Plan */}
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Included on every plan
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {EVERY_PLAN_INCLUDES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-5"
              >
                <div className="flex items-center gap-2 text-foreground">
                  <Icon
                    className="size-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold">{item.title}</h3>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sticky Header Comparison Table Grouped Cleanly */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Compare plans
          </h2>
          <p className="text-xs text-muted-foreground">
            Transparent limits across all four tiers with zero hidden
            per-voucher charges.
          </p>
        </div>

        <Table borderless>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              <TableHead className="w-2/5 py-3.5 px-5 text-xs font-semibold text-muted-foreground">
                Capability
              </TableHead>
              <TableHead className="py-3.5 px-4 text-xs font-semibold text-foreground text-center">
                Starter
              </TableHead>
              <TableHead className="py-3.5 px-4 text-xs font-semibold text-foreground text-center">
                Growth
              </TableHead>
              <TableHead className="py-3.5 px-4 text-xs font-semibold text-primary text-center">
                Pro
              </TableHead>
              <TableHead className="py-3.5 px-4 text-xs font-semibold text-foreground text-center">
                Scale
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COMPARISON_GROUPS.map((section) => (
              <FragmentGroup key={section.group} section={section} />
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Billing FAQ Accordion */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Billing &amp; GST FAQ
          </h2>
          <p className="text-xs text-muted-foreground">
            Common questions on AutoPay mandates, GST ITC invoices, and
            cancellations.
          </p>
        </div>
        <Accordion>
          {BILLING_FAQS.map((faq) => (
            <AccordionItem key={faq.id} value={faq.id}>
              <AccordionTrigger>{faq.question}</AccordionTrigger>
              <AccordionPanel className="pb-4 text-xs leading-relaxed">
                {faq.answer}
              </AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      </div>

      {/* Bottom Trust Bar */}
      <div className="rounded-2xl bg-surface-subdued px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <WalletIcon
            className="size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">
            Cashfree UPI AutoPay &amp; Cards · 18% GST Tax Invoices (SAC 998313)
          </span>
        </div>
        <Button
          variant="secondary"
          size="sm"
          render={
            <Link
              href={hrefFor(
                `/billing/checkout?plan=starter&interval=${billingInterval}`,
              )}
            />
          }
        >
          {promoEligible ? "Start Starter for ₹20" : "Continue to checkout"}
        </Button>
      </div>
    </div>
  );
}

function FragmentGroup({ section }: { section: ComparisonGroup }) {
  return (
    <>
      <TableRow className="bg-surface-subdued hover:bg-surface-subdued">
        <TableCell
          colSpan={5}
          className="py-2 px-5 text-xs font-semibold text-muted-foreground uppercase tracking-wider"
        >
          {section.group}
        </TableCell>
      </TableRow>
      {section.rows.map((row) => (
        <TableRow key={row.id}>
          <TableCell className="py-3 px-5 text-sm font-medium text-foreground">
            {row.capability}
          </TableCell>
          <TableCell className="py-3 px-4 text-center">
            <MatrixCell value={row.starter} />
          </TableCell>
          <TableCell className="py-3 px-4 text-center">
            <MatrixCell value={row.growth} />
          </TableCell>
          <TableCell className="py-3 px-4 text-center">
            <MatrixCell value={row.pro} highlighted />
          </TableCell>
          <TableCell className="py-3 px-4 text-center">
            <MatrixCell value={row.scale} />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}
