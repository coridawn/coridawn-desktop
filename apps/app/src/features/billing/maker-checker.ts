import crypto from "node:crypto";
import {
  authorizeRole,
  normalizeCanonicalRole,
  type CanonicalRole,
} from "@coridawn/auth/rbac";
import { MoneyDecimal, toMoneyDecimal } from "./decimal";

export type ApprovalVoucherType =
  | "sales"
  | "purchase"
  | "payment"
  | "receipt"
  | "journal"
  | "contra"
  | "credit_note"
  | "debit_note"
  | "bank_payment"
  | "cashfree_payment";

export type ApprovalStatus =
  "pending" | "approved" | "rejected" | "changes_requested" | "escalated";

export type ApprovalAction =
  "approve" | "reject" | "request_changes" | "escalate";

export interface ApprovalPolicyStep {
  level: number;
  requiredRole: Exclude<CanonicalRole, "external_ca">;
  label: string;
}

export interface ApprovalPolicyRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  voucherTypes?: readonly ApprovalVoucherType[];
  minAmountInr?: string;
  backdatedDaysThreshold?: number;
  requireOnCreditDebitNotes?: boolean;
  requireOnBankOrCashfreePayments?: boolean;
  steps: readonly ApprovalPolicyStep[];
}

export interface ApprovalEvaluationCandidate {
  companyId: string;
  voucherId: string;
  voucherType: ApprovalVoucherType;
  amountInr: string;
  voucherDate: string; // YYYY-MM-DD
  entryDate: string; // YYYY-MM-DD
  paymentChannel?: "cash" | "bank" | "cashfree" | "other";
  makerUserId: string;
  makerRole: string;
}

export interface ApprovalRuleMatch {
  policyId: string;
  policyName: string;
  reasons: string[];
  steps: readonly ApprovalPolicyStep[];
}

export interface ApprovalEvaluationResult {
  requiresApproval: boolean;
  backdatedDays: number;
  matchedRules: ApprovalRuleMatch[];
  effectiveSteps: readonly ApprovalPolicyStep[];
}

export interface ApprovalActionLogEntry {
  eventId: string;
  companyId: string;
  requestId: string;
  voucherId: string;
  action: ApprovalAction;
  fromStatus: ApprovalStatus;
  toStatus: ApprovalStatus;
  level: number;
  actorUserId: string;
  actorRole: CanonicalRole;
  makerUserId: string;
  comment: string | null;
  occurredAt: string;
  payloadHash: string;
}

export interface ApprovalRequestRecord {
  id: string;
  companyId: string;
  voucherId: string;
  voucherType: ApprovalVoucherType;
  amountInr: string;
  makerUserId: string;
  status: ApprovalStatus;
  currentLevel: number;
  steps: readonly ApprovalPolicyStep[];
  matchedPolicyIds: readonly string[];
  reasons: readonly string[];
  createdAt: string;
  updatedAt: string;
  history: readonly ApprovalActionLogEntry[];
}

export interface ApprovalActor {
  userId: string;
  role: string;
}

export class ApprovalPolicyError extends Error {
  readonly code:
    | "SELF_APPROVAL_FORBIDDEN"
    | "EXTERNAL_CA_READ_ONLY"
    | "ROLE_FORBIDDEN"
    | "INVALID_STATE_TRANSITION"
    | "WRONG_APPROVAL_LEVEL"
    | "INVALID_DATE";
  readonly statusCode: 400 | 403 | 409;

  constructor(
    code: ApprovalPolicyError["code"],
    statusCode: ApprovalPolicyError["statusCode"],
    message: string,
  ) {
    super(message);
    this.name = "ApprovalPolicyError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const MS_PER_DAY = 86_400_000;

function parseUtcIsoDate(isoDate: string): number {
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new ApprovalPolicyError(
      "INVALID_DATE",
      400,
      `Invalid ISO date (expected YYYY-MM-DD): "${isoDate}"`,
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ts = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(ts)) {
    throw new ApprovalPolicyError(
      "INVALID_DATE",
      400,
      `Invalid calendar date: "${isoDate}"`,
    );
  }
  return ts;
}

export function calculateBackdatedDays(
  voucherDate: string,
  entryDate: string,
): number {
  const voucherTs = parseUtcIsoDate(voucherDate);
  const entryTs = parseUtcIsoDate(entryDate);
  const diffDays = Math.floor((entryTs - voucherTs) / MS_PER_DAY);
  return diffDays > 0 ? diffDays : 0;
}

function isCreditOrDebitNote(voucherType: ApprovalVoucherType): boolean {
  return voucherType === "credit_note" || voucherType === "debit_note";
}

function isBankOrCashfreePayment(
  candidate: ApprovalEvaluationCandidate,
): boolean {
  return (
    candidate.voucherType === "bank_payment" ||
    candidate.voucherType === "cashfree_payment" ||
    candidate.paymentChannel === "bank" ||
    candidate.paymentChannel === "cashfree"
  );
}

/**
 * Pure, deterministic multi-level approval policy evaluator.
 * Evaluates voucher type, Decimal.js amount threshold, backdated days,
 * credit/debit notes, and bank/Cashfree payment conditions.
 */
export function evaluateApprovalPolicies(
  policies: readonly ApprovalPolicyRule[],
  candidate: ApprovalEvaluationCandidate,
): ApprovalEvaluationResult {
  const amount = toMoneyDecimal(candidate.amountInr);
  const backdatedDays = calculateBackdatedDays(
    candidate.voucherDate,
    candidate.entryDate,
  );

  const sortedPolicies = [...policies]
    .filter((p) => p.enabled && p.steps.length > 0)
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  const matchedRules: ApprovalRuleMatch[] = [];

  for (const policy of sortedPolicies) {
    const reasons: string[] = [];

    if (policy.voucherTypes && policy.voucherTypes.length > 0) {
      if (!policy.voucherTypes.includes(candidate.voucherType)) {
        continue;
      }
      reasons.push(`voucher_type:${candidate.voucherType}`);
    }

    let triggered = false;

    if (policy.minAmountInr !== undefined) {
      const threshold = new MoneyDecimal(policy.minAmountInr);
      if (amount.gte(threshold)) {
        triggered = true;
        reasons.push(`amount_gte:${threshold.toDecimalPlaces(2).toFixed(2)}`);
      }
    }

    if (policy.backdatedDaysThreshold !== undefined) {
      if (backdatedDays >= policy.backdatedDaysThreshold) {
        triggered = true;
        reasons.push(`backdated_days_gte:${policy.backdatedDaysThreshold}`);
      }
    }

    if (
      policy.requireOnCreditDebitNotes &&
      isCreditOrDebitNote(candidate.voucherType)
    ) {
      triggered = true;
      reasons.push(`credit_debit_note:${candidate.voucherType}`);
    }

    if (
      policy.requireOnBankOrCashfreePayments &&
      isBankOrCashfreePayment(candidate)
    ) {
      triggered = true;
      reasons.push(
        `payment_rail:${candidate.paymentChannel ?? candidate.voucherType}`,
      );
    }

    // Policy with only voucherTypes filter triggers unconditionally for that type
    const hasSpecificCondition =
      policy.minAmountInr !== undefined ||
      policy.backdatedDaysThreshold !== undefined ||
      Boolean(policy.requireOnCreditDebitNotes) ||
      Boolean(policy.requireOnBankOrCashfreePayments);

    if (
      triggered ||
      (!hasSpecificCondition &&
        policy.voucherTypes &&
        policy.voucherTypes.length > 0)
    ) {
      matchedRules.push({
        policyId: policy.id,
        policyName: policy.name,
        reasons,
        steps: [...policy.steps].sort((a, b) => a.level - b.level),
      });
    }
  }

  if (matchedRules.length === 0) {
    return {
      requiresApproval: false,
      backdatedDays,
      matchedRules: [],
      effectiveSteps: [],
    };
  }

  // Pick the strictest (deepest multi-level) chain, tie-breaking by priority order above.
  const effectiveSteps = matchedRules.reduce<readonly ApprovalPolicyStep[]>(
    (best, current) =>
      current.steps.length > best.length ? current.steps : best,
    matchedRules[0]!.steps,
  );

  return {
    requiresApproval: true,
    backdatedDays,
    matchedRules,
    effectiveSteps,
  };
}

/**
 * Checks whether a user role may view approval chains (read-only inbox visibility).
 * External CA (Read-Audit) explicitly has read visibility.
 */
export function canViewApprovalChain(role: string | null | undefined): boolean {
  return authorizeRole(role, "approval:view").allowed;
}

function buildAuditPayloadHash(
  payload: Omit<ApprovalActionLogEntry, "payloadHash">,
): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload), "utf8")
    .digest("hex");
}

function actionToPermission(action: ApprovalAction) {
  switch (action) {
    case "approve":
      return "approval:approve" as const;
    case "reject":
      return "approval:reject" as const;
    case "request_changes":
      return "approval:request_changes" as const;
    case "escalate":
      return "approval:escalate" as const;
  }
}

export interface CreateApprovalRequestInput {
  id: string;
  candidate: ApprovalEvaluationCandidate;
  evaluation: ApprovalEvaluationResult;
  now?: string;
}

export function createApprovalRequest(
  input: CreateApprovalRequestInput,
): ApprovalRequestRecord {
  if (
    !input.evaluation.requiresApproval ||
    input.evaluation.effectiveSteps.length === 0
  ) {
    throw new ApprovalPolicyError(
      "INVALID_STATE_TRANSITION",
      400,
      "Cannot create an approval request when no approval policy matched.",
    );
  }

  const now = input.now ?? new Date().toISOString();
  const normalizedAmount = toMoneyDecimal(input.candidate.amountInr)
    .toDecimalPlaces(2)
    .toFixed(2);

  return {
    id: input.id,
    companyId: input.candidate.companyId,
    voucherId: input.candidate.voucherId,
    voucherType: input.candidate.voucherType,
    amountInr: normalizedAmount,
    makerUserId: input.candidate.makerUserId,
    status: "pending",
    currentLevel: input.evaluation.effectiveSteps[0]!.level,
    steps: [...input.evaluation.effectiveSteps].sort(
      (a, b) => a.level - b.level,
    ),
    matchedPolicyIds: input.evaluation.matchedRules.map((r) => r.policyId),
    reasons: input.evaluation.matchedRules.flatMap((r) => r.reasons),
    createdAt: now,
    updatedAt: now,
    history: [],
  };
}

export interface TransitionApprovalInput {
  request: ApprovalRequestRecord;
  actor: ApprovalActor;
  action: ApprovalAction;
  comment?: string;
  eventId?: string;
  occurredAt?: string;
}

export interface TransitionApprovalResult {
  request: ApprovalRequestRecord;
  auditEvent: ApprovalActionLogEntry;
}

/**
 * Deterministic Maker-Checker state machine transition.
 * Enforces:
 * 1. External CA (Read-Audit) cannot mutate approval state.
 * 2. Separation of duties: maker cannot act on their own voucher.
 * 3. Role authorization for the current approval step.
 * 4. Multi-step level progression (`pending` -> next level -> `approved`).
 * 5. Immutable SHA-256-hashed audit event payload.
 */
export function transitionApprovalRequest(
  input: TransitionApprovalInput,
): TransitionApprovalResult {
  const { request, actor, action } = input;
  const normalizedRole = normalizeCanonicalRole(actor.role);

  if (normalizedRole === "external_ca") {
    throw new ApprovalPolicyError(
      "EXTERNAL_CA_READ_ONLY",
      403,
      "External CA (Read-Audit) has read-only access to approval chains and cannot approve, reject, or mutate requests.",
    );
  }

  if (actor.userId === request.makerUserId) {
    throw new ApprovalPolicyError(
      "SELF_APPROVAL_FORBIDDEN",
      403,
      "Separation of duties violation: the voucher maker cannot approve or act on their own approval request.",
    );
  }

  if (request.status === "approved" || request.status === "rejected") {
    throw new ApprovalPolicyError(
      "INVALID_STATE_TRANSITION",
      409,
      `Approval request is already finalized with status '${request.status}'.`,
    );
  }

  const requiredPerm = actionToPermission(action);
  const authz = authorizeRole(normalizedRole, requiredPerm);
  if (!authz.allowed) {
    throw new ApprovalPolicyError(
      "ROLE_FORBIDDEN",
      403,
      authz.reason ?? `Role '${normalizedRole}' cannot execute '${action}'.`,
    );
  }

  const stepIndex = request.steps.findIndex(
    (s) => s.level === request.currentLevel,
  );
  if (stepIndex === -1) {
    throw new ApprovalPolicyError(
      "WRONG_APPROVAL_LEVEL",
      409,
      `Current approval level ${request.currentLevel} does not exist in policy steps.`,
    );
  }

  const currentStep = request.steps[stepIndex]!;
  if (
    normalizedRole !== "owner" &&
    currentStep.requiredRole !== normalizedRole
  ) {
    throw new ApprovalPolicyError(
      "ROLE_FORBIDDEN",
      403,
      `Level ${currentStep.level} requires role '${currentStep.requiredRole}', received '${normalizedRole}'.`,
    );
  }

  const fromStatus = request.status;
  let toStatus: ApprovalStatus;
  let nextLevel = request.currentLevel;

  if (action === "approve") {
    const nextStep = request.steps[stepIndex + 1];
    if (nextStep) {
      toStatus = "pending";
      nextLevel = nextStep.level;
    } else {
      toStatus = "approved";
    }
  } else if (action === "reject") {
    toStatus = "rejected";
  } else if (action === "request_changes") {
    toStatus = "changes_requested";
  } else {
    toStatus = "escalated";
  }

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const baseEvent: Omit<ApprovalActionLogEntry, "payloadHash"> = {
    eventId: input.eventId ?? crypto.randomUUID(),
    companyId: request.companyId,
    requestId: request.id,
    voucherId: request.voucherId,
    action,
    fromStatus,
    toStatus,
    level: currentStep.level,
    actorUserId: actor.userId,
    actorRole: normalizedRole,
    makerUserId: request.makerUserId,
    comment: input.comment?.trim() ? input.comment.trim() : null,
    occurredAt,
  };

  const auditEvent: ApprovalActionLogEntry = {
    ...baseEvent,
    payloadHash: buildAuditPayloadHash(baseEvent),
  };

  const updatedRequest: ApprovalRequestRecord = {
    ...request,
    status: toStatus,
    currentLevel: nextLevel,
    updatedAt: occurredAt,
    history: [...request.history, auditEvent],
  };

  return { request: updatedRequest, auditEvent };
}
