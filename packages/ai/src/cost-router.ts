import { formatMoney, MoneyDecimal, toDecimal } from "./decimal-money";
import {
  normalizeGenaiThinkingLevel,
  type GenaiThinkingLevel,
} from "./thinking-level";

/**
 * P7-03 — 4-Tier AI Cost Router & Atomic Credit Guard
 *
 * Deterministic routing:
 * - Tier 0: Local deterministic parser/rules (`local-deterministic`, ₹0.00, 0 credits)
 * - Tier 1: `gemini-3.5-flash-lite` with `MINIMAL` thinking
 * - Tier 2: `gemini-4-hydrogen`
 * - Tier 3: `document-ai-ocr` fallback on low-confidence tables / complex scanned docs
 *
 * Always respects `AI_PROVIDER_KILL_SWITCH` and performs zero JS float math on credits/cost.
 */

export type CostRouterTier = 0 | 1 | 2 | 3;

export type AiTaskKind =
  | "barcode_qr_parse"
  | "exact_rule_lookup"
  | "classify_intent"
  | "short_summary"
  | "simple_extraction"
  | "paper_to_books"
  | "accounting_reasoning"
  | "playbook_evaluation"
  | "ocr_table_extraction";

export interface CostRouterRequest {
  taskKind: AiTaskKind;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  cachedInputTokens?: number;
  pageCount?: number;
  hasComplexTable?: boolean;
  /** Table extraction confidence in [0, 1] as decimal string or number */
  tableConfidence?: string | number | null;
  /** Overall OCR confidence in [0, 1] as decimal string or number */
  ocrConfidence?: string | number | null;
  allowDocumentAi?: boolean;
  env?: Record<string, string | undefined>;
}

export interface CostRouteDecision {
  tier: CostRouterTier;
  modelId: string;
  thinkingLevel: GenaiThinkingLevel | null;
  reason: string;
  killSwitchActive: boolean;
  downgradedByKillSwitch: boolean;
  blockedByKillSwitch: boolean;
  estimatedCredits: string;
  estimatedCostInr: string;
  requiresExternalCall: boolean;
}

export interface CreditGuardRequest {
  companyId: string;
  idempotencyKey: string;
  availableCredits: string;
  route: CostRouteDecision;
}

export interface CreditLedgerDebitProposal {
  companyId: string;
  idempotencyKey: string;
  entryType: "debit_reservation";
  tier: CostRouterTier;
  modelId: string;
  amountCredits: string;
  estimatedCostInr: string;
  reason: string;
}

export interface CreditGuardResult {
  allowed: boolean;
  denyReason: "kill_switch_active" | "insufficient_credits" | null;
  creditsRequired: string;
  creditsRemainingAfter: string;
  ledgerProposal: CreditLedgerDebitProposal | null;
}

const TIER_BASE_CREDITS: Record<CostRouterTier, string> = {
  0: "0.0000",
  1: "0.2500",
  2: "1.5000",
  3: "4.0000",
};

const TIER_COST_PER_1K_INPUT_INR: Record<CostRouterTier, string> = {
  0: "0.0000",
  1: "0.0086", // ~ $0.10/1M * 86 INR/USD
  2: "0.0430", // ~ $0.50/1M * 86 INR/USD
  3: "0.1200", // OCR table extraction estimate
};

const TIER_COST_PER_1K_OUTPUT_INR: Record<CostRouterTier, string> = {
  0: "0.0000",
  1: "0.0344", // ~ $0.40/1M * 86 INR/USD
  2: "0.1720", // ~ $2.00/1M * 86 INR/USD
  3: "0.0000",
};

const TIER_COST_PER_PAGE_INR: Record<CostRouterTier, string> = {
  0: "0.0000",
  1: "0.0000",
  2: "0.0000",
  3: "1.2500", // Document AI per-page table extraction cost estimate
};

export function isAiKillSwitchActive(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.AI_PROVIDER_KILL_SWITCH?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

/**
 * Estimates atomic credit cost and INR cost for a selected tier using Decimal.js.
 */
export function estimateCreditCost(input: {
  tier: CostRouterTier;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  cachedInputTokens?: number;
  pageCount?: number;
}): { estimatedCredits: string; estimatedCostInr: string } {
  if (input.tier === 0) {
    return { estimatedCredits: "0.0000", estimatedCostInr: "0.0000" };
  }

  const inputTokens = new MoneyDecimal(
    Math.max(0, input.estimatedInputTokens ?? 0),
  );
  const cachedTokensRaw = new MoneyDecimal(
    Math.max(0, input.cachedInputTokens ?? 0),
  );
  const cachedTokens = cachedTokensRaw.gt(inputTokens)
    ? inputTokens
    : cachedTokensRaw;
  const uncachedTokens = inputTokens.minus(cachedTokens);
  const outputTokens = new MoneyDecimal(
    Math.max(0, input.estimatedOutputTokens ?? 0),
  );
  const pages = new MoneyDecimal(Math.max(1, input.pageCount ?? 1));

  // Implicit prefix caching discount: 95% off cached input tokens (pay 5%)
  const inRate = new MoneyDecimal(TIER_COST_PER_1K_INPUT_INR[input.tier]);
  const outRate = new MoneyDecimal(TIER_COST_PER_1K_OUTPUT_INR[input.tier]);
  const pageRate = new MoneyDecimal(TIER_COST_PER_PAGE_INR[input.tier]);

  const inputCost = uncachedTokens
    .div("1000")
    .times(inRate)
    .plus(cachedTokens.div("1000").times(inRate).times("0.05"));
  const outputCost = outputTokens.div("1000").times(outRate);
  const pageCost =
    input.tier === 3 ? pages.times(pageRate) : new MoneyDecimal("0");
  const totalCostInr = inputCost.plus(outputCost).plus(pageCost);

  const baseCredits = new MoneyDecimal(TIER_BASE_CREDITS[input.tier]);
  const tokenCredits = uncachedTokens
    .plus(outputTokens)
    .div("1000")
    .times(
      input.tier === 1 ? "0.1000" : input.tier === 2 ? "0.5000" : "0.0000",
    );
  const pageCredits =
    input.tier === 3 ? pages.minus("1").times("2.0000") : new MoneyDecimal("0");
  const totalCredits = baseCredits.plus(tokenCredits).plus(pageCredits);

  return {
    estimatedCredits: formatMoney(totalCredits, 4),
    estimatedCostInr: formatMoney(totalCostInr, 4),
  };
}

/**
 * Deterministic 4-tier task router:
 *   Tier 0 (local) -> Tier 1 (gemini-3.5-flash-lite MINIMAL) -> Tier 2 (gemini-4-hydrogen) -> Tier 3 (Document AI OCR)
 */
export function routeAiTask(request: CostRouterRequest): CostRouteDecision {
  const env = request.env ?? process.env;
  const killSwitchActive = isAiKillSwitchActive(env);

  const makeDecision = (
    tier: CostRouterTier,
    modelId: string,
    thinkingLevel: GenaiThinkingLevel | null,
    reason: string,
    flags?: { downgraded?: boolean; blocked?: boolean },
  ): CostRouteDecision => {
    const estimate = estimateCreditCost({
      tier,
      estimatedInputTokens: request.estimatedInputTokens,
      estimatedOutputTokens: request.estimatedOutputTokens,
      cachedInputTokens: request.cachedInputTokens,
      pageCount: request.pageCount,
    });
    return {
      tier,
      modelId,
      thinkingLevel,
      reason,
      killSwitchActive,
      downgradedByKillSwitch: Boolean(flags?.downgraded),
      blockedByKillSwitch: Boolean(flags?.blocked),
      estimatedCredits: estimate.estimatedCredits,
      estimatedCostInr: estimate.estimatedCostInr,
      requiresExternalCall: tier > 0,
    };
  };

  // Tier 0 deterministic local tasks (never call paid LLMs even when kill switch is off)
  if (
    request.taskKind === "barcode_qr_parse" ||
    request.taskKind === "exact_rule_lookup" ||
    request.taskKind === "playbook_evaluation"
  ) {
    return makeDecision(
      0,
      "local-deterministic",
      null,
      `Task '${request.taskKind}' resolved locally at Tier 0 (₹0 LLM cost).`,
    );
  }

  // Respect kill switch strictly for any external tier
  if (killSwitchActive) {
    const canDegradeLocally =
      request.taskKind === "classify_intent" ||
      request.taskKind === "simple_extraction" ||
      request.taskKind === "short_summary";

    return makeDecision(
      0,
      "local-deterministic",
      null,
      canDegradeLocally
        ? `AI_PROVIDER_KILL_SWITCH active; downgraded '${request.taskKind}' to Tier 0 local fallback.`
        : `AI_PROVIDER_KILL_SWITCH active; blocked external execution for '${request.taskKind}'.`,
      {
        downgraded: canDegradeLocally,
        blocked: !canDegradeLocally,
      },
    );
  }

  // Tier 3: Document AI fallback on low-confidence tables
  const allowDocAi = request.allowDocumentAi !== false;
  const tableConf =
    request.tableConfidence != null ? toDecimal(request.tableConfidence) : null;
  const ocrConf =
    request.ocrConfidence != null ? toDecimal(request.ocrConfidence) : null;
  const isLowConfidenceTable =
    (tableConf !== null && tableConf.lt("0.70")) ||
    (Boolean(request.hasComplexTable) &&
      ocrConf !== null &&
      ocrConf.lt("0.80"));

  if (
    allowDocAi &&
    (request.taskKind === "ocr_table_extraction" ||
      (request.taskKind === "paper_to_books" && isLowConfidenceTable))
  ) {
    return makeDecision(
      3,
      "document-ai-ocr",
      null,
      isLowConfidenceTable
        ? "Escalated to Tier 3 Document AI OCR due to low-confidence table extraction."
        : "Routed to Tier 3 Document AI OCR for structured table extraction.",
    );
  }

  // Tier 2: Gemini 4 Hydrogen for multi-step reasoning & Paper-to-Books extraction
  if (
    request.taskKind === "paper_to_books" ||
    request.taskKind === "accounting_reasoning"
  ) {
    const level = normalizeGenaiThinkingLevel("gemini-4-hydrogen", "MEDIUM");
    return makeDecision(
      2,
      "gemini-4-hydrogen",
      level,
      `Routed '${request.taskKind}' to Tier 2 gemini-4-hydrogen (${level} thinking).`,
    );
  }

  // Tier 1: Gemini 3.5 Flash Lite with MINIMAL thinking for fast classification & extraction
  const liteLevel = normalizeGenaiThinkingLevel(
    "gemini-3.5-flash-lite",
    "MINIMAL",
  );
  return makeDecision(
    1,
    "gemini-3.5-flash-lite",
    liteLevel,
    `Routed '${request.taskKind}' to Tier 1 gemini-3.5-flash-lite (${liteLevel} thinking).`,
  );
}

/**
 * Atomic credit-guard check producing a staging ledger debit proposal.
 * Never mutates balances in place; caller commits inside a DB transaction.
 */
export function evaluateCreditGuard(
  request: CreditGuardRequest,
): CreditGuardResult {
  const available = toDecimal(request.availableCredits);
  const required = toDecimal(request.route.estimatedCredits);

  if (request.route.blockedByKillSwitch) {
    return {
      allowed: false,
      denyReason: "kill_switch_active",
      creditsRequired: formatMoney(required, 4),
      creditsRemainingAfter: formatMoney(available, 4),
      ledgerProposal: null,
    };
  }

  if (required.isZero()) {
    return {
      allowed: true,
      denyReason: null,
      creditsRequired: "0.0000",
      creditsRemainingAfter: formatMoney(available, 4),
      ledgerProposal: null,
    };
  }

  if (available.lt(required)) {
    return {
      allowed: false,
      denyReason: "insufficient_credits",
      creditsRequired: formatMoney(required, 4),
      creditsRemainingAfter: formatMoney(available, 4),
      ledgerProposal: null,
    };
  }

  const remainingAfter = available.minus(required);
  return {
    allowed: true,
    denyReason: null,
    creditsRequired: formatMoney(required, 4),
    creditsRemainingAfter: formatMoney(remainingAfter, 4),
    ledgerProposal: {
      companyId: request.companyId,
      idempotencyKey: request.idempotencyKey,
      entryType: "debit_reservation",
      tier: request.route.tier,
      modelId: request.route.modelId,
      amountCredits: formatMoney(required, 4),
      estimatedCostInr: request.route.estimatedCostInr,
      reason: request.route.reason,
    },
  };
}
