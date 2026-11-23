"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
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
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Tabs,
  TabsList,
  TabsTab,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useCompanyHref } from "@/lib/company-urls";
import { updateBusinessProfileAction } from "@/app/(shell)/settings/[[...section]]/actions";
import type { DashboardData } from "@/lib/dashboard-data";
import type { CpcDashboardWidgets } from "@indisoftpro/services/cpc";

export function TrialStatusPill({
  status,
  trialDaysLeft,
  isDemo,
}: {
  status?: string;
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

  const isTrial = status === "trialing" || status === "setup" || !status;
  const days = trialDaysLeft ?? 14;

  if (!isTrial && status === "active") {
    return (
      <div className="self-start">
        <Link href={hrefFor("/billing")}>
          <Badge variant="success-light">GST Ready · Active plan</Badge>
        </Link>
      </div>
    );
  }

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

function MiniSparkline({
  points,
  strokeClass = "text-primary",
}: {
  points: number[];
  strokeClass?: string;
}) {
  const safe = points.length >= 2 ? points : [0, 0];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = max - min || 1;
  const coords = safe
    .map((v, idx) => {
      const x = (idx / (safe.length - 1)) * 64;
      const y = 18 - ((v - min) / span) * 14;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox="0 0 64 20"
      className={cn("h-5 w-16 shrink-0", strokeClass)}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

export function LiveBusinessOverviewStrip({
  dashboardData,
}: {
  dashboardData: DashboardData;
}) {
  const hrefFor = useCompanyHref();
  const [periodTab, setPeriodTab] = React.useState<
    "this_month" | "this_quarter" | "this_fy"
  >("this_month");

  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const cashKpi = dashboardData.kpis.find(
    (k) => k.key === "cash_balance" || k.key === "cash",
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

  const salesSpark = dashboardData.trend
    .slice(-6)
    .map((p) => Number(p.sales || 0));
  const cashSpark = dashboardData.cashFlow
    .slice(-6)
    .map((p) => Number(p.net || 0));

  const cards = [
    {
      label: "Total Sales",
      value: salesKpi?.value ?? "0.00",
      delta:
        dashboardData.recent.length > 0
          ? `${dashboardData.recent.length} recent`
          : null,
      href: "/sales/invoices",
      spark: salesSpark,
    },
    {
      label: "Cash & Bank",
      value: netCash,
      delta: null,
      href: "/banking",
      spark: cashSpark,
    },
    {
      label: "Receivables Overdue",
      value: overdueTotal,
      delta:
        dashboardData.overdue.length > 0
          ? `${dashboardData.overdue.length} bills`
          : null,
      href: "/reports/receivables",
      spark: [],
    },
    {
      label: "Payables Due",
      value: dashboardData.payablesSummary.total || "0.00",
      delta: null,
      href: "/reports/payables",
      spark: [],
    },
    {
      label: "Net GST Payable",
      value: netGstPayable,
      delta: latestGst?.label ?? null,
      href: "/gst",
      spark: [],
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

      <div className="grid grid-cols-2 gap-3 @lg/main:grid-cols-3 @4xl/main:grid-cols-5">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={hrefFor(card.href)}
            className="rounded-card bg-card p-3.5 shadow-container flex flex-col justify-between gap-2 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-muted-foreground truncate">
                {card.label}
              </span>
              {card.delta && (
                <Badge variant="secondary" size="xs">
                  {card.delta}
                </Badge>
              )}
            </div>
            <div className="flex items-end justify-between gap-2">
              <span className="text-base font-semibold text-foreground tabular-nums truncate">
                <Money value={card.value} alignRight={false} />
              </span>
              {card.spark.length >= 2 && (
                <MiniSparkline points={card.spark} />
              )}
            </div>
          </Link>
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

  if (dashboardData.overdue.length > 0) {
    actions.push({
      id: "overdue",
      title: `${dashboardData.overdue.length} overdue customer ${dashboardData.overdue.length === 1 ? "invoice" : "invoices"}`,
      detail: "Send polite WhatsApp or email payment reminders.",
      ctaLabel: "Draft reminders",
      prompt: "Draft payment reminders for my overdue customer invoices",
    });
  }

  const latestGst =
    dashboardData.gstLiability[dashboardData.gstLiability.length - 1];
  if (latestGst && new Decimal(latestGst.netPayable || "0").gt(0)) {
    actions.push({
      id: "gst",
      title: "GST return summary ready for review",
      detail: `Net payable ${latestGst.netPayable} for ${latestGst.label}.`,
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
              You&apos;re all caught up — books are balanced!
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
