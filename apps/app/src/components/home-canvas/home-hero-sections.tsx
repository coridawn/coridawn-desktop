"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { formatIndianMetric } from "@coridawn/ui/components/analytics";
import { Toggle } from "@coridawn/ui/components/ui/toggle";
import { cn } from "@coridawn/ui/lib/utils";
import { useEffectsMode } from "@/hooks/use-effects-mode";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  LandmarkIcon,
  PackageIcon,
  SalesIcon,
  SparklesIcon,
  TaxesIcon,
  UploadIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Tabs, TabsList, TabsTab } from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { useCompanyHref } from "@/lib/company-urls";
import { useOptionalShell } from "@/components/shell/shell-context";
import { TALLY_CA_PRO_SHORTCUTS } from "@/components/shell/workspace-mode";
import { updateBusinessProfileAction } from "@/app/(shell)/settings/[[...section]]/actions";
import type { DashboardData } from "@/lib/dashboard-data";
import type { CpcDashboardWidgets } from "@coridawn/services/cpc";

export function RenameCompanyTitle({
  companyName,
  canEdit,
}: {
  companyName: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState(companyName);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setName(companyName);
  }, [companyName]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const res = await updateBusinessProfileAction({ legalName: trimmed });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Rename failed",
          description: res.error,
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: "Company renamed",
        description: `Updated workspace name to ${trimmed}.`,
      });
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <span className="inline-flex items-center gap-1.5">
        {canEdit ? (
          <Button
            type="button"
            variant="tertiary"
            onClick={() => setOpen(true)}
            title="Rename company"
            className="h-auto px-1 py-0 text-kpi font-semibold leading-tight tracking-tight text-foreground rounded-md underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 hover:text-foreground/75 hover:bg-transparent overflow-visible"
          >
            <span>{companyName}</span>
          </Button>
        ) : (
          <span className="underline decoration-dotted decoration-muted-foreground/60 underline-offset-6">
            {companyName}
          </span>
        )}
      </span>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup size="sm">
          <DialogHeader>
            <DialogTitle>Rename company</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <DialogPanel className="flex flex-col gap-1.5">
              <Label htmlFor="home-rename-company">Business legal name</Label>
              <Input
                id="home-rename-company"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={saving}
                autoFocus
              />
            </DialogPanel>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={!name.trim()}
              >
                Save name
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export function LiveBusinessOverviewStrip({
  dashboardData,
  hasLiveActivity = true,
}: {
  dashboardData: DashboardData;
  hasLiveActivity?: boolean;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";
  const effects = useEffectsMode();
  const chartGradId = React.useId();
  const initialPeriod =
    dashboardData.period.key === "this_quarter" ||
    dashboardData.period.key === "this_fy"
      ? dashboardData.period.key
      : "this_month";
  const [periodTab, setPeriodTab] = React.useState<
    "this_month" | "this_quarter" | "this_fy"
  >(initialPeriod);
  const [activeMetricId, setActiveMetricId] = React.useState<string>("sales");

  React.useEffect(() => {
    setPeriodTab(initialPeriod);
  }, [initialPeriod]);

  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const cashKpi = dashboardData.kpis.find(
    (k) =>
      k.key === "cash_and_bank" || k.key === "cash_balance" || k.key === "cash",
  );
  const netCash = React.useMemo(() => {
    if (cashKpi) return cashKpi.value;
    let total = new Decimal(0);
    for (const pt of dashboardData.cashFlow) {
      total = total.plus(new Decimal(pt.net || "0"));
    }
    return total.toFixed(2);
  }, [cashKpi, dashboardData.cashFlow]);

  const overdueTotal = React.useMemo(() => {
    let acc = new Decimal(0);
    for (const r of dashboardData.overdue) {
      acc = acc.plus(new Decimal(r.outstanding || r.amount || "0"));
    }
    return acc.toFixed(2);
  }, [dashboardData.overdue]);

  const latestGst =
    dashboardData.gstLiability[dashboardData.gstLiability.length - 1];
  const netGstPayable = latestGst?.netPayable ?? "0.00";

  const metrics = React.useMemo(
    () => [
      {
        id: "sales",
        title: "Total Sales",
        value: salesKpi?.value ?? "0.00",
        changePercent: salesKpi?.changePercent ?? null,
        subtitle:
          dashboardData.recent.length > 0
            ? `${dashboardData.recent.length} recent entries`
            : "No invoices yet",
        href: "/sales/invoices",
        color: "var(--chart-1)",
        series: dashboardData.trend.map((p) => ({
          label: p.label,
          value: new Decimal(p.sales || "0").toDecimalPlaces(2).toNumber(),
          compare: new Decimal(p.purchases || "0").toDecimalPlaces(2).toNumber(),
        })),
        primaryLabel: "Sales",
        compareLabel: "Purchases",
      },
      {
        id: "cash",
        title: "Cash & Bank",
        value: netCash,
        changePercent: cashKpi?.changePercent ?? null,
        subtitle: "Closing cash & bank",
        href: "/banking",
        color: "var(--chart-7)",
        series: dashboardData.cashFlow.map((p) => ({
          label: p.label,
          value: new Decimal(p.inflow || "0").toDecimalPlaces(2).toNumber(),
          compare: new Decimal(p.outflow || "0").toDecimalPlaces(2).toNumber(),
        })),
        primaryLabel: "Inflow",
        compareLabel: "Outflow",
      },
      {
        id: "receivables",
        title: "Receivables Due",
        value: dashboardData.receivablesSummary.total || "0.00",
        changePercent: null,
        subtitle: new Decimal(overdueTotal).gt(0)
          ? `${dashboardData.overdue.length} overdue`
          : "All within terms",
        href: "/reports/receivables",
        color: "var(--chart-3)",
        series: [] as Array<{ label: string; value: number; compare: number }>,
        primaryLabel: "Receivables",
        compareLabel: null,
      },
      {
        id: "payables",
        title: "Payables Due",
        value: dashboardData.payablesSummary.total || "0.00",
        changePercent: null,
        subtitle: new Decimal(
          dashboardData.catchUpMetrics?.overduePayablesTotal ?? "0",
        ).gt(0)
          ? "Includes overdue bills"
          : "Open supplier balance",
        href: "/reports/payables",
        color: "var(--chart-9)",
        series: [] as Array<{ label: string; value: number; compare: number }>,
        primaryLabel: "Payables",
        compareLabel: null,
      },
      {
        id: "gst",
        title: "Net GST Payable",
        value: netGstPayable,
        changePercent: null,
        subtitle: latestGst?.label
          ? `${latestGst.label} return`
          : "Current period",
        href: "/gst",
        color: "var(--chart-2)",
        series: dashboardData.gstLiability.map((g) => ({
          label: g.label,
          value: new Decimal(g.outputTax || "0").toDecimalPlaces(2).toNumber(),
          compare: new Decimal(g.inputItc || "0").toDecimalPlaces(2).toNumber(),
        })),
        primaryLabel: "Output GST",
        compareLabel: "Input ITC",
      },
    ],
    [
      salesKpi,
      cashKpi,
      netCash,
      overdueTotal,
      netGstPayable,
      latestGst,
      dashboardData,
    ],
  );

  const activeMetric =
    metrics.find((m) => m.id === activeMetricId) ?? metrics[0]!;
  const showInteractiveChart =
    hasLiveActivity && activeMetric.series.length >= 2;

  return (
    <section
      aria-label="Business pulse"
      className="flex w-full flex-col gap-3"
    >
      {/* Header Row: Period Selector & Range */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-heading-sm font-semibold text-foreground">
            {isCaPro ? "Financial Snapshot (CA Pro)" : "Business pulse"}
          </h2>
          <span className="hidden text-caption text-muted-foreground sm:inline tabular-nums">
            {dashboardData.period.from} to {dashboardData.period.to}
          </span>
        </div>

        <Tabs
          value={periodTab}
          onValueChange={(v) => {
            if (v === "this_month" || v === "this_quarter" || v === "this_fy") {
              setPeriodTab(v);
              router.push(hrefFor(v === "this_month" ? "/" : `/?period=${v}`));
            }
          }}
        >
          <TabsList>
            <TabsTab value="this_month">This Month</TabsTab>
            <TabsTab value="this_quarter">This Quarter</TabsTab>
            <TabsTab value="this_fy">This FY</TabsTab>
          </TabsList>
        </Tabs>
      </div>

      {/* CA Pro TallyPrime shortcut strip */}
      {isCaPro && (
        <div
          data-testid="ca-pro-shortcut-strip"
          className="flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-secondary px-3 py-2 text-xs"
        >
          <span className="mr-1 font-medium text-muted-foreground">
            Quick entry:
          </span>
          {TALLY_CA_PRO_SHORTCUTS.map((sc) => (
            <Link
              key={sc.key}
              href={hrefFor(sc.href)}
              className="inline-flex items-center gap-1 rounded-md bg-page-bg px-2 py-1 font-medium text-foreground transition-colors hover:bg-muted"
            >
              <kbd className="rounded bg-muted px-1 text-xs font-semibold tabular-nums">
                {sc.key}
              </kbd>
              <span>{sc.label}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Unified Polaris v2 Single-Container Metric Strip + Integrated Chart */}
      <div className="rounded-2xl bg-card p-1.5 shadow-container overflow-hidden">
        {/* 5-Segment KPI Strip: clean 2-col grid on mobile, 5-col grid on lg+ */}
        <div
          role="tablist"
          aria-label="Key business metrics"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5"
        >
          {metrics.map((metric) => {
            const selected = hasLiveActivity && activeMetric.id === metric.id;
            const formatted = formatIndianMetric(metric.value, {
              compact: true,
              kind: "money",
            });
            let changeDec: Decimal | null = null;
            if (
              metric.changePercent !== null &&
              metric.changePercent !== undefined &&
              metric.changePercent !== ""
            ) {
              try {
                const parsed = new Decimal(metric.changePercent);
                if (parsed.isFinite()) changeDec = parsed;
              } catch {
                changeDec = null;
              }
            }

            return (
              <Toggle
                key={metric.id}
                pressed={selected}
                role="tab"
                aria-selected={selected}
                style={{ height: "auto" }}
                onPressedChange={() => {
                  if (hasLiveActivity && metric.series.length >= 2) {
                    setActiveMetricId(metric.id);
                  } else {
                    router.push(hrefFor(metric.href));
                  }
                }}
                className={cn(
                  "group relative flex min-h-22 min-w-0 flex-col items-start justify-start gap-1 whitespace-normal rounded-xl px-4 py-3.5 text-left transition-colors duration-fast",
                  selected
                    ? "bg-surface-secondary text-foreground"
                    : "bg-transparent hover:bg-surface-hover",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-caption font-medium text-muted-foreground">
                    {metric.title}
                  </span>
                  <ArrowRightIcon
                    className="size-3.5 shrink-0 text-muted-foreground/60 opacity-0 transition-opacity duration-fast group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="whitespace-nowrap text-kpi font-semibold tracking-tight text-foreground tabular-nums">
                    {formatted}
                  </span>
                  {changeDec !== null && (
                    <span
                      className={cn(
                        "whitespace-nowrap rounded-full px-1.5 py-0.5 text-caption font-medium tabular-nums",
                        changeDec.gte(0)
                          ? "bg-badge-success text-badge-success-foreground"
                          : "bg-badge-critical text-badge-critical-foreground",
                      )}
                    >
                      {changeDec.gte(0) ? "+" : ""}
                      {changeDec.toDecimalPlaces(1).toFixed(1)}%
                    </span>
                  )}
                </div>

                <span className="truncate text-caption text-muted-foreground">
                  {metric.subtitle}
                </span>
              </Toggle>
            );
          })}
        </div>

        {/* Integrated Shopify-Style Clean Trend Chart (renders on active workspaces) */}
        {showInteractiveChart && (
          <div className="mt-1.5 border-t border-border-subdued px-4 pt-4 pb-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-caption">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: activeMetric.color }}
                  />
                  {activeMetric.primaryLabel}
                </span>
                {activeMetric.compareLabel && (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2 rounded-full bg-chart-7" />
                    {activeMetric.compareLabel}
                  </span>
                )}
              </div>

              <Link
                href={hrefFor(activeMetric.href)}
                className="inline-flex items-center gap-1 text-caption font-medium text-muted-foreground hover:text-foreground"
              >
                Open {activeMetric.title.toLowerCase()}
                <ArrowRightIcon className="size-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                initialDimension={{ width: 640, height: 180 }}
              >
                <AreaChart
                  data={activeMetric.series}
                  margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id={chartGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={activeMetric.color}
                        stopOpacity={0.14}
                      />
                      <stop
                        offset="100%"
                        stopColor={activeMetric.color}
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 3"
                    stroke="var(--border-subdued)"
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                    tickMargin={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={activeMetric.color}
                    strokeWidth={2}
                    fill={`url(#${chartGradId})`}
                    isAnimationActive={effects.chartAnimations}
                    animationDuration={300}
                  />
                  {activeMetric.compareLabel && (
                    <Area
                      type="monotone"
                      dataKey="compare"
                      stroke="var(--chart-7)"
                      strokeWidth={1.75}
                      fill="transparent"
                      isAnimationActive={effects.chartAnimations}
                      animationDuration={300}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function CatchUpRecommendedActions({
  dashboardData,
  cpcEnabled,
  cpcWidgets,
  onAskIndi,
}: {
  dashboardData: DashboardData;
  cpcEnabled: boolean;
  cpcWidgets: CpcDashboardWidgets | null;
  onAskIndi: (prompt: string) => void;
}) {
  const hrefFor = useCompanyHref();

  const actions: Array<{
    id: string;
    title: string;
    detail: string;
    ctaLabel: string;
    href?: string;
    prompt?: string;
  }> = [];

  const metrics = dashboardData.catchUpMetrics;

  if (metrics && metrics.draftVouchersCount > 0) {
    actions.push({
      id: "drafts",
      title: `${metrics.draftVouchersCount} unposted draft ${metrics.draftVouchersCount === 1 ? "voucher" : "vouchers"}`,
      detail:
        "Review and post pending drafts so they reflect in ledger and GST returns.",
      ctaLabel: "Review drafts",
      href: "/vouchers?status=draft",
      prompt: `Review my ${metrics.draftVouchersCount} unposted draft vouchers, check GST/HSN completeness, and prepare any needed fixes for review.`,
    });
  }

  if (metrics && metrics.unreconciledBankCount > 0) {
    actions.push({
      id: "bank-feed",
      title: `${metrics.unreconciledBankCount} unmatched bank ${metrics.unreconciledBankCount === 1 ? "transaction" : "transactions"}`,
      detail: "Match imported bank statement entries with vouchers.",
      ctaLabel: "Reconcile bank",
      href: "/banking",
    });
  }

  if (dashboardData.overdue.length > 0) {
    actions.push({
      id: "overdue-receivables",
      title: `${dashboardData.overdue.length} overdue customer ${dashboardData.overdue.length === 1 ? "invoice" : "invoices"}`,
      detail: "Send polite WhatsApp or email payment reminders.",
      ctaLabel: "Draft reminders",
      prompt: "Draft payment reminders for my overdue customer invoices",
    });
  }

  const payablesTotal = new Decimal(dashboardData.payablesSummary.total || "0");
  const overduePayables = new Decimal(metrics?.overduePayablesTotal || "0");
  if (payablesTotal.gt(0)) {
    const formattedPayable = formatIndianMetric(payablesTotal.toFixed(2), {
      compact: false,
      kind: "money",
    });
    actions.push({
      id: "payables",
      title: `${formattedPayable} supplier payables due`,
      detail: overduePayables.gt(0)
        ? `${formatIndianMetric(overduePayables.toFixed(2), { compact: false, kind: "money" })} is past due date.`
        : "Schedule NEFT/UPI supplier settlements from bill-wise ageing.",
      ctaLabel: "View payables",
      href: "/reports/payables",
    });
  }

  if (metrics && metrics.lowStockCount > 0) {
    actions.push({
      id: "low-stock",
      title: `${metrics.lowStockCount} low-stock ${metrics.lowStockCount === 1 ? "item" : "items"} below reorder level`,
      detail: "Raise purchase orders to replenish fast-moving stock.",
      ctaLabel: "Check inventory",
      href: "/items",
    });
  }

  const latestGst =
    dashboardData.gstLiability[dashboardData.gstLiability.length - 1];
  if (latestGst && new Decimal(latestGst.netPayable || "0").gt(0)) {
    const formattedGst = formatIndianMetric(latestGst.netPayable, {
      compact: false,
      kind: "money",
    });
    actions.push({
      id: "gst",
      title: "GST return summary ready for review",
      detail: `Net payable ${formattedGst} for ${latestGst.label}.`,
      ctaLabel: "Preview GSTR",
      href: "/gst",
    });
  }

  if (cpcEnabled && cpcWidgets && cpcWidgets.unallocatedCount > 0) {
    actions.push({
      id: "cpc",
      title: `${cpcWidgets.unallocatedCount} unallocated P&L entries`,
      detail: "Assign cost or profit centres for accurate branch margins.",
      ctaLabel: "Auto-allocate",
      href: "/reports/needs-allocation",
      prompt: `Inspect my ${cpcWidgets.unallocatedCount} unallocated P&L entries and stage recommended Cost/Profit Centre allocations for review.`,
    });
  }

  return (
    <Frame className="w-full">
      <FrameHeader className="flex-row items-center justify-between gap-2">
        <div>
          <FrameTitle>Catch up &amp; recommended actions</FrameTitle>
          <FrameDescription>
            Live priorities detected across your books
          </FrameDescription>
        </div>
        <SparklesIcon className="size-4 text-ai" aria-hidden="true" />
      </FrameHeader>
      <FramePanel>
        {actions.length === 0 ? (
          <div className="flex items-center gap-2.5 py-2 text-xs text-muted-foreground">
            <CheckCircle2Icon
              className="size-4 shrink-0 text-success"
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">
              You&apos;re all caught up — no pending drafts, dues, or
              unreconciled items.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {actions.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-0.5">
                  {item.href ? (
                    <Link
                      href={hrefFor(item.href)}
                      className="text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <p className="text-xs font-semibold text-foreground">
                      {item.title}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                </div>
                {item.prompt ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onAskIndi(item.prompt!)}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : item.href ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    render={<Link href={hrefFor(item.href)} />}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </FramePanel>
    </Frame>
  );
}

export function VisualSetupCardPreview({ cardId }: { cardId: string }) {
  switch (cardId) {
    case "sale":
      return (
        <div className="w-44 rounded-lg bg-card p-2.5 shadow-100 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-semibold text-foreground">INV-001</span>
            <SalesIcon className="size-3.5 text-brand" aria-hidden="true" />
          </div>
          <div className="h-1.5 w-3/4 rounded-full bg-surface-secondary" />
          <div className="flex justify-between pt-1 border-t border-border/60 text-muted-foreground tabular-nums">
            <span>CGST + SGST</span>
            <span className="font-semibold text-foreground">₹1,180</span>
          </div>
        </div>
      );
    case "banking":
      return (
        <div className="flex items-center gap-2">
          <div className="flex size-12 items-center justify-center rounded-xl bg-card shadow-100">
            <LandmarkIcon
              className="size-5 text-interactive"
              aria-hidden="true"
            />
          </div>
          <div className="rounded-lg bg-card px-2.5 py-1.5 shadow-100 text-xs space-y-0.5">
            <span className="block font-semibold text-foreground">
              UPI QR Ready
            </span>
            <span className="block text-muted-foreground">Auto-reconcile</span>
          </div>
        </div>
      );
    case "import":
      return (
        <div className="w-44 rounded-lg bg-card p-2.5 shadow-100 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">Tally / Excel</span>
            <UploadIcon className="size-3.5 text-warning" aria-hidden="true" />
          </div>
          <div className="grid grid-cols-3 gap-1">
            <span className="h-2 rounded bg-surface-secondary" />
            <span className="h-2 rounded bg-surface-secondary" />
            <span className="h-2 rounded bg-surface-secondary" />
          </div>
          <span className="block text-muted-foreground">
            Auto-mapped columns
          </span>
        </div>
      );
    case "item":
      return (
        <div className="w-44 rounded-lg bg-card p-2.5 shadow-100 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">HSN 8471</span>
            <PackageIcon
              className="size-3.5 text-foreground"
              aria-hidden="true"
            />
          </div>
          <div className="flex justify-between text-muted-foreground tabular-nums">
            <span>18% GST</span>
            <span className="font-semibold text-foreground">PCS</span>
          </div>
        </div>
      );
    case "gst":
      return (
        <div className="flex size-16 items-center justify-center rounded-card bg-card shadow-100">
          <TaxesIcon className="size-6 text-success" aria-hidden="true" />
        </div>
      );
    default:
      return (
        <div className="flex size-16 items-center justify-center rounded-card bg-card shadow-100">
          <UsersIcon className="size-6 text-ai" aria-hidden="true" />
        </div>
      );
  }
}
