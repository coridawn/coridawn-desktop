"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatINR } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  LockIcon,
  CheckCircle2Icon,
  ReceiptIcon,
  AlertTriangleIcon,
  CheckIcon,
  PrinterIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { useCompanyHref } from "@/lib/company-urls";
import {
  cancelSubscriptionAction,
  getPlatformGstInvoiceAction,
  manageSubscriptionAction,
} from "./actions";
import type {
  BillingInvoiceRecord,
  CompanyEntitlements,
  PlatformGstInvoice,
  SubscriptionRecord,
} from "@coridawn/services";
import { compareDecimalValues } from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";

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
  const hrefFor = useCompanyHref();
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState(false);
  const [mandateActionLoading, setMandateActionLoading] = useState<
    "PAUSE" | "ACTIVATE" | null
  >(null);
  const [mandateNotice, setMandateNotice] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] =
    useState<BillingInvoiceRecord | null>(null);
  const [gstBreakup, setGstBreakup] = useState<PlatformGstInvoice | null>(null);

  const isTrial =
    subscription.status === "trialing" || subscription.status === "setup";
  const isPaused = subscription.status === "paused";
  const isLocked =
    subscription.status === "locked" ||
    subscription.status === "expired" ||
    subscription.status === "canceled" ||
    subscription.status === "cancelled";
  const isPastDue = subscription.status === "past_due";
  const trialDaysLeft = subscription.trialDaysLeft;

  useAssistantPageContext({
    pathname: "/billing",
    pageTitle: "Billing & Subscription",
    module: "billing",
    visibleSummary: {
      plan: subscription.planId,
      status: subscription.status,
      ...(isTrial ? { trialDaysLeft } : {}),
      invoiceCount: invoices.length,
    },
  });

  const invoiceColumns = useMemo<
    ColumnDef<DataGridFeatures, BillingInvoiceRecord, unknown>[]
  >(
    () => [
      {
        accessorKey: "invoiceNumber",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Invoice number" />
        ),
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-foreground">
            {row.original.invoiceNumber}
          </span>
        ),
      },
      {
        id: "period",
        accessorFn: (invoice) =>
          invoice.periodStart && invoice.periodEnd
            ? `${invoice.periodStart} to ${invoice.periodEnd}`
            : "Current period",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Billing period" />
        ),
      },
      {
        accessorKey: "amount",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Amount" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-foreground">
            {formatINR(row.original.amount)}
          </span>
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => {
          const variant =
            row.original.status === "paid"
              ? "success-light"
              : row.original.status === "open"
                ? "warning-light"
                : "outline";
          return <Badge variant={variant}>{row.original.status}</Badge>;
        },
      },
      {
        id: "receipt",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Receipt" />
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => {
              setSelectedInvoice(row.original);
              setGstBreakup(null);
              void getPlatformGstInvoiceAction(row.original.id).then((res) => {
                if (res.ok && res.data) setGstBreakup(res.data);
              });
            }}
          >
            <ReceiptIcon className="size-3.5" aria-hidden="true" />
            <span>Tax Invoice</span>
          </Button>
        ),
      },
    ],
    [],
  );
  const invoiceTable = useTable({
    features: dataGridFeatures,
    data: invoices,
    columns: invoiceColumns,
    getRowId: (invoice) => invoice.id,
  });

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
      const res = await cancelSubscriptionAction(false);
      if (res.ok) {
        setCancelSuccess(true);
        setTimeout(() => {
          setCancelDialogOpen(false);
          router.refresh();
        }, 900);
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleMandateAction(action: "PAUSE" | "ACTIVATE") {
    setMandateActionLoading(action);
    setMandateNotice(null);
    try {
      const res = await manageSubscriptionAction(action);
      if (!res.ok) {
        setMandateNotice(res.error || "Unable to update AutoPay mandate.");
        return;
      }
      if (res.data.manageUrl && /^https?:\/\//i.test(res.data.manageUrl)) {
        window.location.assign(res.data.manageUrl);
        return;
      }
      setMandateNotice(
        action === "PAUSE"
          ? "AutoPay paused. Resume anytime to re-enable voucher writes."
          : "AutoPay resumed and subscription is active.",
      );
      router.refresh();
    } finally {
      setMandateActionLoading(null);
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
          <h2 className="font-semibold text-sm text-foreground">
            Company limit reached
          </h2>
          <p className="text-muted-foreground">
            Your current plan includes 1 company. Upgrade to Growth or Business
            to manage additional companies under one account.
          </p>
        </section>
      )}

      {/* Active Subscription Overview Card */}
      <div className="rounded-card border-0 bg-card p-card-pad shadow-container space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                {subscription.planDisplayName || "Growth Plan"}
              </h2>
              {isTrial ? (
                <Badge variant="info-light">
                  {subscription.status === "setup"
                    ? `Free Setup (${subscription.setupDaysLeft}d left)`
                    : `Trial (${trialDaysLeft} days remaining)`}
                </Badge>
              ) : isPaused ? (
                <Badge variant="warning-light">Paused</Badge>
              ) : isLocked ? (
                <Badge variant="destructive-light">Locked — Read-only</Badge>
              ) : isPastDue ? (
                <Badge variant="warning-light">Past due (Grace period)</Badge>
              ) : (
                <Badge variant="success-light">Active</Badge>
              )}
              {subscription.cancelAtPeriodEnd && (
                <Badge variant="outline">Cancels at period end</Badge>
              )}
              {subscription.promoApplied && (
                <Badge variant="outline">14-day promo applied</Badge>
              )}
            </div>
            <p className="text-xs text-text-secondary">
              {subscription.interval === "yearly"
                ? "Billed annually"
                : "Billed monthly"}{" "}
              · Next payment scheduled for{" "}
              <span className="font-medium text-foreground">
                {renewalDateStr}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              render={<Link href={hrefFor("/billing/plans")} />}
            >
              <span>Change plan</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>

            {isPaused || subscription.cancelAtPeriodEnd ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={mandateActionLoading === "ACTIVATE"}
                onClick={() => void handleMandateAction("ACTIVATE")}
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                <span>Resume AutoPay</span>
              </Button>
            ) : subscription.status === "active" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={mandateActionLoading === "PAUSE"}
                onClick={() => void handleMandateAction("PAUSE")}
              >
                Pause AutoPay
              </Button>
            ) : null}

            {!subscription.cancelAtPeriodEnd && !isLocked && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setCancelDialogOpen(true)}
              >
                Cancel subscription
              </Button>
            )}
          </div>
        </div>

        {mandateNotice && (
          <div
            role="status"
            className="rounded-xl bg-surface-subdued px-4 py-2.5 text-xs text-foreground"
          >
            {mandateNotice}
          </div>
        )}

        {/* Feature Entitlements Badges Grid */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Included in your plan
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {(
              [
                {
                  key: "gst_reports",
                  label: "Unlimited Vouchers & GST",
                },
                {
                  key: "ai_assistant",
                  label: "Scout AI & E-Invoicing",
                },
                {
                  key: "cost_centres",
                  label: "Cost & Profit Centres",
                },
                {
                  key: "sql_report_studio",
                  label: "Guarded SQL Studio",
                },
              ] as const
            ).map((feat) => {
              const enabled = Boolean(entitlements.features[feat.key]);
              return (
                <div
                  key={feat.key}
                  className="p-3 rounded-xl bg-surface-subdued border border-border/60 flex items-center gap-2"
                >
                  {enabled ? (
                    <CheckCircle2Icon className="size-4 text-success-foreground shrink-0" />
                  ) : (
                    <LockIcon className="size-4 text-muted-foreground shrink-0" />
                  )}
                  <span
                    className={
                      enabled
                        ? "font-medium text-foreground"
                        : "text-muted-foreground"
                    }
                  >
                    {feat.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Plan Quotas Card */}
      <div className="rounded-card border-0 bg-card p-card-pad shadow-container space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">
            Included quotas & limits
          </h3>
          <p className="text-xs text-text-secondary">
            Zero artificial voucher caps across all tiers, with complimentary CA
            seats.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="p-4 rounded-card border border-border-subdued bg-surface-subdued space-y-1">
            <div className="flex justify-between items-center text-label">
              <span className="font-medium text-foreground">
                Vouchers & Journals
              </span>
              <span className="font-semibold text-success-foreground">
                Unlimited
              </span>
            </div>
            <span className="text-caption block">
              Sales, purchases, receipts, payments & journals
            </span>
          </div>

          <div className="p-4 rounded-card border border-border-subdued bg-surface-subdued space-y-1">
            <div className="flex justify-between items-center text-label">
              <span className="font-medium text-foreground">
                Companies / GSTINs
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {entitlements.maxCompanies} max
              </span>
            </div>
            <span className="text-caption block">
              Isolated multi-company GSTIN workspaces
            </span>
          </div>

          <div className="p-4 rounded-card border border-border-subdued bg-surface-subdued space-y-1">
            <div className="flex justify-between items-center text-label">
              <span className="font-medium text-foreground">
                Team & External CA Seats
              </span>
              <span className="font-semibold tabular-nums text-primary">
                {entitlements.maxUsers} + {entitlements.freeCaSeats} CA
              </span>
            </div>
            <span className="text-caption block">
              External Chartered Accountant seats never count against team limit
            </span>
          </div>
        </div>
      </div>

      {/* Invoices History Table */}
      <div className="rounded-card border-0 bg-card p-card-pad shadow-container space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h3 className="text-heading-sm text-foreground">
              Billing invoices & tax receipts
            </h3>
            <p className="text-caption">
              Statutory 18% GST tax invoices with input credit (ITC)
              eligibility.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-card">
          <DataGrid
            table={invoiceTable}
            recordCount={invoices.length}
            emptyMessage="No billing invoices generated yet. Invoices appear here after your first billing cycle."
            tableLayout={{
              ...RECORD_TABLE_LAYOUT,
              columnsResizable: true,
              columnsVisibility: false,
            }}
          >
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
            <div className="border-t border-border px-3.5">
              <DataGridPagination />
            </div>
          </DataGrid>
        </div>
      </div>

      {/* Statutory Security & Mandate Guarantee */}
      <div className="rounded-card border-0 bg-card p-card-pad shadow-container space-y-3">
        <h3 className="text-sm font-semibold text-foreground">
          Payment mandate & security
        </h3>
        <p className="text-xs text-text-secondary max-w-2xl leading-relaxed">
          Payments are secured via recurring e-mandates adhering to RBI
          recurring transaction guidelines. Subscriptions can be paused,
          changed, or canceled at any time with zero lock-in or penalties.
        </p>
        <div className="flex items-center gap-2 pt-1 text-xs text-success-foreground font-medium">
          <LockIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>
            Statutory Compliant · 256-bit TLS Encryption · Zero Card Data Stored
            on Host
          </span>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogPopup size="sm">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <AlertTriangleIcon className="size-5" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <DialogTitle>Cancel subscription?</DialogTitle>
                <p className="text-xs text-muted-foreground">
                  You will retain access until the end of your billing period.
                </p>
              </div>
            </div>
          </DialogHeader>

          <DialogPanel className="space-y-3">
            <p className="text-xs text-text-secondary leading-relaxed">
              Are you sure you want to cancel your{" "}
              {subscription.planDisplayName || "Pro"} subscription? After your
              period ends, your account will be downgraded to the free Starter
              tier.
            </p>

            {cancelSuccess && (
              <div className="p-2.5 rounded-lg border border-success/15 bg-success/10 text-success-foreground text-xs font-medium flex items-center gap-1.5">
                <CheckIcon className="size-4 shrink-0" />
                <span>
                  Subscription scheduled for cancellation at period end.
                </span>
              </div>
            )}
          </DialogPanel>

          <DialogFooter>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCancelDialogOpen(false)}
              disabled={cancelling}
            >
              Keep subscription
            </Button>
            <Button
              variant="primary"
              tone="critical"
              size="sm"
              onClick={handleConfirmCancel}
              disabled={cancelling || cancelSuccess}
              loading={cancelling}
            >
              Confirm cancellation
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => {
          if (!open) setSelectedInvoice(null);
        }}
      >
        <DialogPopup size="md" className="max-w-lg">
          <DialogHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <DialogTitle>GST Tax Invoice · SAC 998313</DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {selectedInvoice?.invoiceNumber}
                </p>
              </div>
              <Badge variant="success-light">
                {selectedInvoice?.status ?? "paid"}
              </Badge>
            </div>
          </DialogHeader>

          <DialogPanel>
            {selectedInvoice && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3">
                  <div>
                    <p className="text-muted-foreground">Supplier</p>
                    <p className="font-medium text-foreground">
                      Coridawn Technologies Pvt. Ltd.
                    </p>
                    <p className="text-muted-foreground">
                      GSTIN: 27AABCI1234F1Z5 · SAC 998313
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">
                      Recipient &amp; Period
                    </p>
                    <p className="font-medium text-foreground">
                      {gstBreakup?.recipient.name ?? "Customer Workspace"}
                    </p>
                    <p className="text-muted-foreground tabular-nums">
                      {gstBreakup?.recipient.gstin
                        ? `GSTIN: ${gstBreakup.recipient.gstin} (B2B)`
                        : "Unregistered (B2C)"}
                    </p>
                    <p className="text-muted-foreground tabular-nums">
                      {selectedInvoice.periodStart ?? "—"} to{" "}
                      {selectedInvoice.periodEnd ?? "—"}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-border pt-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Taxable Value (
                      {(
                        selectedInvoice.planName ?? subscription.planName
                      ).toUpperCase()}
                      )
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatINR(
                        gstBreakup?.totalTaxable ?? selectedInvoice.amount,
                      )}
                    </span>
                  </div>
                  {gstBreakup && gstBreakup.lineItem.igstRate > 0 ? (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        IGST ({gstBreakup.lineItem.igstRate}%)
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatINR(gstBreakup.lineItem.igstAmount)}
                      </span>
                    </div>
                  ) : gstBreakup ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          CGST ({gstBreakup.lineItem.cgstRate}%)
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatINR(gstBreakup.lineItem.cgstAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          SGST ({gstBreakup.lineItem.sgstRate}%)
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatINR(gstBreakup.lineItem.sgstAmount)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        GST (18% — CGST 9% + SGST 9% / IGST 18%)
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatINR(selectedInvoice.taxAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
                    <span>Total Paid (INR)</span>
                    <span className="tabular-nums">
                      {formatINR(
                        gstBreakup?.grandTotal ??
                          (
                            Number(selectedInvoice.amount) +
                            Number(selectedInvoice.taxAmount)
                          ).toFixed(2),
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </DialogPanel>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSelectedInvoice(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => window.print()}
            >
              <PrinterIcon className="size-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
