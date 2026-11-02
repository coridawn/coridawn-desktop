import Link from "next/link";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  WalletIcon,
  SparklesIcon,
  ArrowRightIcon,
  LockIcon,
  ReceiptIcon,
  DownloadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  return (
    <main className="flex flex-col gap-6 p-6 max-w-5xl">
      <SceneHeader
        actions={
          <Button
            render={<Link href="/billing/plans" />}
            size="sm"
            primaryCta
            className="gap-1.5"
          >
            <span>View all plans</span>
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          </Button>
        }
        description="Plan tier, usage meters, payment method, and billing invoices."
        icon={<WalletIcon aria-hidden="true" className="size-5 text-chart-1" />}
        title="Billing & Subscriptions"
      />

      {reason === "company_limit" && (
        <section
          aria-live="polite"
          className="rounded-xl border border-warning/40 bg-warning/8 p-4 text-xs space-y-1"
        >
          <h2 className="font-semibold text-sm text-foreground">Company limit reached</h2>
          <p className="text-muted-foreground">
            Your current plan includes 1 company. Upgrade to Pro to manage up to 3 companies under one account.
          </p>
        </section>
      )}

      {/* Current Plan Overview Card */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">Pro Tier</h2>
              <Badge variant="outline" size="sm" className="bg-emerald-500/10 text-emerald-600 border-0 font-medium">
                Active Trial
              </Badge>
            </div>
            <p className="text-xs text-text-secondary">
              Trial ends in 11 days (13 Nov 2026). No charges will occur unless authorized.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              render={<Link href="/billing/plans" />}
              size="sm"
              primaryCta
              className="gap-1.5"
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              Subscribe now
            </Button>
          </div>
        </div>

        {/* Usage Meters */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-2">
          <div className="rounded-lg border border-border bg-surface-subdued p-3 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
              Monthly entries
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold text-foreground tabular-nums">24</span>
              <span className="text-xs text-muted-foreground">Unlimited</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
              <div className="h-full bg-primary rounded-full w-[2.4%]" />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface-subdued p-3 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
              Stock items
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold text-foreground tabular-nums">12</span>
              <span className="text-xs text-muted-foreground">Unlimited</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
              <div className="h-full bg-primary rounded-full w-[0.5%]" />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface-subdued p-3 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
              Sidekick AI queries
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold text-foreground tabular-nums">14</span>
              <span className="text-xs text-emerald-600 font-medium">Unlimited</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full w-[10%]" />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface-subdued p-3 space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
              GST E-invoices
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold text-foreground tabular-nums">3</span>
              <span className="text-xs text-muted-foreground">Unlimited</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
              <div className="h-full bg-primary rounded-full w-[3%]" />
            </div>
          </div>
        </div>
      </div>

      {/* Payment Method & Security Card */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-card space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Payment mandate & security</h3>
        <p className="text-xs text-text-secondary max-w-2xl leading-relaxed">
          Payments are secured via Cashfree Subscriptions adhering to RBI recurring mandate guidelines.
          Subscriptions can be paused, changed, or canceled at any time with no lock-in.
        </p>
        <div className="flex items-center gap-2 pt-1 text-xs text-emerald-600 font-medium">
          <LockIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>RBI Compliant · 256-bit TLS Encryption · Zero Card Data on Host</span>
        </div>
      </div>

      {/* Subscription Invoices Table */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Billing history</h3>
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader className="bg-surface-subdued">
              <TableRow>
                <TableHead>Invoice ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow>
                <TableCell className="font-medium text-foreground">INV-SUB-2026-001</TableCell>
                <TableCell className="text-muted-foreground">01 Nov 2026</TableCell>
                <TableCell>Pro (14-Day Free Trial)</TableCell>
                <TableCell className="text-right tabular-nums font-medium">₹0.00</TableCell>
                <TableCell>
                  <Badge variant="outline" size="sm" className="bg-emerald-500/10 text-emerald-600 border-0 font-medium">
                    Trial Active
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button size="icon-xs" variant="ghost" aria-label="Download receipt">
                    <DownloadIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </main>
  );
}
