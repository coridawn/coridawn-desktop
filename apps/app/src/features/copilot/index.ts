/**
 * Lane B — Copilot 4-Tier Cost Router & Draft Engine feature facade
 * Assigned IDs: P7-03, P4-01
 */
export {
  buildBalancedDraftFromVoucherPrompt,
  estimateCreditCost,
  evaluateCreditGuard,
  isAiKillSwitchActive,
  routeAiTask,
  type AiTaskKind,
  type CostRouteDecision,
  type CostRouterRequest,
  type CostRouterTier,
  type CreditGuardRequest,
  type CreditGuardResult,
  type CreditLedgerDebitProposal,
} from "@coridawn/ai";
