import type Decimal from "decimal.js";
import { MoneyDecimal, toMoneyDecimal } from "./decimal";

export type LaneABillingTierId =
  | "launch"
  | "starter"
  | "growth"
  | "scale_erp"
  | "ca_partner_portal";

export interface BillingTierConfig {
  id: LaneABillingTierId;
  name: string;
  annualPriceInr: string;
  currency: "INR";
  annualTurnoverCapInr: string | null;
  includedAiCreditsPerYear: number;
  maxCompanies: number | null;
  maxUsers: number | null;
  readAuditOnly: boolean;
  multiClientWorkspace: boolean;
}

export const LAUNCH_TURNOVER_GUARDRAIL_INR = "2500000.00";
export const AI_BOOSTER_PRICE_INR = "499.00";
export const AI_BOOSTER_CREDITS = 2500;
export const GST_RATE_PERCENT = "18.00";

export const BILLING_TIERS: Record<LaneABillingTierId, BillingTierConfig> = {
  launch: {
    id: "launch",
    name: "Launch",
    annualPriceInr: "0.00",
    currency: "INR",
    annualTurnoverCapInr: LAUNCH_TURNOVER_GUARDRAIL_INR,
    includedAiCreditsPerYear: 500,
    maxCompanies: 1,
    maxUsers: 2,
    readAuditOnly: false,
    multiClientWorkspace: false,
  },
  starter: {
    id: "starter",
    name: "Starter",
    annualPriceInr: "2499.00",
    currency: "INR",
    annualTurnoverCapInr: null,
    includedAiCreditsPerYear: 1500,
    maxCompanies: 1,
    maxUsers: 3,
    readAuditOnly: false,
    multiClientWorkspace: false,
  },
  growth: {
    id: "growth",
    name: "Growth",
    annualPriceInr: "5999.00",
    currency: "INR",
    annualTurnoverCapInr: null,
    includedAiCreditsPerYear: 5000,
    maxCompanies: 3,
    maxUsers: 10,
    readAuditOnly: false,
    multiClientWorkspace: false,
  },
  scale_erp: {
    id: "scale_erp",
    name: "Scale/ERP",
    annualPriceInr: "14999.00",
    currency: "INR",
    annualTurnoverCapInr: null,
    includedAiCreditsPerYear: 15000,
    maxCompanies: 15,
    maxUsers: 50,
    readAuditOnly: false,
    multiClientWorkspace: false,
  },
  ca_partner_portal: {
    id: "ca_partner_portal",
    name: "Free CA Partner Portal",
    annualPriceInr: "0.00",
    currency: "INR",
    annualTurnoverCapInr: null,
    includedAiCreditsPerYear: 0,
    maxCompanies: null,
    maxUsers: null,
    readAuditOnly: true,
    multiClientWorkspace: true,
  },
};

export interface TurnoverGuardrailCheck {
  allowed: boolean;
  tierId: LaneABillingTierId;
  annualTurnoverInr: string;
  capInr: string | null;
  requiresUpgrade: boolean;
  recommendedTierId: LaneABillingTierId | null;
}

/**
 * Enforces the Launch tier annual turnover guardrail (< ₹25,00,000).
 * Strictly `< 2500000.00` — turnover equal to or above ₹25,00,000 requires Starter+.
 */
export function evaluateLaunchTurnoverGuardrail(
  tierId: LaneABillingTierId,
  annualTurnoverInr: string,
): TurnoverGuardrailCheck {
  const turnover = toMoneyDecimal(annualTurnoverInr);
  const tier = BILLING_TIERS[tierId];

  if (tier.annualTurnoverCapInr === null) {
    return {
      allowed: true,
      tierId,
      annualTurnoverInr: turnover.toDecimalPlaces(2).toFixed(2),
      capInr: null,
      requiresUpgrade: false,
      recommendedTierId: null,
    };
  }

  const cap = new MoneyDecimal(tier.annualTurnoverCapInr);
  const withinLimit = turnover.lt(cap);

  return {
    allowed: withinLimit,
    tierId,
    annualTurnoverInr: turnover.toDecimalPlaces(2).toFixed(2),
    capInr: cap.toDecimalPlaces(2).toFixed(2),
    requiresUpgrade: !withinLimit,
    recommendedTierId: withinLimit ? null : "starter",
  };
}

export interface AiBoosterQuote {
  packs: number;
  credits: number;
  unitPriceInr: string;
  subtotalInr: string;
  gstAmountInr: string;
  totalInr: string;
}

/**
 * Computes exact Decimal.js pricing and credit quantity for AI Booster packs.
 * ₹499 per 2,500 credits (+ 18% GST).
 */
export function calculateAiBoosterQuote(packs: number): AiBoosterQuote {
  if (!Number.isInteger(packs) || packs <= 0) {
    throw new Error("AI Booster pack count must be a positive integer.");
  }

  const packCount = new MoneyDecimal(packs);
  const unitPrice = new MoneyDecimal(AI_BOOSTER_PRICE_INR);
  const subtotal = unitPrice.mul(packCount).toDecimalPlaces(2);
  const gstAmount = subtotal
    .mul(new MoneyDecimal(GST_RATE_PERCENT))
    .div(new MoneyDecimal("100"))
    .toDecimalPlaces(2);
  const total = subtotal.add(gstAmount).toDecimalPlaces(2);

  return {
    packs,
    credits: packCount.mul(new MoneyDecimal(AI_BOOSTER_CREDITS)).toNumber(),
    unitPriceInr: unitPrice.toFixed(2),
    subtotalInr: subtotal.toFixed(2),
    gstAmountInr: gstAmount.toFixed(2),
    totalInr: total.toFixed(2),
  };
}

export interface SubscriptionProrationResult {
  fromTierId: LaneABillingTierId;
  toTierId: LaneABillingTierId;
  remainingDays: number;
  cycleDays: number;
  unusedCreditInr: string;
  newChargeInr: string;
  netPayableInr: string;
  gstAmountInr: string;
  totalDueInr: string;
}

/**
 * Computes annual subscription upgrade proration using exact Decimal.js math.
 */
export function calculateTierProration(
  fromTierId: LaneABillingTierId,
  toTierId: LaneABillingTierId,
  remainingDays: number,
  cycleDays: number = 365,
): SubscriptionProrationResult {
  if (!Number.isInteger(remainingDays) || remainingDays < 0) {
    throw new Error("remainingDays must be a non-negative integer.");
  }
  if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
    throw new Error("cycleDays must be a positive integer.");
  }
  if (remainingDays > cycleDays) {
    throw new Error("remainingDays cannot exceed cycleDays.");
  }

  const fromPrice = new MoneyDecimal(BILLING_TIERS[fromTierId].annualPriceInr);
  const toPrice = new MoneyDecimal(BILLING_TIERS[toTierId].annualPriceInr);
  const ratio: Decimal = new MoneyDecimal(remainingDays).div(
    new MoneyDecimal(cycleDays),
  );

  const unusedCredit = fromPrice.mul(ratio).toDecimalPlaces(2);
  const newCharge = toPrice.mul(ratio).toDecimalPlaces(2);
  const rawNet = newCharge.sub(unusedCredit);
  const netPayable = rawNet.gt(0)
    ? rawNet.toDecimalPlaces(2)
    : new MoneyDecimal("0.00");
  const gstAmount = netPayable
    .mul(new MoneyDecimal(GST_RATE_PERCENT))
    .div(new MoneyDecimal("100"))
    .toDecimalPlaces(2);
  const totalDue = netPayable.add(gstAmount).toDecimalPlaces(2);

  return {
    fromTierId,
    toTierId,
    remainingDays,
    cycleDays,
    unusedCreditInr: unusedCredit.toFixed(2),
    newChargeInr: newCharge.toFixed(2),
    netPayableInr: netPayable.toFixed(2),
    gstAmountInr: gstAmount.toFixed(2),
    totalDueInr: totalDue.toFixed(2),
  };
}

export function getBillingTier(tierId: LaneABillingTierId): BillingTierConfig {
  return BILLING_TIERS[tierId];
}
