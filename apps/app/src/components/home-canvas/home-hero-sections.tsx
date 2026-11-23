"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  formatIndianMetric,
  KpiSparklineCard,
  type SparklinePoint,
} from "@indisoftpro/ui/components/analytics";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  EditIcon,
  LandmarkIcon,
  PackageIcon,
  SalesIcon,
  SparklesIcon,
  TaxesIcon,
  UploadIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Tabs,
  TabsList,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { useCompanyHref } from "@/lib/company-urls";
import { updateBusinessProfileAction } from "@/app/(shell)/settings/[[...section]]/actions";
import type { DashboardData } from "@/lib/dashboard-data";
import type { CpcDashboardWidgets } from "@indisoftpro/services/cpc";

export function TrialStatusPill({
  status,
  planName,
  trialDaysLeft,
  isDemo,
}: {
  status?: string;
  planName?: string;
  trialDaysLeft?: number;
  isDemo?: boolean;
}) {
  const hrefFor = useCompanyHref();
  const [expanded, setExpanded] = React.useState(false);

  if (isDemo) {
    return (
      <div className="self-start">
        <Badge variant="info-light">Demo workspace · Scale features</Badge>
      </div>
    );
  }

  const label = planName?.trim() || "Starter";

  if (status === "active") {
    return (
      <div className="self-start">
        <Link href={hrefFor("/billing")}>
          <Badge variant="success-light">{label} plan · Active</Badge>
        </Link>
      </div>
    );
  }

  if (status === "paused") {
    return (
      <div className="self-start">
        <Link href={hrefFor("/billing")}>
          <Badge variant="warning-light">{label} plan · Paused</Badge>
        </Link>
      </div>
    );
  }

  if (status === "grace" || status === "past_due") {
    return (
      <div className="self-start">
        <Link href={hrefFor("/billing")}>
          <Badge variant="destructive-light">
            {label} plan · Payment due
          </Badge>
        </Link>
      </div>
    );
  }

  if (status === "cancelled" || status === "locked") {
    return (
      <div className="self-start">
        <Link href={hrefFor("/billing/plans")}>
          <Badge variant="outline">{label} plan · Inactive</Badge>
        </Link>
      </div>
    );
  }

  const days = trialDaysLeft ?? 14;

  return (
    <div className="self-start relative">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 shadow-100 text-xs">
        <Button
          type="button"
          variant="tertiary"
          size="sm"
          onClick={() => setExpanded((v) => !v)}
          className="h-6 px-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Trial · {days}d left
        </Button>
        <span aria-hidden="true" className="h-3 w-px bg-border" />
        <Button
          type="button"
          variant="tertiary"
          size="sm"
          render={<Link href={hrefFor("/billing/checkout?plan=starter&interval=monthly")} />}
          className="h-6 px-1.5 text-xs font-semibold text-primary"
        >
          Unlock for ₹20
        </Button>
      </div>

      {expanded && (
        <div className="mt-2 w-72 rounded-xl bg-surface p-3.5 shadow-popover space-y-2.5 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              14-day introductory offer
            </span>
            <Badge variant="success-light">₹20</Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Lock in Starter at ₹20 (incl. GST) for 14 days with UPI Autopay
            and full SAC 998313 tax invoices.
          </p>
          <Button
            variant="primary"
            size="sm"
            inlineSize="fill"
            render={<Link href={hrefFor("/billing/checkout?plan=starter&interval=monthly")} />}
          >
            Continue to checkout
          </Button>
        </div>
      )}
    </div>
  );
}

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
            className="h-auto px-1 py-0 text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl underline decoration-dotted decoration-muted-foreground/60 underline-offset-6 hover:bg-transparent"
          >
            <span>{companyName}</span>
            <EditIcon
              className="size-4 text-muted-foreground ms-1"
              aria-hidden="true"
            />
          </Button>
        ) : (
          <span className="underline decoration-dotted decoration-muted-foreground/60 underline-offset-6">
            {companyName}
          </span>
        )}
      </span>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-md p-6 space-y-4">
          <DialogTitle className="text-base font-semibold">
            Rename company
          </DialogTitle>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="home-rename-company">Business legal name</Label>
              <Input
                id="home-rename-company"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={saving}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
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
            </div>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export function LiveBusinessOverviewStrip({
  dashboardData,
}: {
  dashboardData: DashboardData;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const initialPeriod =
    dashboardData.period.key === "this_quarter" ||
    dashboardData.period.key === "this_fy"
      ? dashboardData.period.key
      : "this_month";
  const [periodTab, setPeriodTab] = React.useState<
    "this_month" | "this_quarter" | "this_fy"
  >(initialPeriod);

  React.useEffect(() => {
    setPeriodTab(initialPeriod);
  }, [initialPeriod]);

  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const cashKpi = dashboardData.kpis.find(
    (k) =>
      k.key === "cash_and_bank" ||
      k.key === "cash_balance" ||
      k.key === "cash",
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

  const salesSpark: SparklinePoint[] = dashboardData.trend
    .slice(-6)
    .map((p) => ({
      label: p.label,
      current: Number(p.sales || 0),
    }));
  const cashSpark: SparklinePoint[] = dashboardData.cashFlow
    .slice(-6)
    .map((p) => ({
      label: p.label,
      current: Number(p.net || 0),
    }));
  const gstSpark: SparklinePoint[] = dashboardData.gstLiability
    .slice(-6)
    .map((g) => ({
      label: g.label,
      current: Number(g.netPayable || 0),
    }));

  const cards = [
    {
      title: "Total Sales",
      value: salesKpi?.value ?? "0.00",
      previousValue: salesKpi?.previousValue ?? null,
      changePercent: salesKpi?.changePercent ?? null,
      subtitle:
        dashboardData.recent.length > 0
          ? `${dashboardData.recent.length} recent entries`
          : "No invoices yet",
      href: "/sales/invoices",
      sparkline: salesSpark,
    },
    {
      title: "Cash & Bank",
      value: netCash,
      previousValue: cashKpi?.previousValue ?? null,
      changePercent: cashKpi?.changePercent ?? null,
      subtitle: "Closing cash & bank",
      href: "/banking",
      sparkline: cashSpark,
    },
    {
      title: "Receivables Due",
      value: dashboardData.receivablesSummary.total || "0.00",
      previousValue: null,
      changePercent: null,
      subtitle:
        new Decimal(overdueTotal).gt(0)
          ? `${dashboardData.overdue.length} overdue`
          : "All within terms",
      href: "/reports/receivables",
      sparkline: [] as SparklinePoint[],
    },
    {
      title: "Payables Due",
      value: dashboardData.payablesSummary.total || "0.00",
      previousValue: null,
      changePercent: null,
      subtitle:
        new Decimal(
          dashboardData.catchUpMetrics?.overduePayablesTotal ?? "0",
        ).gt(0)
          ? "Includes overdue bills"
          : "Open supplier balance",
      href: "/reports/payables",
      sparkline: [] as SparklinePoint[],
    },
    {
      title: "Net GST Payable",
      value: netGstPayable,
      previousValue: null,
      changePercent: null,
      subtitle: latestGst?.label ? `${latestGst.label} return` : "Current period",
      href: "/gst",
      sparkline: gstSpark,
    },
  ];

  return (
    <section aria-label="Live business overview" className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-foreground">
            Business pulse
          </h2>
          <p className="text-xs text-muted-foreground">
            {dashboardData.period.from} to {dashboardData.period.to}
          </p>
        </div>
        <Tabs
          value={periodTab}
          onValueChange={(v) => {
            if (v === "this_month" || v === "this_quarter" || v === "this_fy") {
              setPeriodTab(v);
              router.push(
                hrefFor(v === "this_month" ? "/" : `/?period=${v}`),
              );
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

      <div className="grid grid-cols-1 gap-3 @md/main:grid-cols-2 @2xl/main:grid-cols-3 @5xl/main:grid-cols-5">
        {cards.map((card) => (
          <KpiSparklineCard
            key={card.title}
            title={card.title}
            value={card.value}
            previousValue={card.previousValue}
            changePercent={card.changePercent}
            compact
            subtitle={card.subtitle}
            sparkline={card.sparkline}
            href={hrefFor(card.href)}
          />
        ))}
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
                  <p className="text-xs font-semibold text-foreground">
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                </div>
                {item.href ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    render={<Link href={hrefFor(item.href)} />}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => item.prompt && onAskIndi(item.prompt)}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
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
