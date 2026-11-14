"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatINR } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SparklesIcon,
  ArrowRightIcon,
  LockIcon,
  CheckCircle2Icon,
  ReceiptIcon,
  AlertTriangleIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { SubscribeModal } from "@/modules/billing/subscribe-modal";
import { cancelSubscriptionAction } from "./actions";
import type {
  BillingInvoiceRecord,
  CompanyEntitlements,
  SubscriptionRecord,
} from "@indisoftpro/services";

export interface BillingClientProps {
  subscription: SubscriptionRecord;
  entitlements: CompanyEntitlements;
  invoices: BillingInvoiceRecord[];
  reason?: string;
}

export function BillingClient({
  subscription,
  entitlements,
  invoices,
  reason,
}: BillingClientProps) {
  const router = useRouter();
  const [subscribeModalOpen, setSubscribeModalOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState(false);

  const isTrial = subscription.status === "trialing";
  const trialDaysLeft = subscription.trialDaysLeft;

  const renewalDateStr = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : isTrial && subscription.trialEndsAt
    ? new Date(subscription.trialEndsAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "31/03/2027";

  async function handleConfirmCancel() {
    setCancelling(true);
    try {
      const res = await cancelSubscriptionAction(subscription.id);
      if (res.ok) {
        setCancelSuccess(true);
        setTimeout(() => {
          setCancelDialogOpen(false);
          router.refresh();
        }, 1200);
      }
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Alert Banner if redirected from a gated feature */}
      {reason === "company_limit" && (
        <section
          aria-live="polite"
          className="rounded-xl border border-warning/40 bg-warning/8 p-4 text-xs space-y-1"
        >
          <h2 className="font-semibold text-sm text-foreground">Company limit reached</h2>
          <p className="text-muted-foreground">
            Your current plan includes 1 company. Upgrade to Pro to manage additional companies under one account.
          </p>
        </section>
      )}

      {/* Active Subscription Overview Card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-(--p-shadow-container) space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                {subscription.planDisplayName || "Business Pro Plan"}
              </h2>
              {isTrial ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Trial ({trialDaysLeft} days remaining)
                </span>
              ) : (
                <Badge variant="outline" size="sm" className="bg-emerald-500/10 text-emerald-600 font-semibold">
                  Active
                </Badge>
              )}
            </div>
            <p className="text-xs text-text-secondary">
              {subscription.interval === "yearly" ? "Billed annually" : "Billed monthly"} · Next payment scheduled for{" "}
              <span className="font-medium text-foreground">{renewalDateStr}</span>
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSubscribeModalOpen(true)}
              className="gap-1.5 h-9 text-xs font-semibold rounded-lg"
            >
              <SparklesIcon className="size-3.5" aria-hidden="true" />
              <span>Change plan</span>
            </Button>

            {!subscription.cancelAtPeriodEnd && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCancelDialogOpen(true)}
                className="text-xs text-muted-foreground hover:text-destructive h-9"
              >
                Cancel subscription
              </Button>
            )}
          </div>
        </div>

        {/* Feature Entitlements Badges Grid */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Included in your plan
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-surface-subdued border border-border/60 flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-emerald-600 shrink-0" />
              <span className="font-medium text-foreground">Assistant AI Copilot</span>
            </div>
            <div className="p-3 rounded-xl bg-surface-subdued border border-border/60 flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-emerald-600 shrink-0" />
              <span className="font-medium text-foreground">GST E-Invoicing (IRN)</span>
            </div>
            <div className="p-3 rounded-xl bg-surface-subdued border border-border/60 flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-emerald-600 shrink-0" />
              <span className="font-medium text-foreground">Auto Bank Matching</span>
            </div>
            <div className="p-3 rounded-xl bg-surface-subdued border border-border/60 flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-emerald-600 shrink-0" />
              <span className="font-medium text-foreground">Multi-Godown Stock</span>
            </div>
          </div>
        </div>
      </div>

      {/* Usage Meters Card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-(--p-shadow-container) space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">Monthly usage meters</h3>
          <p className="text-xs text-text-secondary">
            Current billing period resource consumption for this business.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="p-4 rounded-xl border border-border bg-surface-subdued space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground">Transactions / Entries</span>
              <span className="font-semibold text-emerald-600">Unlimited</span>
            </div>
            <div className="w-full bg-border/60 h-2 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "12%" }} />
            </div>
            <span className="text-3xs text-muted-foreground block">
              12 entries recorded this period
            </span>
          </div>

          <div className="p-4 rounded-xl border border-border bg-surface-subdued space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground">Active Stock Items</span>
              <span className="font-semibold text-emerald-600">Unlimited</span>
            </div>
            <div className="w-full bg-border/60 h-2 rounded-full overflow-hidden">
              <div className="bg-emerald-500 h-full rounded-full" style={{ width: "24%" }} />
            </div>
            <span className="text-3xs text-muted-foreground block">
              48 active catalog items
            </span>
          </div>

          <div className="p-4 rounded-xl border border-border bg-surface-subdued space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground">Assistant AI Queries</span>
              <span className="font-semibold text-primary">Unlimited</span>
            </div>
            <div className="w-full bg-border/60 h-2 rounded-full overflow-hidden">
              <div className="bg-purple-500 h-full rounded-full" style={{ width: "18%" }} />
            </div>
            <span className="text-3xs text-muted-foreground block">
              9 financial assistant interactions
            </span>
          </div>
        </div>
      </div>

      {/* Invoices History Table */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-(--p-shadow-container) space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">Billing invoices & tax receipts</h3>
            <p className="text-xs text-text-secondary">
              Statutory 18% GST tax invoices with input credit (ITC) eligibility.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <Table>
            <TableHeader className="bg-surface-subdued">
              <TableRow>
                <TableHead className="w-[25%]">Invoice number</TableHead>
                <TableHead>Billing period</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {invoices.length > 0 ? (
                invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-medium tabular-nums text-foreground">
                      {inv.invoiceNumber}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {inv.periodStart && inv.periodEnd
                        ? `${inv.periodStart} to ${inv.periodEnd}`
                        : "Current period"}
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold text-foreground">
                      {formatINR(inv.amount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" size="sm" className="bg-emerald-500/10 text-emerald-600 font-semibold">
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="xs"
                        className="text-primary hover:text-primary gap-1 font-medium"
                      >
                        <ReceiptIcon className="size-3.5" aria-hidden="true" />
                        <span>Download PDF</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                    No billing invoices generated yet. Invoices appear here after your first billing cycle.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Statutory Security & Mandate Guarantee */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-(--p-shadow-container) space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Payment mandate & security</h3>
        <p className="text-xs text-text-secondary max-w-2xl leading-relaxed">
          Payments are secured via recurring e-mandates adhering to RBI recurring transaction guidelines.
          Subscriptions can be paused, changed, or canceled at any time with zero lock-in or penalties.
        </p>
        <div className="flex items-center gap-2 pt-1 text-xs text-emerald-600 font-medium">
          <LockIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>Statutory Compliant · 256-bit TLS Encryption · Zero Card Data Stored on Host</span>
        </div>
      </div>

      {/* Subscribe Modal */}
      <SubscribeModal
        open={subscribeModalOpen}
        onOpenChange={setSubscribeModalOpen}
        initialPlanId="pro"
      />

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogPopup className="max-w-md p-6 space-y-4 rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
              <AlertTriangleIcon className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <DialogTitle className="text-base font-bold text-foreground">
                Cancel subscription?
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                You will retain access until the end of your billing period.
              </p>
            </div>
          </div>

          <p className="text-xs text-text-secondary leading-relaxed">
            Are you sure you want to cancel your {subscription.planDisplayName || "Pro"} subscription?
            After your period ends, your account will be downgraded to the free Starter tier.
          </p>

          {cancelSuccess && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 text-xs font-medium flex items-center gap-1.5">
              <CheckIcon className="size-4 shrink-0" />
              <span>Subscription scheduled for cancellation at period end.</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelDialogOpen(false)}
              disabled={cancelling}
            >
              Keep subscription
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmCancel}
              disabled={cancelling || cancelSuccess}
            >
              {cancelling ? "Cancelling..." : "Confirm cancellation"}
            </Button>
          </div>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
