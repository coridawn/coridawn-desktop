"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
import type { BillingViewState } from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  CheckIcon,
  LockIcon,
  ReceiptIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Illustration,
  type IllustrationName,
} from "@coridawn/ui/components/ui/illustration";
import { useCompanyHref } from "@/lib/company-urls";
import { BILLING_PLANS, PLAN_BY_ID, type PlanId } from "@/modules/billing/types";

interface PlansClientProps {
  currentPlanId: PlanId;
  viewState: BillingViewState;
  trialDaysLeft?: number;
}

interface CardFeatureItem {
  label: string;
  tooltip?: string;
}

const POSITIONING: Record<PlanId, string> = {
  starter: "For solo founders",
  growth: "For small teams",
  pro: "For growing businesses",
  scale: "For multi-entity & CA firms",
};

const CARD_FEATURES: Record<PlanId, CardFeatureItem[]> = {
  starter: [
    { label: "1 company / GSTIN" },
    { label: "2 team users" },
    {
      label: "1 free external CA seat",
      tooltip:
        "Invite your Chartered Accountant or auditor with full view and reconciliation access at zero extra seat cost.",
    },
    { label: "Unlimited GST vouchers" },
    {
      label: "GSTR-1, 2B, 3B & HSN returns",
      tooltip:
        "Auto-prepared summaries mapped directly from posted sales, purchase, and credit/debit note vouchers.",
    },
    { label: "Hands-free Scout voice billing" },
  ],
  growth: [
    { label: "Everything in Starter" },
    { label: "2 companies / GSTINs" },
    { label: "5 team users + 1 free CA" },
    {
      label: "e-Invoicing (IRN) & e-Way Bill",
      tooltip:
        "Generate IRP-registered e-Invoices and transport e-Way bills directly from your posted sales invoices.",
    },
    { label: "Bank matching & reminders" },
    { label: "Scout AI assistant" },
  ],
  pro: [
    { label: "Everything in Growth" },
    { label: "5 companies / GSTINs" },
    { label: "15 team users + 2 free CA" },
    {
      label: "Cost & profit centres",
      tooltip:
        "Track branch, project, or department profitability with optional budgets and automated cost allocations.",
    },
    { label: "PO approvals & multi-godown" },
    { label: "Visual Report Studio" },
  ],
  scale: [
    { label: "Everything in Pro" },
    { label: "15 companies / GSTINs" },
    { label: "50 team users + 5 free CA" },
    {
      label: "Guarded SQL Report Studio",
      tooltip:
        "Run read-only analytical SQL queries safely against tenant-isolated reporting views.",
    },
    { label: "Custom document types" },
    { label: "Priority archival exports" },
  ],
};

interface CompareRow {
  label: string;
  tooltip?: string;
  starter: boolean | string;
  growth: boolean | string;
  pro: boolean | string;
  scale: boolean | string;
}

const COMPARE_GROUPS: Array<{ title: string; rows: CompareRow[] }> = [
  {
    title: "Pricing",
    rows: [
      {
        label: "Effective monthly price",
        tooltip:
          "Displayed monthly equivalent rate when billed once annually via Cashfree Payments.",
        starter: `₹${PLAN_BY_ID.starter.monthlyPrice}/mo`,
        growth: `₹${PLAN_BY_ID.growth.monthlyPrice}/mo`,
        pro: `₹${PLAN_BY_ID.pro.monthlyPrice}/mo`,
        scale: `₹${PLAN_BY_ID.scale.monthlyPrice}/mo`,
      },
      {
        label: "Annual billing (× 12, excl. GST)",
        tooltip:
          "Exact annual subscription charge (monthly rate × 12) before 18% GST tax invoice.",
        starter: `${formatWholeINR(String(PLAN_BY_ID.starter.yearlyPrice))}/yr`,
        growth: `${formatWholeINR(String(PLAN_BY_ID.growth.yearlyPrice))}/yr`,
        pro: `${formatWholeINR(String(PLAN_BY_ID.pro.yearlyPrice))}/yr`,
        scale: `${formatWholeINR(String(PLAN_BY_ID.scale.yearlyPrice))}/yr`,
      },
    ],
  },
  {
    title: "Workspace & limits",
    rows: [
      {
        label: "Active companies / GSTINs",
        starter: "1",
        growth: "2",
        pro: "5",
        scale: "15",
      },
      {
        label: "Team users",
        starter: "2",
        growth: "5",
        pro: "15",
        scale: "50",
      },
      {
        label: "Free external CA seats",
        tooltip:
          "Dedicated seats for your Chartered Accountant or auditor that never count against your team user limit.",
        starter: "1 free",
        growth: "1 free",
        pro: "2 free",
        scale: "5 free",
      },
      {
        label: "Monthly GST vouchers",
        starter: "Unlimited",
        growth: "Unlimited",
        pro: "Unlimited",
        scale: "Unlimited",
      },
      {
        label: "Sample practice workspace",
        tooltip:
          "Explore realistic Indian GST data anytime — practice workspaces never count toward your company slot limit.",
        starter: "Included",
        growth: "Included",
        pro: "Included",
        scale: "Included",
      },
    ],
  },
  {
    title: "GST & compliance",
    rows: [
      {
        label: "GSTR-1, GSTR-2B, GSTR-3B & HSN",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "e-Invoicing (IRN) & e-Way Bill",
        tooltip:
          "One-click IRP invoice registration and e-Way bill generation for GST-compliant goods movement.",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "18% GST tax invoice (ITC eligible)",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
    ],
  },
  {
    title: "Accounting & controls",
    rows: [
      {
        label: "Bank matching & payment reminders",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "Scout AI assistant",
        tooltip:
          "Draft-only AI copilot for voucher entry, party lookups, and accounting explanations.",
        starter: false,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "Cost & profit centres",
        tooltip:
          "Slice P&L and expense budgets by branch, project, department, or product line.",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
      {
        label: "PO approvals & multi-godown",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
      {
        label: "Visual Report Studio",
        starter: false,
        growth: false,
        pro: true,
        scale: true,
      },
      {
        label: "Guarded SQL Report Studio",
        tooltip:
          "Safe read-only SQL editor over tenant-isolated accounting views for finance controllers and CAs.",
        starter: false,
        growth: false,
        pro: false,
        scale: true,
      },
      {
        label: "Custom document types",
        starter: false,
        growth: false,
        pro: false,
        scale: true,
      },
    ],
  },
  {
    title: "Support & migration",
    rows: [
      {
        label: "TallyPrime XML & Excel import",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "Exports stay open after cancellation",
        starter: true,
        growth: true,
        pro: true,
        scale: true,
      },
      {
        label: "Support channel",
        starter: "Email",
        growth: "Email & chat",
        pro: "Priority chat",
        scale: "Dedicated support",
      },
    ],
  },
];

interface TrustAssuranceItem {
  illustration: IllustrationName;
  icon: typeof LockIcon;
  title: string;
  description: string;
}

const TRUST_ASSURANCES: TrustAssuranceItem[] = [
  {
    illustration: "billing-cashfree-shield",
    icon: LockIcon,
    title: "Secured by Cashfree",
    description:
      "Pay safely via UPI AutoPay, Cards, or NetBanking with encrypted Cashfree checkout.",
  },
  {
    illustration: "billing-gst-invoice-itc",
    icon: ReceiptIcon,
    title: "Instant 18% GST invoice",
    description:
      "Statutory B2B GST tax invoice issued immediately for full 18% input tax credit.",
  },
  {
    illustration: "billing-flexible-plan",
    icon: RefreshCwIcon,
    title: "Flexible annual plans",
    description:
      "Upgrade anytime with prorated billing, or turn off annual renewal in one click.",
  },
  {
    illustration: "billing-tally-migration",
    icon: CheckIcon,
    title: "Free Tally & Excel import",
    description:
      "Bring existing TallyPrime XML or Excel ledgers over with zero manual re-entry.",
  },
];

function formatWholeINR(val: string): string {
  return formatINR(val).replace(/\.00$/, "");
}

function TooltipLabel({
  label,
  tooltip,
}: {
  label: string;
  tooltip?: string;
}) {
  if (!tooltip) {
    return <span>{label}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger className="inline-flex min-h-6 cursor-help items-center text-left underline decoration-dotted decoration-muted-foreground underline-offset-4 outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring">
        {label}
      </TooltipTrigger>
      <TooltipPopup side="top" className="max-w-xs text-left leading-relaxed">
        {tooltip}
      </TooltipPopup>
    </Tooltip>
  );
}

function CompareCell({ value }: { value: boolean | string }) {
  if (typeof value === "string") {
    return (
      <span className="tabular-nums text-xs font-medium text-foreground">
        {value}
      </span>
    );
  }
  if (value) {
    return (
      <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <CheckIcon className="size-3" aria-hidden="true" />
        <span className="sr-only">Included</span>
      </span>
    );
  }
  return (
    <span className="text-sm text-muted-foreground">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not included</span>
    </span>
  );
}

export function PlansClient({
  currentPlanId,
  viewState,
  trialDaysLeft = 0,
}: PlansClientProps) {
  const hrefFor = useCompanyHref();
  const isTrialing =
    viewState.kind === "TRIALING_NO_MANDATE" ||
    viewState.kind === "TRIALING_WITH_MANDATE";

  const cardsEndRef = useRef<HTMLDivElement | null>(null);
  const [pastCards, setPastCards] = useState(false);

  useEffect(() => {
    const sentinel = cardsEndRef.current;
    if (!sentinel) return;
    let scrollRoot: Element | null = sentinel.parentElement;
    while (scrollRoot) {
      const style = window.getComputedStyle(scrollRoot);
      if (style.overflowY === "auto" || style.overflowY === "scroll") break;
      scrollRoot = scrollRoot.parentElement;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const rootTop = entry.rootBounds?.top ?? 0;
        setPastCards(
          !entry.isIntersecting &&
            entry.boundingClientRect.top <= rootTop + 8,
        );
      },
      { root: scrollRoot ?? null, threshold: 0 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  function planCheckoutHref(planId: PlanId): string {
    if (viewState.kind === "DEMO") {
      return "/companies/new";
    }
    return hrefFor(`/billing/checkout?plan=${planId}&cycle=annual`);
  }

  return (
    <TooltipProvider>
      <div className="mx-auto flex max-w-6xl flex-col">
        {/* Focused Value-Driven Header */}
        <header className="flex flex-col gap-1.5">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Simple annual pricing for Indian GST books
          </h1>
          <p className="text-sm text-muted-foreground">
            Unlimited GST vouchers and free external CA access on every plan.
            Billed annually via Cashfree.
          </p>
        </header>

        {/* 4 High-Conversion Plan Cards Floating Directly on White Canvas */}
        <section
          aria-label="Annual subscription plans"
          className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          {BILLING_PLANS.map((plan) => {
            const isPaidCurrent =
              viewState.kind === "ACTIVE" && currentPlanId === plan.id;
            const isTrialOnTier = isTrialing && currentPlanId === plan.id;
            const isPopular = plan.id === "growth";
            const monthlyStr = new Decimal(plan.monthlyPrice).toFixed(0);
            const yearlyStr = new Decimal(plan.yearlyPrice).toFixed(0);
            const features = CARD_FEATURES[plan.id];

            return (
              <article
                key={plan.id}
                data-testid={`plan-card-${plan.id}`}
                className={
                  isPopular
                    ? "cd-plan-card-featured flex flex-col p-6"
                    : "cd-plan-card flex flex-col p-6"
                }
              >
                {/* 1. Header Row */}
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-foreground">
                    {plan.displayName}
                  </h2>
                  {isPaidCurrent ? (
                    <Badge variant="success-light">Current plan</Badge>
                  ) : isPopular ? (
                    <Badge variant="info-light">Most popular</Badge>
                  ) : isTrialOnTier ? (
                    <Badge variant="success-light">
                      {trialDaysLeft > 0
                        ? `${trialDaysLeft}d trial`
                        : "Active trial"}
                    </Badge>
                  ) : null}
                </div>

                {/* 2. Upright Positioning Subtitle */}
                <p className="mt-1 text-sm font-normal text-muted-foreground">
                  {POSITIONING[plan.id]}
                </p>

                {/* 3. Transparent Monthly Rate + Exact Annual Charge */}
                <div className="mt-5 mb-5 flex flex-col gap-1.5">
                  <div className="flex flex-nowrap items-baseline gap-1 whitespace-nowrap tabular-nums">
                    <span className="text-3xl leading-none font-semibold tracking-tight text-foreground">
                      {formatWholeINR(monthlyStr)}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      /mo
                    </span>
                  </div>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Billed annually at {formatWholeINR(yearlyStr)}/yr
                  </p>
                </div>

                {/* 4. Full-Width Tactile Pill CTA */}
                {isPaidCurrent ? (
                  <Button
                    type="button"
                    variant="secondary"
                    shape="pill"
                    inlineSize="fill"
                    size="md"
                    disabled
                    data-testid={`choose-plan-${plan.id}`}
                  >
                    Current plan
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    shape="pill"
                    inlineSize="fill"
                    size="md"
                    className="cd-btn-tactile-pill"
                    data-testid={`choose-plan-${plan.id}`}
                    render={<Link href={planCheckoutHref(plan.id)} />}
                  >
                    Choose {plan.displayName}
                  </Button>
                )}

                {/* 5. Crisp Scannable Feature List */}
                <ul className="mt-6 flex flex-1 flex-col divide-y divide-border/40">
                  {features.map((feat) => (
                    <li
                      key={feat.label}
                      className="py-2 text-xs leading-snug text-foreground"
                    >
                      <TooltipLabel label={feat.label} tooltip={feat.tooltip} />
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </section>

        {/* 4-Column Visual Trust & Assurances Strip */}
        <section
          aria-label="Billing assurances"
          className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {TRUST_ASSURANCES.map((item) => {
            const FallbackIcon = item.icon;
            return (
              <div
                key={item.illustration}
                className="flex flex-col items-start rounded-2xl bg-surface-subdued/40 p-5"
              >
                <Illustration
                  name={item.illustration}
                  size="xs"
                  className="h-18 w-24 object-contain"
                  fallback={
                    <div className="flex size-18 items-center justify-center rounded-2xl bg-surface-secondary text-primary">
                      <FallbackIcon className="size-6" aria-hidden="true" />
                    </div>
                  }
                />
                <h2 className="mt-3 text-sm font-semibold text-foreground">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            );
          })}
        </section>

        <p className="mt-4 text-xs text-muted-foreground">
          All prices exclude 18% GST. Sample practice workspaces never consume
          company slots.
        </p>

        {/* Sentinel watched by IntersectionObserver for sticky header swap */}
        <div ref={cardsEndRef} className="h-px" aria-hidden="true" />

        {/* Open Borderless Compare Plans Grid — Header & Cells Locked to Same Tracks */}
        <section aria-labelledby="compare-plans-heading" className="mt-12">
          <div className="max-md:overflow-x-auto">
            <div role="table" aria-label="Compare annual plans">
              {/* Sticky Header Row */}
              <div
                role="rowgroup"
                className="sticky top-0 z-20 border-b border-border/70 bg-background"
              >
                <div role="row" className="cd-compare-grid py-4">
                  <div role="columnheader" className="pe-3 text-left">
                    <h2
                      id="compare-plans-heading"
                      className="text-xl font-semibold tracking-tight text-foreground"
                    >
                      Compare plans
                    </h2>
                  </div>
                  {BILLING_PLANS.map((plan) => {
                    const isPaidCurrent =
                      viewState.kind === "ACTIVE" && currentPlanId === plan.id;
                    return (
                      <div
                        key={plan.id}
                        role="columnheader"
                        data-compare-header={plan.id}
                        className="flex justify-center px-2 text-center"
                      >
                        {pastCards ? (
                          isPaidCurrent ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              shape="pill"
                              disabled
                            >
                              Current
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              size="sm"
                              shape="pill"
                              className="cd-btn-tactile-pill"
                              render={<Link href={planCheckoutHref(plan.id)} />}
                            >
                              Choose {plan.displayName}
                            </Button>
                          )
                        ) : (
                          <span className="text-base font-semibold tracking-tight text-foreground">
                            {plan.displayName}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Comparison Groups */}
              <div role="rowgroup">
                {COMPARE_GROUPS.map((group) => (
                  <Fragment key={group.title}>
                    <div
                      role="row"
                      className="border-b border-border/50 pt-7 pb-2.5"
                    >
                      <div
                        role="cell"
                        className="text-sm font-semibold text-foreground"
                      >
                        {group.title}
                      </div>
                    </div>
                    {group.rows.map((row) => (
                      <div
                        key={row.label}
                        role="row"
                        className="cd-compare-grid border-b border-border/40 py-3"
                      >
                        <div
                          role="rowheader"
                          className="pe-3 text-left text-xs leading-snug text-foreground"
                        >
                          <TooltipLabel
                            label={row.label}
                            tooltip={row.tooltip}
                          />
                        </div>
                        <div
                          role="cell"
                          data-compare-col="starter"
                          className="flex justify-center px-2 text-center"
                        >
                          <CompareCell value={row.starter} />
                        </div>
                        <div
                          role="cell"
                          data-compare-col="growth"
                          className="flex justify-center px-2 text-center"
                        >
                          <CompareCell value={row.growth} />
                        </div>
                        <div
                          role="cell"
                          data-compare-col="pro"
                          className="flex justify-center px-2 text-center"
                        >
                          <CompareCell value={row.pro} />
                        </div>
                        <div
                          role="cell"
                          data-compare-col="scale"
                          className="flex justify-center px-2 text-center"
                        >
                          <CompareCell value={row.scale} />
                        </div>
                      </div>
                    ))}
                  </Fragment>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </TooltipProvider>
  );
}
