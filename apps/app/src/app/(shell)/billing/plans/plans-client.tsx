"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTable, type ColumnDef } from "@tanstack/react-table";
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
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useCompanyHref } from "@/lib/company-urls";
import {
  BILLING_PLANS,
  type BillingInterval,
  type PlanId,
} from "@/modules/billing/types";
import { SubscribeModal } from "@/modules/billing/subscribe-modal";

interface MatrixRow {
  id: string;
  capability: string;
  starter: string;
  growth: string;
  pro: string;
  scale: string;
}

const PLAN_COMPARISON_ROWS: MatrixRow[] = [
  {
    id: "promo",
    capability: "14-day promo price (incl. 18% GST)",
    starter: "₹20",
    growth: "₹99",
    pro: "₹199",
    scale: "₹399",
  },
  {
    id: "companies",
    capability: "Companies / GSTINs",
    starter: "1 Company",
    growth: "2 Companies",
    pro: "5 Companies",
    scale: "15 Companies",
  },
  {
    id: "users",
    capability: "Team users + Free CA seats",
    starter: "2 users + 1 free CA",
    growth: "5 users + 1 free CA",
    pro: "15 users + 2 free CA",
    scale: "50 users + 5 free CA",
  },
  {
    id: "vouchers",
    capability: "Sales, Purchase & Journal Vouchers",
    starter: "Unlimited",
    growth: "Unlimited",
    pro: "Unlimited",
    scale: "Unlimited",
  },
  {
    id: "gst_einvoice",
    capability: "GSTR-1/2B/3B, E-Invoice (IRN) & E-Way Bill",
    starter: "GSTR Reports",
    growth: "GSTR + IRN & E-Way",
    pro: "Full GST Suite",
    scale: "Full + Group Audit",
  },
  {
    id: "ai_bank",
    capability: "Indi AI Assistant & Bank Reconciliation",
    starter: "—",
    growth: "Included",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "cpc_budgets",
    capability: "Cost & Profit Centres, Budgets & Allocations",
    starter: "—",
    growth: "—",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "approvals",
    capability: "PO Approvals, Multi-Godown & Recurring",
    starter: "—",
    growth: "—",
    pro: "Included",
    scale: "Included",
  },
  {
    id: "report_studio",
    capability: "Report Studio",
    starter: "Standard Reports",
    growth: "Standard Reports",
    pro: "Visual Studio",
    scale: "Visual + Guarded SQL",
  },
];

export function PlansClient({
  currentPlanId = "starter",
  subscriptionStatus = "trialing",
  trialDaysLeft = 14,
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
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPlanId, setModalPlanId] = useState<PlanId>("pro");

  function handleSelectPlan(planId: PlanId) {
    setModalPlanId(planId);
    setModalOpen(true);
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, MatrixRow, unknown>[]>(
    () => [
      {
        accessorKey: "capability",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Feature / Limit" />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-foreground">
            {row.original.capability}
          </span>
        ),
        size: 260,
      },
      {
        accessorKey: "starter",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Starter (₹299/mo)" />
        ),
        cell: ({ row }) => (
          <span className="text-foreground">{row.original.starter}</span>
        ),
      },
      {
        accessorKey: "growth",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Growth (₹799/mo)" />
        ),
        cell: ({ row }) => (
          <span className="text-foreground">{row.original.growth}</span>
        ),
      },
      {
        accessorKey: "pro",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Pro (₹1,799/mo)" />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-foreground">
            {row.original.pro}
          </span>
        ),
      },
      {
        accessorKey: "scale",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Scale (₹3,999/mo)" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-primary">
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

  const isActivePaid = subscriptionStatus === "active";

  return (
    <div className="space-y-10 pb-16">
      <div className="space-y-4 max-w-3xl mx-auto text-center pt-2">
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Link
            href={hrefFor("/billing")}
            className="hover:text-foreground transition-colors"
          >
            Billing
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">Select plan</span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Select a plan for your business
        </h1>
        <p className="text-sm text-text-secondary max-w-xl mx-auto leading-relaxed">
          Transparent pricing in INR (excl. 18% GST) with zero artificial
          voucher caps on every tier and free external CA access.
        </p>

        {/* Monthly vs Annual Billing Switcher */}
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
              <span>Annual billing</span>
              <span className="text-badge bg-badge-success text-badge-success-foreground px-1.5 py-0.5 rounded-full font-semibold">
                2 months free
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* 4-Tier Pricing Cards Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 items-stretch max-w-7xl mx-auto">
        {BILLING_PLANS.map((plan) => {
          const isCurrent = isActivePaid && plan.id === currentPlanId;
          const displayMonthly =
            billingInterval === "yearly"
              ? Math.round(plan.yearlyPrice / 12)
              : plan.monthlyPrice;

          return (
            <div
              key={plan.id}
              data-testid={`plan-card-${plan.id}`}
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
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-heading-sm text-foreground">
                      {plan.name}
                    </h2>
                    {isCurrent ? (
                      <Badge variant="success-light" size="sm">
                        Current plan
                      </Badge>
                    ) : promoEligible ? (
                      <Badge variant="info-light" size="sm">
                        ₹{plan.promoPriceInclGst} promo
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-caption min-h-[32px] leading-relaxed">
                    {plan.description}
                  </p>
                </div>

                {/* Price Display */}
                <div className="py-3 border-y border-border">
                  <div className="flex items-baseline gap-1">
                    <span className="text-title tracking-tight text-foreground tabular-nums">
                      {formatINR(String(displayMonthly))}
                    </span>
                    <span className="text-caption font-normal">/ mo + GST</span>
                  </div>
                  <p className="text-caption mt-1">
                    {billingInterval === "yearly"
                      ? `Billed annually at ${formatINR(String(plan.yearlyPrice))}/yr`
                      : `First 14 days ₹${plan.promoPriceInclGst} incl. GST · Cancel anytime`}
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
                    data-testid={`choose-plan-${plan.id}`}
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full justify-center gap-1.5 ${
                      plan.highlighted
                        ? "bg-primary text-primary-foreground shadow-100"
                        : ""
                    }`}
                  >
                    <span>
                      {promoEligible ? plan.ctaText : `Choose ${plan.name}`}
                    </span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Feature Comparison Matrix on canonical ReUI DataGrid */}
      <div className="space-y-4 pt-6 max-w-7xl mx-auto">
        <div className="text-center space-y-1">
          <h2 className="text-xl font-semibold text-foreground">
            Compare plan capabilities
          </h2>
          <p className="text-xs text-text-secondary">
            Zero artificial voucher caps across Starter, Growth, Pro, and Scale.
          </p>
        </div>

        <DataGrid
          table={comparisonTable}
          recordCount={PLAN_COMPARISON_ROWS.length}
          tableLayout={{
            ...RECORD_TABLE_LAYOUT,
            columnsResizable: false,
            columnsVisibility: false,
          }}
        >
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        </DataGrid>
      </div>

      {/* Statutory Trust & Guarantee Banner */}
      <div className="max-w-7xl mx-auto rounded-2xl border border-border bg-surface-subdued p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="space-y-1 text-center md:text-left">
          <div className="flex items-center justify-center md:justify-start gap-2 text-foreground font-semibold text-sm">
            <LockIcon className="size-4 text-success" aria-hidden="true" />
            <span>
              100% Statutory Compliant · 18% GST Tax Invoices · Exports Never
              Locked
            </span>
          </div>
          <p className="text-xs text-text-secondary">
            All plans include full SAC 998313 tax invoices for Input Tax Credit.
            Your accounting data and GSTR exports stay accessible even if a
            subscription expires.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => handleSelectPlan("starter")}
          className="rounded-full px-5 font-semibold shrink-0"
        >
          {promoEligible ? "Start for ₹20 promo" : "Select a plan"}
        </Button>
      </div>

      <SubscribeModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialPlanId={modalPlanId}
        trialDaysLeft={trialDaysLeft}
        promoEligible={promoEligible}
        promoIneligibleReason={promoIneligibleReason}
      />
    </div>
  );
}
