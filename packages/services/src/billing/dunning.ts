import type { SubscriptionStatus } from "./types";

export interface DunningState {
  status: SubscriptionStatus;
  graceEndsAt: string | null;
  isReadOnly: boolean;
  isLocked: boolean;
  isWriteBlocked: boolean;
  dunningNotice: string | null;
}

export type DunningTrigger =
  | "SETUP_EXPIRED"
  | "TRIAL_EXPIRED"
  | "PAYMENT_FAILED"
  | "GRACE_EXPIRED"
  | "ACCOUNT_LOCKED"
  | "PAYMENT_RECOVERED"
  | "SUBSCRIPTION_CANCELED";

/**
 * Calculates current dunning state from subscription parameters.
 */
export function evaluateDunningState(params: {
  status: SubscriptionStatus;
  setupEndsAt?: string | null;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  currentTime?: Date;
}): DunningState {
  const now = params.currentTime ? params.currentTime.getTime() : Date.now();
  const setupEnd = params.setupEndsAt
    ? new Date(params.setupEndsAt).getTime()
    : 0;
  const trialEnd = params.trialEndsAt
    ? new Date(params.trialEndsAt).getTime()
    : 0;
  const graceEnd = params.graceEndsAt
    ? new Date(params.graceEndsAt).getTime()
    : 0;

  if (params.status === "setup") {
    if (setupEnd > now) {
      const daysLeft = Math.ceil((setupEnd - now) / (1000 * 60 * 60 * 24));
      return {
        status: "setup",
        graceEndsAt: null,
        isReadOnly: false,
        isLocked: false,
        isWriteBlocked: false,
        dunningNotice:
          daysLeft <= 1
            ? "Free setup period ends today. Choose an annual plan anytime before your trial ends."
            : null,
      };
    }
    if (trialEnd > now) {
      return evaluateDunningState({
        status: "trialing",
        trialEndsAt: params.trialEndsAt,
        graceEndsAt: params.graceEndsAt,
        currentTime: params.currentTime,
      });
    }
  }

  // Active subscription in good standing
  if (params.status === "active") {
    return {
      status: "active",
      graceEndsAt: null,
      isReadOnly: false,
      isLocked: false,
      isWriteBlocked: false,
      dunningNotice: null,
    };
  }

  // Active trial
  if (params.status === "trialing") {
    if (trialEnd > now) {
      const daysLeft = Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24));
      return {
        status: "trialing",
        graceEndsAt: null,
        isReadOnly: false,
        isLocked: false,
        isWriteBlocked: false,
        dunningNotice:
          daysLeft <= 3
            ? `Trial expires in ${daysLeft} day(s). Subscribe to keep full access.`
            : null,
      };
    }
    // Trial elapsed -> past_due with 7-day grace (writes allowed during grace; banner warns)
    return {
      status: "past_due",
      graceEndsAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      isReadOnly: true,
      isLocked: false,
      isWriteBlocked: false,
      dunningNotice:
        "Your 14-day trial has ended. Account is in read-only mode during 7-day grace period.",
    };
  }

  // Past due state (7-day grace)
  if (params.status === "past_due") {
    if (graceEnd > now) {
      const daysLeft = Math.ceil((graceEnd - now) / (1000 * 60 * 60 * 24));
      return {
        status: "past_due",
        graceEndsAt: params.graceEndsAt,
        isReadOnly: true,
        isLocked: false,
        isWriteBlocked: false,
        dunningNotice: `Payment past due. Read-only grace period ends in ${daysLeft} day(s).`,
      };
    }
    // Grace expired -> Lock account
    return {
      status: "expired",
      graceEndsAt: params.graceEndsAt,
      isReadOnly: true,
      isLocked: true,
      isWriteBlocked: true,
      dunningNotice:
        "Grace period expired. Subscription locked. Please renew to continue.",
    };
  }

  if (params.status === "paused") {
    return {
      status: "paused",
      graceEndsAt: params.graceEndsAt,
      isReadOnly: true,
      isLocked: false,
      isWriteBlocked: true,
      dunningNotice:
        "Subscription AutoPay is paused. Resume AutoPay in Billing to re-enable voucher writes.",
    };
  }

  if (params.status === "locked") {
    return {
      status: "locked",
      graceEndsAt: params.graceEndsAt,
      isReadOnly: true,
      isLocked: true,
      isWriteBlocked: true,
      dunningNotice:
        "Subscription locked. Data exports stay open — renew your plan to add or edit vouchers.",
    };
  }

  // Canceled or expired
  return {
    status: params.status,
    graceEndsAt: null,
    isReadOnly: true,
    isLocked: true,
    isWriteBlocked: true,
    dunningNotice: "Subscription inactive.",
  };
}

/**
 * State machine transition reducer for billing events.
 */
export function transitionDunningState(
  currentStatus: SubscriptionStatus,
  trigger: DunningTrigger,
  now: Date = new Date(),
): { status: SubscriptionStatus; graceEndsAt: string | null } {
  switch (trigger) {
    case "SETUP_EXPIRED":
      return {
        status: "trialing",
        graceEndsAt: null,
      };

    case "TRIAL_EXPIRED":
    case "PAYMENT_FAILED":
      return {
        status: "past_due",
        graceEndsAt: new Date(
          now.getTime() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
      };

    case "GRACE_EXPIRED":
      return {
        status: "expired",
        graceEndsAt: null,
      };

    case "ACCOUNT_LOCKED":
      return {
        status: "locked",
        graceEndsAt: null,
      };

    case "PAYMENT_RECOVERED":
      return {
        status: "active",
        graceEndsAt: null,
      };

    case "SUBSCRIPTION_CANCELED":
      return {
        status: "canceled",
        graceEndsAt: null,
      };

    default:
      return {
        status: currentStatus,
        graceEndsAt: null,
      };
  }
}
