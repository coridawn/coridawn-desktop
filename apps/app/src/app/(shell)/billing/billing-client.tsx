"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatINR } from "@coridawn/i18n";
import { GST_STATE_MAP, validateGstin } from "@coridawn/tax";
import type {
  AccountBillingProfileData,
  AccountUsageMetrics,
  BillingInvoiceRecord,
  BillingViewState,
  CompanyEntitlements,
  PlatformGstInvoice,
  SubscriptionRecord,
} from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  ArrowRightIcon,
  BuildingIcon,
  CheckCircle2Icon,
  CreditCardIcon,
  EditIcon,
  LockIcon,
  PrinterIcon,
  ReceiptIcon,
  RefreshCwIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";
import { useCompanyHref } from "@/lib/company-urls";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { BILLING_PLANS } from "@/modules/billing/types";
import { updateBillingProfileAction } from "@/modules/settings/account-actions";
import {
  cancelSubscriptionAction,
  getPlatformGstInvoiceAction,
  manageSubscriptionAction,
} from "./actions";

const INDIAN_STATES = Array.from(GST_STATE_MAP.entries())
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export interface BillingClientProps {
  subscription: SubscriptionRecord | null;
  entitlements: CompanyEntitlements | null;
  invoices: BillingInvoiceRecord[];
  usage: AccountUsageMetrics;
  billingProfile: AccountBillingProfileData;
  viewState: BillingViewState;
  reason?: string;
  defaultEmail?: string;
}

function formatWholeINR(val: string): string {
  return formatINR(val).replace(/\.00$/, "");
}

function QuotaColumn({
  label,
  used,
  max,
  helper,
  badge,
  actionHref,
  actionLabel,
  className,
}: {
  label: string;
  used: number;
  max: number;
  helper: string;
  badge?: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  const safeMax = Math.max(1, max);
  const ratio = Math.min(100, Math.round((used / safeMax) * 100));
  const barTone =
    ratio >= 100
      ? "bg-destructive"
      : ratio >= 80
        ? "bg-warning"
        : "bg-primary";

  return (
    <div className={className}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">
            {label}
          </span>
          <span className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
            {used}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              / {max}
            </span>
          </span>
        </div>
        {badge && <Badge variant="success-light">{badge}</Badge>}
      </div>

      <div className="mt-3 flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={safeMax}
          aria-valuenow={Math.min(used, safeMax)}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full transition-colors ${barTone}`}
            style={{ width: `${Math.max(used > 0 ? 6 : 0, ratio)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{helper}</span>
          {actionHref && actionLabel && (
            <Link
              href={actionHref}
              className="shrink-0 font-medium text-primary hover:underline"
            >
              {actionLabel}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function BillingClient({
  subscription,
  entitlements,
  invoices,
  usage,
  billingProfile,
  viewState,
  reason,
  defaultEmail,
}: BillingClientProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();

  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [mandateActionLoading, setMandateActionLoading] = useState<
    "PAUSE" | "ACTIVATE" | null
  >(null);
  const [mandateNotice, setMandateNotice] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] =
    useState<BillingInvoiceRecord | null>(null);
  const [gstBreakup, setGstBreakup] = useState<PlatformGstInvoice | null>(null);

  // Editable B2B GSTIN Billing Profile (inside Dialog)
  const [legalName, setLegalName] = useState(billingProfile.legalName ?? "");
  const [gstin, setGstin] = useState(billingProfile.gstin ?? "");
  const [stateCode, setStateCode] = useState(billingProfile.stateCode ?? "27");
  const [billingEmail, setBillingEmail] = useState(
    billingProfile.billingEmail ?? defaultEmail ?? "",
  );
  const [address, setAddress] = useState(billingProfile.address ?? "");
  const [city, setCity] = useState(billingProfile.city ?? "");
  const [pincode, setPincode] = useState(billingProfile.pincode ?? "");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, startSavingProfile] = useTransition();

  useAssistantPageContext({
    pathname: "/billing",
    pageTitle: "Plan & billing",
    module: "billing",
    visibleSummary: {
      state: viewState.kind,
      plan: viewState.planId,
      invoiceCount: invoices.length,
    },
  });

  const activeCatalogPlan =
    BILLING_PLANS.find((p) => p.id === viewState.planId) ?? BILLING_PLANS[0]!;
  const monthlyRateStr = new Decimal(activeCatalogPlan.monthlyPrice).toFixed(0);
  const annualRateStr = new Decimal(activeCatalogPlan.yearlyPrice).toFixed(0);
  const stateName =
    GST_STATE_MAP.get(billingProfile.stateCode ?? "27") ?? "Maharashtra";

  const primaryHref =
    viewState.primaryCtaHref.startsWith("/billing") && subscription
      ? hrefFor(viewState.primaryCtaHref)
      : viewState.primaryCtaHref;

  const secondaryHref =
    viewState.secondaryCtaHref &&
    viewState.secondaryCtaHref.startsWith("/billing") &&
    subscription
      ? hrefFor(viewState.secondaryCtaHref)
      : viewState.secondaryCtaHref;

  const cleanGstin = gstin.trim().toUpperCase();
  const isGstinValid =
    cleanGstin.length === 15 && Boolean(validateGstin(cleanGstin).valid);

  const invoiceColumns = useMemo<DataTableColumn<BillingInvoiceRecord>[]>(
    () => [
      {
        id: "invoiceNumber",
        header: "Invoice #",
        dataType: "text",
        sortable: true,
        cell: (row) => (
          <span className="font-medium tabular-nums text-foreground">
            {row.invoiceNumber}
          </span>
        ),
      },
      {
        id: "planName",
        header: "Plan",
        dataType: "text",
        cell: (row) => (
          <span className="capitalize text-muted-foreground">
            {row.planName ?? "Coridawn Annual"}
          </span>
        ),
      },
      {
        id: "total",
        header: "Total (incl. GST)",
        dataType: "text",
        cell: (row) => {
          const total = new Decimal(row.amount || "0")
            .plus(new Decimal(row.taxAmount || "0"))
            .toFixed(2);
          return <span className="tabular-nums">{formatINR(total)}</span>;
        },
      },
      {
        id: "status",
        header: "Status",
        dataType: "text",
        cell: (row) => (
          <Badge
            variant={
              row.status === "paid"
                ? "success-light"
                : row.status === "open"
                  ? "warning-light"
                  : "outline"
            }
          >
            {row.status}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "",
        dataType: "text",
        cell: (row) => (
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={async () => {
              setSelectedInvoice(row);
              setGstBreakup(null);
              if (subscription && !subscription.isDemo) {
                const res = await getPlatformGstInvoiceAction(row.id);
                if (res.ok && res.data) {
                  setGstBreakup(res.data);
                }
              }
            }}
          >
            Download PDF
          </Button>
        ),
      },
    ],
    [subscription],
  );

  async function handleMandateAction(action: "PAUSE" | "ACTIVATE") {
    setMandateActionLoading(action);
    setMandateNotice(null);
    try {
      const res = await manageSubscriptionAction(action);
      if (!res.ok) {
        toastManager.add({
          title: res.error ?? "Could not update Cashfree mandate.",
          type: "error",
        });
        return;
      }
      setMandateNotice(
        action === "PAUSE"
          ? "Cashfree AutoPay paused. Resume anytime to keep your books unlocked."
          : "Cashfree AutoPay resumed.",
      );
      router.refresh();
    } finally {
      setMandateActionLoading(null);
    }
  }

  async function handleCancelConfirm() {
    setCancelling(true);
    try {
      const res = await cancelSubscriptionAction(false);
      if (!res.ok) {
        toastManager.add({
          title: res.error ?? "Could not cancel renewal.",
          type: "error",
        });
        return;
      }
      toastManager.add({
        title: "Annual renewal cancelled at period end",
        type: "success",
      });
      setCancelDialogOpen(false);
      router.refresh();
    } finally {
      setCancelling(false);
    }
  }

  function handleSaveBillingProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    startSavingProfile(async () => {
      const res = await updateBillingProfileAction({
        legalName: legalName.trim(),
        gstin: cleanGstin,
        stateCode,
        billingEmail: billingEmail.trim(),
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
      });
      if (!res.ok) {
        setProfileError(res.error);
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: "Billing & GST profile updated",
        type: "success",
      });
      setEditProfileOpen(false);
      router.refresh();
    });
  }

  const selectedGrandTotal = selectedInvoice
    ? (gstBreakup?.grandTotal ??
      new Decimal(selectedInvoice.amount || "0")
        .plus(new Decimal(selectedInvoice.taxAmount || "0"))
        .toFixed(2))
    : "0.00";

  const maxCompanies = entitlements?.maxCompanies ?? usage.maxCompanies;
  const maxUsers = entitlements?.maxUsers ?? usage.maxUsers;
  const freeCaSeats = entitlements?.freeCaSeats ?? usage.freeCaSeats;
  const isTrialState =
    viewState.kind === "TRIALING_NO_MANDATE" ||
    viewState.kind === "TRIALING_WITH_MANDATE";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {reason === "company_limit" && (
        <Alert variant="warning">
          <AlertTitle>Company slot limit reached</AlertTitle>
          <AlertDescription>
            Upgrade to a higher annual plan to add more active companies. Sample
            workspaces never count toward your limit.
          </AlertDescription>
          <AlertAction>
            <Button
              render={<Link href={hrefFor("/billing/plans")} />}
              variant="primary"
              size="sm"
              shape="pill"
            >
              View annual plans
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* 1. Plan Summary Card — Single Primary Plan CTA */}
      <Card
        data-testid="billing-plan-summary"
        className="cd-plan-card rounded-3xl p-6"
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {isTrialState
                    ? `${activeCatalogPlan.displayName} Trial`
                    : viewState.kind === "DEMO"
                      ? "Scale preview"
                      : `${activeCatalogPlan.displayName} plan`}
                </h2>
                <Badge variant={viewState.badgeVariant}>
                  {viewState.badgeLabel}
                </Badge>
              </div>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {viewState.subcopy}
              </p>
              {subscription && !subscription.isDemo && (
                <p className="text-xs tabular-nums text-muted-foreground">
                  {formatWholeINR(monthlyRateStr)}/mo · Billed annually at{" "}
                  {formatWholeINR(annualRateStr)}/yr + 18% GST via Cashfree
                  Payments
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                render={<Link href={primaryHref} />}
                variant="primary"
                shape="pill"
                size="md"
                data-testid="billing-primary-plan-cta"
                className="cd-btn-tactile-pill gap-1.5"
              >
                <span>{viewState.primaryCtaLabel}</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
              {viewState.showMandateActions &&
              subscription &&
              !subscription.isDemo ? (
                <Button
                  type="button"
                  variant="tertiary"
                  shape="pill"
                  size="md"
                  onClick={() => setCancelDialogOpen(true)}
                >
                  Cancel renewal
                </Button>
              ) : viewState.secondaryCtaLabel && secondaryHref ? (
                <Button
                  render={<Link href={secondaryHref} />}
                  variant="secondary"
                  shape="pill"
                  size="md"
                >
                  {viewState.secondaryCtaLabel}
                </Button>
              ) : null}
            </div>
          </div>

          {/* Compact Bottom Summary Strip */}
          <div className="grid grid-cols-1 gap-3 border-t border-border/50 pt-4 sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <ReceiptIcon
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-foreground">
                  Unlimited GST vouchers
                </span>
                <span className="text-xs text-muted-foreground">
                  Zero monthly caps
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <BuildingIcon
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="flex flex-col">
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {maxCompanies} company slot{maxCompanies === 1 ? "" : "s"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Sample workspaces excluded
                </span>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <UsersIcon
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="flex flex-col">
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {freeCaSeats} free CA seat{freeCaSeats === 1 ? "" : "s"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Always complimentary
                </span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Unified 3-Column Usage & Quotas Card */}
      <Card
        data-testid="billing-usage-card"
        className="cd-plan-card rounded-3xl p-6"
      >
        <CardHeader className="p-0 pb-4">
          <CardTitle>Usage &amp; quotas</CardTitle>
          <CardDescription>
            Real workspaces and active seats across your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border/50">
            <QuotaColumn
              label="Active companies"
              used={usage.ownedCompanies}
              max={maxCompanies}
              helper={
                usage.demoCompanies > 0
                  ? `${usage.demoCompanies} sample workspace excluded`
                  : "Sample workspaces don't count"
              }
              actionHref="/companies/new"
              actionLabel="+ New company"
              className="md:pe-6"
            />
            <QuotaColumn
              label="Team members"
              used={usage.teamMembers}
              max={maxUsers}
              helper="Owners, admins, staff, and viewers"
              className="md:px-6"
            />
            <QuotaColumn
              label="Complimentary CA seats"
              used={usage.externalCaSeats}
              max={freeCaSeats}
              badge="Always free"
              helper="External CAs & auditors"
              className="md:ps-6"
            />
          </div>
        </CardContent>
      </Card>

      {/* 3. 2-Column Operational Row: Cashfree Payment Method & B2B GST Profile */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="cd-plan-card flex flex-col justify-between rounded-3xl p-6">
          <CardHeader className="p-0 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <CreditCardIcon
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <CardTitle>Cashfree payment method</CardTitle>
              </div>
              {viewState.showMandateActions &&
              subscription?.cashfreeSubscriptionId ? (
                <Badge variant="success-light">Mandate active</Badge>
              ) : viewState.kind === "DEMO" ? (
                <Badge variant="info-light">Sample</Badge>
              ) : (
                <Badge variant="outline">No card on file</Badge>
              )}
            </div>
            <CardDescription className="pt-1">
              {viewState.kind === "DEMO"
                ? "Sample workspaces never require a Cashfree mandate or payment method."
                : viewState.showMandateActions
                  ? "Annual AutoPay mandate verified via Cashfree Payments."
                  : "No payment method attached yet — zero automatic charges."}
            </CardDescription>
          </CardHeader>

          <CardContent className="p-0 pb-4">
            <div className="flex items-center gap-2 rounded-2xl bg-surface-subdued p-3.5 text-xs text-muted-foreground">
              <LockIcon
                className="size-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>
                Cashfree Payments supports UPI AutoPay, Cards &amp; NetBanking
              </span>
            </div>
            {mandateNotice && (
              <p className="mt-3 text-xs font-medium text-foreground">
                {mandateNotice}
              </p>
            )}
          </CardContent>

          <CardFooter className="flex flex-wrap items-center gap-2 p-0">
            {viewState.showMandateActions &&
            subscription &&
            !subscription.isDemo ? (
              <>
                {subscription.status === "paused" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    shape="pill"
                    size="sm"
                    disabled={mandateActionLoading !== null}
                    onClick={() => handleMandateAction("ACTIVATE")}
                    className="gap-1.5"
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    <span>
                      {mandateActionLoading === "ACTIVATE"
                        ? "Resuming..."
                        : "Resume AutoPay"}
                    </span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    shape="pill"
                    size="sm"
                    disabled={mandateActionLoading !== null}
                    onClick={() => handleMandateAction("PAUSE")}
                  >
                    {mandateActionLoading === "PAUSE"
                      ? "Pausing..."
                      : "Pause AutoPay"}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="tertiary"
                  shape="pill"
                  size="sm"
                  onClick={() => setCancelDialogOpen(true)}
                >
                  Cancel renewal
                </Button>
              </>
            ) : (
              <Button
                render={<Link href={hrefFor("/billing/plans")} />}
                variant="secondary"
                shape="pill"
                size="sm"
              >
                {viewState.kind === "DEMO"
                  ? "View annual plans"
                  : "Attach payment via Cashfree"}
              </Button>
            )}
          </CardFooter>
        </Card>

        {/* B2B GST Billing Profile Card */}
        <Card className="cd-plan-card flex flex-col justify-between rounded-3xl p-6">
          <CardHeader className="p-0 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <CardTitle>B2B GST billing details</CardTitle>
                <CardDescription>
                  Appears on every 18% GST tax invoice for ITC claims.
                </CardDescription>
              </div>
              {billingProfile.gstin ? (
                <Badge variant="success-light">ITC ready</Badge>
              ) : (
                <Badge variant="outline">B2C</Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-0 pb-4">
            <dl className="grid grid-cols-1 gap-2.5 rounded-2xl bg-surface-subdued p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Legal name</dt>
                <dd className="font-medium text-foreground">
                  {billingProfile.legalName || "Not set yet"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">GSTIN</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {billingProfile.gstin || "Unregistered"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Place of supply</dt>
                <dd className="font-medium text-foreground">
                  {billingProfile.stateCode ?? "27"} — {stateName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Billing email</dt>
                <dd className="truncate font-medium text-foreground">
                  {billingProfile.billingEmail || defaultEmail || "Not set"}
                </dd>
              </div>
            </dl>
          </CardContent>

          <CardFooter className="p-0">
            <Button
              type="button"
              variant="secondary"
              shape="pill"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setProfileError(null);
                setEditProfileOpen(true);
              }}
            >
              <EditIcon className="size-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </CardFooter>
        </Card>
      </div>

      {/* 4. Billing Invoices & Tax Receipts Table (Shared Empty-State Fixed DataTable) */}
      <Card
        data-testid="billing-invoices-card"
        className="cd-plan-card rounded-3xl p-6"
      >
        <CardHeader className="p-0 pb-4">
          <div className="flex items-center gap-2">
            <ReceiptIcon className="size-4 text-primary" aria-hidden="true" />
            <CardTitle>Invoices &amp; tax receipts</CardTitle>
          </div>
          <CardDescription>
            Download GST-compliant annual receipts anytime.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            embedded
            columns={invoiceColumns}
            data={invoices}
            getRowId={(r) => r.id}
            ariaLabel="Billing invoices"
            emptyIllustration="sales-invoices-empty"
            emptyIllustrationSize="sm"
            emptyTitle="No invoices yet"
            emptyDescription="Your 18% GST tax invoices appear here automatically after your first Cashfree annual payment."
          />
        </CardContent>
      </Card>

      {/* Edit B2B GST Billing Profile Dialog */}
      <Dialog open={editProfileOpen} onOpenChange={setEditProfileOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Edit B2B GST billing details</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <form
              id="gst-billing-form"
              onSubmit={handleSaveBillingProfile}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bp-legal">Business / Legal name</Label>
                <Input
                  id="bp-legal"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="e.g. Sharma Trading Pvt. Ltd."
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="bp-gstin">GSTIN (optional)</Label>
                  {isGstinValid && (
                    <Badge variant="success-light" className="gap-1">
                      <CheckCircle2Icon
                        className="size-3"
                        aria-hidden="true"
                      />
                      <span>18% ITC enabled</span>
                    </Badge>
                  )}
                </div>
                <Input
                  id="bp-gstin"
                  value={gstin}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase().slice(0, 15);
                    setGstin(v);
                    if (v.length >= 2 && GST_STATE_MAP.has(v.slice(0, 2))) {
                      setStateCode(v.slice(0, 2));
                    }
                  }}
                  placeholder="27AAAAA0000A1Z5"
                  className="uppercase tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bp-state">State / Place of supply</Label>
                <Select
                  value={stateCode}
                  onValueChange={(v) => {
                    if (typeof v === "string") setStateCode(v);
                  }}
                >
                  <SelectTrigger id="bp-state" className="w-full">
                    <SelectValue placeholder="Select state" />
                  </SelectTrigger>
                  <SelectPopup>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bp-email">Billing email</Label>
                <Input
                  id="bp-email"
                  type="email"
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                  placeholder="accounts@company.com"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="bp-address">Registered address</Label>
                <Input
                  id="bp-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Building, street, locality"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bp-city">City</Label>
                  <Input
                    id="bp-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Pune"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bp-pin">PIN code</Label>
                  <Input
                    id="bp-pin"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) =>
                      setPincode(
                        e.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    placeholder="411014"
                    className="tabular-nums"
                  />
                </div>
              </div>
              {profileError && (
                <p role="alert" className="text-xs text-destructive">
                  {profileError}
                </p>
              )}
            </form>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              shape="pill"
              size="sm"
              onClick={() => setEditProfileOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="gst-billing-form"
              variant="primary"
              shape="pill"
              size="sm"
              disabled={savingProfile}
            >
              {savingProfile ? "Saving..." : "Save details"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Cancel Renewal Dialog */}
      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Cancel annual renewal?</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <p className="text-sm text-muted-foreground">
              Your workspace stays active until the end of your current annual
              billing period. Afterward, it moves to read-only mode so your
              books and exports always remain safe.
            </p>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              shape="pill"
              size="sm"
              onClick={() => setCancelDialogOpen(false)}
            >
              Keep plan
            </Button>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              shape="pill"
              size="sm"
              disabled={cancelling}
              onClick={handleCancelConfirm}
            >
              {cancelling ? "Cancelling..." : "Confirm cancellation"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Invoice Receipt Dialog */}
      <Dialog
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => {
          if (!open) setSelectedInvoice(null);
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>
              Tax Invoice {selectedInvoice?.invoiceNumber}
            </DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {selectedInvoice && (
              <div className="flex flex-col gap-4 text-sm">
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-surface-subdued p-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Billed to</p>
                    <p className="font-medium text-foreground">
                      {billingProfile.legalName ||
                        gstBreakup?.recipient.name ||
                        "Account Holder"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {billingProfile.gstin
                        ? `GSTIN: ${billingProfile.gstin}`
                        : "Unregistered (B2C)"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">SAC Code</p>
                    <p className="font-medium tabular-nums text-foreground">
                      998313
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Annual SaaS Subscription
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Taxable value</span>
                    <span className="font-medium tabular-nums">
                      {formatINR(
                        gstBreakup?.totalTaxable ?? selectedInvoice.amount,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">GST (18%)</span>
                    <span className="font-medium tabular-nums">
                      {formatINR(
                        gstBreakup?.totalTax ?? selectedInvoice.taxAmount,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 font-semibold">
                    <span>Total Paid (INR)</span>
                    <span className="tabular-nums">
                      {formatINR(selectedGrandTotal)}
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
              shape="pill"
              size="sm"
              onClick={() => setSelectedInvoice(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              shape="pill"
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
