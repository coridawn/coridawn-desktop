import { HUNDRED, ZERO, formatMoney, formatPct, toDecimal } from "./decimal";

export type BudgetControlMode = "off" | "warn" | "block";

export interface BudgetDimensionInput {
  dimensionType: "cost_centre" | "profit_centre";
  dimensionId: string;
  dimensionName: string;
  budgetAmount: string;
  committedPoAmount: string;
  postedActualAmount: string;
}

export interface BudgetWaterfallStep {
  step:
    "opening_budget" | "committed_pos" | "posted_actuals" | "available_balance";
  label: string;
  delta: string;
  runningTotal: string;
}

export interface BudgetDimensionVariance {
  dimensionType: "cost_centre" | "profit_centre";
  dimensionId: string;
  dimensionName: string;
  budgetAmount: string;
  committedPoAmount: string;
  postedActualAmount: string;
  totalConsumedAmount: string;
  availableBalance: string;
  varianceAmount: string; // budget - consumed (+ favorable, - unfavorable)
  utilizationPct: string;
  isOverBudget: boolean;
  waterfall: BudgetWaterfallStep[];
}

export function calculateBudgetVarianceWaterfall(
  input: BudgetDimensionInput,
): BudgetDimensionVariance {
  const budget = toDecimal(input.budgetAmount);
  const committed = toDecimal(input.committedPoAmount);
  const actual = toDecimal(input.postedActualAmount);
  const consumed = committed.plus(actual);
  const available = budget.minus(consumed);
  const utilizationPct = budget.gt(ZERO)
    ? consumed.div(budget).mul(HUNDRED)
    : consumed.gt(ZERO)
      ? HUNDRED
      : ZERO;

  const afterCommitted = budget.minus(committed);

  return {
    dimensionType: input.dimensionType,
    dimensionId: input.dimensionId,
    dimensionName: input.dimensionName,
    budgetAmount: formatMoney(budget),
    committedPoAmount: formatMoney(committed),
    postedActualAmount: formatMoney(actual),
    totalConsumedAmount: formatMoney(consumed),
    availableBalance: formatMoney(available),
    varianceAmount: formatMoney(available),
    utilizationPct: formatPct(utilizationPct),
    isOverBudget: available.lt(ZERO),
    waterfall: [
      {
        step: "opening_budget",
        label: "Approved Budget",
        delta: formatMoney(budget),
        runningTotal: formatMoney(budget),
      },
      {
        step: "committed_pos",
        label: "Committed POs",
        delta: formatMoney(committed.negated()),
        runningTotal: formatMoney(afterCommitted),
      },
      {
        step: "posted_actuals",
        label: "Posted Actuals",
        delta: formatMoney(actual.negated()),
        runningTotal: formatMoney(available),
      },
      {
        step: "available_balance",
        label: available.lt(ZERO) ? "Budget Overrun" : "Remaining Available",
        delta: "0.00",
        runningTotal: formatMoney(available),
      },
    ],
  };
}

export interface PoSpendGuardrailInput {
  mode: BudgetControlMode;
  budgetAmount: string;
  committedPoAmount: string;
  postedActualAmount: string;
  proposedPoAmount: string;
  /** Optional tolerance % above budget before blocking/warning (default "0"). */
  tolerancePct?: string;
  overrideReason?: string | null;
}

export interface PoSpendGuardrailResult {
  allowed: boolean;
  action: "allow" | "warn" | "block";
  mode: BudgetControlMode;
  projectedTotal: string;
  effectiveLimit: string;
  shortfallAmount: string;
  projectedUtilizationPct: string;
  requiresOverrideReason: boolean;
  message: string;
}

/**
 * Evaluates soft ("warn") or hard ("block") PO spend guardrails against
 * CPC dimension budgets. Reuses `profit_centre.budget_control_mode` semantics.
 */
export function evaluatePoSpendGuardrail(
  input: PoSpendGuardrailInput,
): PoSpendGuardrailResult {
  const budget = toDecimal(input.budgetAmount);
  const committed = toDecimal(input.committedPoAmount);
  const actual = toDecimal(input.postedActualAmount);
  const proposed = toDecimal(input.proposedPoAmount);
  const tolPct = toDecimal(input.tolerancePct ?? "0");

  const effectiveLimit = budget.plus(budget.mul(tolPct).div(HUNDRED));
  const projectedTotal = committed.plus(actual).plus(proposed);
  const shortfall = projectedTotal.minus(effectiveLimit);
  const projectedUtil = budget.gt(ZERO)
    ? projectedTotal.div(budget).mul(HUNDRED)
    : projectedTotal.gt(ZERO)
      ? HUNDRED
      : ZERO;

  if (input.mode === "off") {
    return {
      allowed: true,
      action: "allow",
      mode: input.mode,
      projectedTotal: formatMoney(projectedTotal),
      effectiveLimit: formatMoney(effectiveLimit),
      shortfallAmount: "0.00",
      projectedUtilizationPct: formatPct(projectedUtil),
      requiresOverrideReason: false,
      message: "Budget control is disabled for this dimension.",
    };
  }

  if (shortfall.lte(ZERO)) {
    return {
      allowed: true,
      action: "allow",
      mode: input.mode,
      projectedTotal: formatMoney(projectedTotal),
      effectiveLimit: formatMoney(effectiveLimit),
      shortfallAmount: "0.00",
      projectedUtilizationPct: formatPct(projectedUtil),
      requiresOverrideReason: false,
      message: "Proposed PO is within the approved budget limit.",
    };
  }

  if (input.mode === "warn") {
    return {
      allowed: true,
      action: "warn",
      mode: input.mode,
      projectedTotal: formatMoney(projectedTotal),
      effectiveLimit: formatMoney(effectiveLimit),
      shortfallAmount: formatMoney(shortfall),
      projectedUtilizationPct: formatPct(projectedUtil),
      requiresOverrideReason: false,
      message: `Soft warning: PO exceeds budget by ${formatMoney(shortfall)}.`,
    };
  }

  const hasOverride = Boolean(
    input.overrideReason && input.overrideReason.trim().length > 0,
  );
  return {
    allowed: hasOverride,
    action: hasOverride ? "warn" : "block",
    mode: input.mode,
    projectedTotal: formatMoney(projectedTotal),
    effectiveLimit: formatMoney(effectiveLimit),
    shortfallAmount: formatMoney(shortfall),
    projectedUtilizationPct: formatPct(projectedUtil),
    requiresOverrideReason: true,
    message: hasOverride
      ? `Hard budget limit overrun of ${formatMoney(shortfall)} overridden with documented reason.`
      : `Hard block: PO exceeds budget by ${formatMoney(shortfall)}. Override reason required.`,
  };
}
