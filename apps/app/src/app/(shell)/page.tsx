import * as React from "react";
import Link from "next/link";
import { resolveTenant, resolveUser } from "@/lib/tenant-context";
import {
  PageHeader,
  Section,
  StatStrip,
} from "@indisoftpro/ui/components/patterns";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SalesIcon,
  PurchasesIcon,
  LandmarkIcon,
  BookOpenIcon,
  WarehouseIcon,
  TaxesIcon,
  CheckIcon,
  CircleIcon,
  ArrowRightIcon,
  PlusIcon,
} from "@indisoftpro/ui/components/ui/icons";

export default async function HomePage(): Promise<React.ReactElement> {
  const [user, tenantRes] = await Promise.all([
    resolveUser(),
    resolveTenant(),
  ]);

  const companyName = tenantRes.ok ? tenantRes.tenant.companyName : "Demo Traders Pvt Ltd";
  const userName = user?.name ? user.name.split(" ")[0] : "there";

  const quickActions = [
    {
      title: "Add sale",
      description: "Create customer invoice or cash sale receipt",
      href: "/vouchers/new?type=sales",
      icon: SalesIcon,
      accent: "text-chart-1",
    },
    {
      title: "Record purchase",
      description: "Enter vendor bill or stock purchase",
      href: "/vouchers/new?type=purchases",
      icon: PurchasesIcon,
      accent: "text-chart-2",
    },
    {
      title: "Money in & out",
      description: "Manage bank accounts and cash balances",
      href: "/banking",
      icon: LandmarkIcon,
      accent: "text-chart-3",
    },
    {
      title: "Day book",
      description: "View all recorded entries and journals",
      href: "/vouchers",
      icon: BookOpenIcon,
      accent: "text-chart-4",
    },
    {
      title: "Items & stock",
      description: "Track inventory, stock values and units",
      href: "/items",
      icon: WarehouseIcon,
      accent: "text-chart-5",
    },
    {
      title: "GST summary",
      description: "Review tax collected, ITC and net liability",
      href: "/gst",
      icon: TaxesIcon,
      accent: "text-chart-1",
    },
  ];

  const setupSteps = [
    { title: "Company details & address", complete: true },
    { title: "GSTIN registration & state", complete: true },
    { title: "Bank account for settlement", complete: true },
    { title: "Create first sales invoice", complete: true },
  ];

  return (
    <main className="flex flex-col gap-6 p-4 sm:p-6 max-w-6xl mx-auto w-full">
      <PageHeader
        title={`Welcome back, ${userName}`}
        description={`Overview and active books for ${companyName}`}
        primaryAction={
          <Button
            render={<Link href="/vouchers/new?type=sales" />}
            size="default"
            data-primary-cta=""
            className="gap-1.5"
          >
            <PlusIcon className="size-4" />
            <span>Add sale</span>
          </Button>
        }
      />

      {/* 3 KPI Summary Strip */}
      <StatStrip
        items={[
          {
            id: "bank-balance",
            label: "Money in bank & cash",
            value: <Money value="148250.00" />,
            delta: { value: "+8.4%", isPositive: true, period: "vs last month" },
          },
          {
            id: "receivables",
            label: "Customers owe you",
            value: <Money value="82500.00" />,
            sub: "3 overdue invoices",
          },
          {
            id: "payables",
            label: "You owe suppliers",
            value: <Money value="45120.00" />,
            sub: "Due this week",
          },
        ]}
      />

      {/* Quick Action Cards Grid */}
      <Section
        id="quick-actions"
        title="Quick actions"
        description="Everyday actions to record transactions and check books"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                className="group flex flex-col justify-between rounded-md border border-border bg-card p-4 hover:border-primary/50 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex size-9 items-center justify-center rounded-md bg-tint">
                    <Icon className={`size-4.5 ${action.accent}`} />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                      {action.title}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-normal">
                      {action.description}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                  <span>Open</span>
                  <ArrowRightIcon className="size-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </Section>

      {/* Setup Checklist & Next Steps */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-md border border-border bg-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-section font-semibold text-foreground">
                Setup checklist
              </h3>
              <span className="text-xs font-medium text-success bg-success/10 px-2 py-0.5 rounded-full">
                4 of 4 completed
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Your business profile and accounting books are configured and ready.
            </p>
            <div className="space-y-2 pt-1">
              {setupSteps.map((step) => (
                <div
                  key={step.title}
                  className="flex items-center gap-2.5 text-xs text-foreground py-1"
                >
                  {step.complete ? (
                    <CheckIcon className="size-4 text-success shrink-0" />
                  ) : (
                    <CircleIcon className="size-4 text-muted-foreground shrink-0" />
                  )}
                  <span>{step.title}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="pt-4 border-t border-border mt-4">
            <Button
              render={<Link href="/settings" />}
              variant="ghost"
              size="sm"
              className="text-xs"
            >
              Manage business settings
            </Button>
          </div>
        </div>

        <div className="rounded-md border border-border bg-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-section font-semibold text-foreground">
              Need assistance?
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Our accounting assistant is always available via the sparkle button in the header. You can ask in plain English or Hinglish:
            </p>
            <div className="space-y-2">
              <div className="rounded-md border border-border bg-tint/40 p-2.5 text-xs text-foreground">
                "Which customers have unpaid invoices older than 30 days?"
              </div>
              <div className="rounded-md border border-border bg-tint/40 p-2.5 text-xs text-foreground">
                "Total kitna sales tax pay karna banta hai?"
              </div>
            </div>
          </div>
          <div className="pt-4 border-t border-border mt-4 flex items-center justify-between text-xs text-muted-foreground">
            <span>AI suggestions are drafts for your review</span>
            <Button
              render={<Link href="/reports" />}
              variant="ghost"
              size="sm"
              className="text-xs"
            >
              Browse reports
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
