"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tabs,
  TabsList,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import { CheckIcon, LockIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useCompanyHref } from "@/lib/company-urls";
import {
  BILLING_PLANS,
  type BillingInterval,
  type PlanId,
} from "@/modules/billing/types";

interface MatrixRow {
  id: string;
  group: string;
  capability: string;
  starter: string;
  growth: string;
  pro: string;
  scale: string;
}

const SHORT_SUBTITLES: Record<PlanId, string> = {
  starter: "Solo GST books, zero limits",
  growth: "E-invoicing, banking & Indi AI",
  pro: "Cost centres, budgets & approvals",
  scale: "Multi-entity audit & SQL studio",
};

const PLAN_COMPARISON_ROWS: MatrixRow[] = [
  {
    id: "companies",
    group: "Workspace",
    capability: "Companies / GSTINs",
    starter: "1 Company",
    growth: "2 Companies",
    pro: "5 Companies",
    scale: "15 Companies",
  },
  {
    id: "users",
    group: "Workspace",
    capability: "Team users + Free CA seats",
    starter: "2 users + 1 CA",
    growth: "5 users + 1 CA",
    pro: "15 users + 2 CA",
    scale: "50 users + 5 CA",
  },
  {
    id: "vouchers",
    group: "Accounting",
    capability: "Sales, Purchase & Journal Vouchers",
    starter: "Unlimited",
    growth: "Unlimited",
    pro: "Unlimited",
    scale: "Unlimited",
  },
  {
    id: "gst_einvoice",
    group: "GST & Compliance",
    capability: "GSTR-1/2B/3B, IRN & E-Way Bill",
    starter: "GSTR Reports",
    growth: "GSTR + IRN & E-Way",
    pro: "Full GST Suite",
    scale: "Full + Group Audit",
  },
  {
    id: "ai_bank",
    group: "Automation",
    capability: "Indi AI Assistant & Bank Matching",
    starter: "—",
    growth: "Included",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "cpc_budgets",
    group: "Controls",
    capability: "Cost & Profit Centres & Budgets",
    starter: "—",
    growth: "—",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "approvals",
    group: "Controls",
    capability: "PO Approvals, Multi-Godown & Recurring",
    starter: "—",
    growth: "—",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "report_studio",
    group: "Reporting",
    capability: "Report Studio",
    starter: "Standard",
    growth: "Standard",
    pro: "Visual Studio",
    scale: "Visual + SQL",
  },
];

export function PlansClient({
  currentPlanId = "starter",
  subscriptionStatus = "trialing",
  promoEligible = true,
  promoIneligibleReason = null,
}: {
  currentPlanId?: PlanId;
  subscriptionStatus?: string;
  trialDaysLeft?: number;
  promoEligible?: boolean;
  promoIneligibleReason?: string | null;
}) {
  const hrefFor = useCompanyHref();
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("monthly");

  const isActivePaid = subscriptionStatus === "active";

  const columns = useMemo<ColumnDef<DataGridFeatures, MatrixRow, unknown>[]>(
    () => [
      {
        accessorKey: "capability",
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            Capability
          </span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-24 shrink-0">
              {row.original.group}
            </span>
            <span className="text-sm font-medium text-foreground">
              {row.original.capability}
            </span>
          </div>
        ),
        size: 320,
      },
      {
        accessorKey: "starter",
        header: () => (
          <span className="text-xs font-semibold text-foreground">Starter</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm text-foreground tabular-nums">
            {row.original.starter}
          </span>
        ),
      },
      {
        accessorKey: "growth",
        header: () => (
          <span className="text-xs font-semibold text-foreground">Growth</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm text-foreground tabular-nums">
            {row.original.growth}
          </span>
        ),
      },
      {
        accessorKey: "pro",
        header: () => (
          <span className="text-xs font-semibold text-foreground">Pro</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm font-medium text-foreground tabular-nums">
            {row.original.pro}
          </span>
        ),
      },
      {
        accessorKey: "scale",
        header: () => (
          <span className="text-xs font-semibold text-foreground">Scale</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm text-foreground tabular-nums">
            {row.original.scale}
          </span>
        ),
      },
    ],
    [],
  );

  const comparisonTable = useTable({
    features: dataGridFeatures,
    data: PLAN_COMPARISON_ROWS,
    columns,
    getRowId: (row) => row.id,
  });

  return (
    <div className="space-y-10 pb-10">
      {/* Left-aligned Shopify-grade header + interval toggle */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Plans starting at ₹20
          </h1>
          <p className="text-sm text-muted-foreground">
            Start with a 14-day trial on any tier. Unlimited vouchers and free
            external CA seats included.
          </p>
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
          <TabsList>
            <TabsTab value="monthly">Monthly</TabsTab>
            <TabsTab value="yearly">
              <span>Annual</span>
              <Badge variant="success-light" size="xs" className="ms-1.5">
                Save 2 months
              </Badge>
            </TabsTab>
          </TabsList>
        </Tabs>
      </div>

      {/* 4 Relaxed Plan Cards */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4 items-stretch">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = isActivePaid && plan.id === currentPlanId;
          const regularMonthly =
            billingInterval === "yearly"
              ? Math.round(plan.yearlyPrice / 12)
              : plan.monthlyPrice;
          const showPromo = promoEligible && billingInterval === "monthly";
          const includedFeatures = plan.features.filter((f) => f.included);
          const checkoutHref = hrefFor(
            `/billing/checkout?plan=${plan.id}&interval=${billingInterval}`,
          );

          return (
            <div
              key={plan.id}
              data-testid={`plan-card-${plan.id}`}
              className={`rounded-2xl bg-surface p-6 flex flex-col gap-5 shadow-container ${
                plan.highlighted ? "ring-1 ring-primary" : ""
              }`}
            >
              {/* Title + Inline Pill + Short Subtitle */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    {plan.name}
                  </h2>
                  {isCurrent ? (
                    <Badge variant="success-light">Current plan</Badge>
                  ) : (
                    <Badge variant="success-light">14-day trial</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {SHORT_SUBTITLES[plan.id]}
                </p>
              </div>

              {/* Strikethrough Regular + Bold Promo Price */}
              <div className="space-y-1">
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

              {/* Full-width Primary Pill CTA directly below price */}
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
                  render={<Link href={checkoutHref} />}
                >
                  {showPromo
                    ? `Start for ₹${plan.promoPriceInclGst}`
                    : `Choose ${plan.name}`}
                </Button>
              )}

              {/* Positive-only hairline-separated feature list */}
              <ul className="divide-y divide-border/60 border-t border-border/60 pt-2 text-xs">
                <li className="py-2.5 flex items-start gap-2 text-foreground font-medium">
                  <CheckIcon
                    className="size-3.5 shrink-0 mt-0.5 text-success"
                    aria-hidden="true"
                  />
                  <span>{plan.limitsSummary}</span>
                </li>
                {includedFeatures.map((feature) => (
                  <li
                    key={feature.name}
                    className="py-2.5 flex items-start gap-2 text-foreground"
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

      {/* Airy Comparison Matrix */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Compare plans
          </h2>
          <p className="text-xs text-muted-foreground">
            Every tier includes full Tally/Excel import, double-entry kernel
            locks, and export ownership.
          </p>
        </div>

        <DataGrid
          table={comparisonTable}
          recordCount={PLAN_COMPARISON_ROWS.length}
          tableLayout={{
            ...RECORD_TABLE_LAYOUT,
            columnsResizable: false,
            columnsVisibility: false,
            headerBorder: false,
          }}
        >
          <DataGridContainer className="border-0 shadow-container rounded-2xl bg-surface">
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        </DataGrid>
      </div>

      {/* Bottom Trust Bar */}
      <div className="rounded-2xl bg-surface-subdued px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <LockIcon
            className="size-4 shrink-0 text-success"
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">
            18% GST Tax Invoices (SAC 998313) · Exports never locked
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
