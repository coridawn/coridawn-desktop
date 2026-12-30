import {
  PLAN_BY_ID,
  normalizePlanId,
  type PlanId,
} from "@coridawn/config/plans";
import type { SubscriptionStatus } from "./types";

export type BillingStateKind =
  | "DEMO"
  | "FREE"
  | "TRIALING_NO_MANDATE"
  | "TRIALING_WITH_MANDATE"
  | "ACTIVE"
  | "PAST_DUE"
  | "CANCELLED"
  | "LOCKED";

export interface BillingViewStateInput {
  isDemo?: boolean;
  hasCompany?: boolean;
  status?: SubscriptionStatus | string | null;
  planName?: PlanId | string | null;
  planDisplayName?: string | null;
  trialDaysLeft?: number;
  hasMandate?: boolean;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
  interval?: "monthly" | "yearly";
}

export interface BillingViewState {
  kind: BillingStateKind;
  planId: PlanId;
  badgeLabel: string;
  badgeVariant:
    | "info-light"
    | "success-light"
    | "warning-light"
    | "destructive-light"
    | "outline";
  headline: string;
  subcopy: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string | null;
  secondaryCtaHref: string | null;
  showPromoPricing: boolean;
  showTrialBadgesOnCards: boolean;
  showMandateActions: boolean;
  sidebarLabel: string;
  sidebarMeta: string;
  sidebarCtaLabel: string;
  sidebarCtaHref: string;
}

function formatDateEnIn(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Single source of truth for truthful, non-contradictory billing copy across
 * `/billing`, `/billing/plans`, and the sidebar plan/trial widget.
 */
export function resolveBillingViewState(
  input: BillingViewStateInput,
): BillingViewState {
  const planId = normalizePlanId(input.planName ?? "starter");
  const catalog = PLAN_BY_ID[planId];
  const displayName =
    input.planDisplayName && input.planDisplayName !== "Sample Workspace"
      ? input.planDisplayName
      : catalog.displayName;
  const daysLeft = Math.max(0, input.trialDaysLeft ?? 0);
  const periodEndFormatted = formatDateEnIn(input.currentPeriodEnd);

  if (input.isDemo) {
    return {
      kind: "DEMO",
      planId: "scale",
      badgeLabel: "Sample Workspace",
      badgeVariant: "info-light",
      headline: "You're exploring sample data",
      subcopy:
        "All Scale features are unlocked in this sandbox. Sample workspaces are never billed and never count toward your company limit.",
      primaryCtaLabel: "Create my real company",
      primaryCtaHref: "/companies/new",
      secondaryCtaLabel: "Compare plans",
      secondaryCtaHref: "/billing/plans",
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: false,
      sidebarLabel: "Sample Workspace",
      sidebarMeta: "No charge",
      sidebarCtaLabel: "Create real company",
      sidebarCtaHref: "/companies/new",
    };
  }

  if (input.hasCompany === false) {
    return {
      kind: "FREE",
      planId: "starter",
      badgeLabel: "No company yet",
      badgeVariant: "outline",
      headline: "No active subscription",
      subcopy:
        "Create your first company to start your 14-day free evaluation, or choose a plan now so your GST books are ready on day one.",
      primaryCtaLabel: "Create your business",
      primaryCtaHref: "/companies/new",
      secondaryCtaLabel: "View plans",
      secondaryCtaHref: "/billing/plans",
      showPromoPricing: false,
      showTrialBadgesOnCards: true,
      showMandateActions: false,
      sidebarLabel: "Free Account",
      sidebarMeta: "0 companies",
      sidebarCtaLabel: "Choose plan",
      sidebarCtaHref: "/billing/plans",
    };
  }

  const status = (input.status ?? "trialing").toLowerCase();

  if (status === "past_due") {
    return {
      kind: "PAST_DUE",
      planId,
      badgeLabel: "Past due",
      badgeVariant: "warning-light",
      headline: `${displayName} payment needs attention`,
      subcopy:
        "Your last AutoPay renewal failed. Update your payment method to keep writing vouchers without interruption.",
      primaryCtaLabel: "Fix payment method",
      primaryCtaHref: "/billing",
      secondaryCtaLabel: "View plans",
      secondaryCtaHref: "/billing/plans",
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: true,
      sidebarLabel: `${displayName} · Past due`,
      sidebarMeta: "Action needed",
      sidebarCtaLabel: "Fix payment",
      sidebarCtaHref: "/billing",
    };
  }

  if (status === "locked" || status === "expired") {
    return {
      kind: "LOCKED",
      planId,
      badgeLabel: "Locked",
      badgeVariant: "destructive-light",
      headline: "Your workspace is in read-only mode",
      subcopy:
        "Your books and exports remain safely accessible. Pick a plan to resume creating invoices, bills, and vouchers.",
      primaryCtaLabel: "Reactivate plan",
      primaryCtaHref: "/billing/plans",
      secondaryCtaLabel: null,
      secondaryCtaHref: null,
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: false,
      sidebarLabel: "Read-only",
      sidebarMeta: "Trial ended",
      sidebarCtaLabel: "Renew plan",
      sidebarCtaHref: "/billing/plans",
    };
  }

  if (
    status === "canceled" ||
    status === "cancelled" ||
    input.cancelAtPeriodEnd
  ) {
    return {
      kind: "CANCELLED",
      planId,
      badgeLabel: "Cancelling",
      badgeVariant: "warning-light",
      headline: `${displayName} cancels${periodEndFormatted ? ` on ${periodEndFormatted}` : " at period end"}`,
      subcopy:
        "You keep full access until the end of your current billing period. Resume anytime to avoid moving to read-only mode.",
      primaryCtaLabel: "Resume plan",
      primaryCtaHref: "/billing",
      secondaryCtaLabel: "View plans",
      secondaryCtaHref: "/billing/plans",
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: true,
      sidebarLabel: `${displayName} Plan`,
      sidebarMeta: periodEndFormatted
        ? `Ends ${periodEndFormatted}`
        : "Cancelling",
      sidebarCtaLabel: "Manage",
      sidebarCtaHref: "/billing",
    };
  }

  if (status === "active" && (input.hasMandate || daysLeft === 0)) {
    return {
      kind: "ACTIVE",
      planId,
      badgeLabel: "Active",
      badgeVariant: "success-light",
      headline: `You're on ${displayName}`,
      subcopy: periodEndFormatted
        ? `Renews annually on ${periodEndFormatted} via Cashfree Payments. 18% GST tax invoices are issued automatically.`
        : `Your ${displayName} annual subscription is active with unlimited vouchers and GST reporting.`,
      primaryCtaLabel: "Change plan",
      primaryCtaHref: "/billing/plans",
      secondaryCtaLabel: null,
      secondaryCtaHref: null,
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: Boolean(input.hasMandate),
      sidebarLabel: `${displayName} Plan`,
      sidebarMeta: "Active",
      sidebarCtaLabel: "Manage",
      sidebarCtaHref: "/billing",
    };
  }

  // Trialing or Setup
  if (input.hasMandate) {
    return {
      kind: "TRIALING_WITH_MANDATE",
      planId,
      badgeLabel: `${daysLeft}d trial · Mandate active`,
      badgeVariant: "info-light",
      headline: `${displayName} trial active`,
      subcopy: periodEndFormatted
        ? `Your Cashfree Payments mandate is verified. Your first annual charge starts on ${periodEndFormatted} unless you cancel beforehand.`
        : `Your Cashfree Payments mandate is verified. You can change or cancel your plan anytime before the trial ends.`,
      primaryCtaLabel: "Change plan",
      primaryCtaHref: "/billing/plans",
      secondaryCtaLabel: null,
      secondaryCtaHref: null,
      showPromoPricing: false,
      showTrialBadgesOnCards: false,
      showMandateActions: true,
      sidebarLabel: `${displayName} Trial`,
      sidebarMeta: `${daysLeft}d left`,
      sidebarCtaLabel: "Manage",
      sidebarCtaHref: "/billing",
    };
  }

  return {
    kind: "TRIALING_NO_MANDATE",
    planId,
    badgeLabel: `${daysLeft}d left · No card on file`,
    badgeVariant: "info-light",
    headline: `${displayName} Trial · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left · No card on file`,
    subcopy:
      "You will never be charged automatically during your trial. Pick an annual plan anytime before your trial ends.",
    primaryCtaLabel: "Choose plan",
    primaryCtaHref: "/billing/plans",
    secondaryCtaLabel: null,
    secondaryCtaHref: null,
    showPromoPricing: false,
    showTrialBadgesOnCards: false,
    showMandateActions: false,
    sidebarLabel: `${displayName} Trial`,
    sidebarMeta: `${daysLeft}d left`,
    sidebarCtaLabel: "Choose plan",
    sidebarCtaHref: "/billing/plans",
  };
}
