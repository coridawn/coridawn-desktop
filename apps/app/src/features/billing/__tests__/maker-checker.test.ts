import { describe, expect, it } from "vitest";
import {
  ApprovalPolicyError,
  calculateBackdatedDays,
  canViewApprovalChain,
  createApprovalRequest,
  evaluateApprovalPolicies,
  transitionApprovalRequest,
  type ApprovalPolicyRule,
} from "../maker-checker";

const SAMPLE_POLICIES: ApprovalPolicyRule[] = [
  {
    id: "pol-high-value",
    name: "High Value Multi-Level Approval",
    enabled: true,
    priority: 100,
    minAmountInr: "50000.00",
    steps: [
      { level: 1, requiredRole: "accountant", label: "Accountant Review" },
      { level: 2, requiredRole: "owner", label: "Owner Final Sign-Off" },
    ],
  },
  {
    id: "pol-backdated",
    name: "Backdated Entry Guard",
    enabled: true,
    priority: 90,
    backdatedDaysThreshold: 7,
    steps: [
      { level: 1, requiredRole: "accountant", label: "Accountant Review" },
    ],
  },
  {
    id: "pol-cn-dn",
    name: "Credit/Debit Note Review",
    enabled: true,
    priority: 80,
    requireOnCreditDebitNotes: true,
    steps: [
      { level: 1, requiredRole: "accountant", label: "Accountant Review" },
    ],
  },
  {
    id: "pol-bank-cf",
    name: "Bank & Cashfree Payment Release",
    enabled: true,
    priority: 70,
    requireOnBankOrCashfreePayments: true,
    steps: [
      { level: 1, requiredRole: "owner", label: "Owner Payment Release" },
    ],
  },
];

describe("Maker-Checker approval policy evaluator", () => {
  it("computes exact UTC backdated days without timezone drift", () => {
    expect(calculateBackdatedDays("2026-12-10", "2026-12-23")).toBe(13);
    expect(calculateBackdatedDays("2026-12-25", "2026-12-23")).toBe(0);
  });

  it("matches high-value, backdated, credit/debit note, and bank/Cashfree rules", () => {
    // Below all thresholds
    const clean = evaluateApprovalPolicies(SAMPLE_POLICIES, {
      companyId: "c1",
      voucherId: "v1",
      voucherType: "sales",
      amountInr: "49999.99",
      voucherDate: "2026-12-22",
      entryDate: "2026-12-23",
      paymentChannel: "cash",
      makerUserId: "u-staff",
      makerRole: "staff",
    });
    expect(clean.requiresApproval).toBe(false);

    // High-value threshold selects 2-level chain
    const highVal = evaluateApprovalPolicies(SAMPLE_POLICIES, {
      companyId: "c1",
      voucherId: "v2",
      voucherType: "purchase",
      amountInr: "50000.00",
      voucherDate: "2026-12-23",
      entryDate: "2026-12-23",
      makerUserId: "u-staff",
      makerRole: "staff",
    });
    expect(highVal.requiresApproval).toBe(true);
    expect(highVal.effectiveSteps).toHaveLength(2);

    // Backdated entry >= 7 days
    const backdated = evaluateApprovalPolicies(SAMPLE_POLICIES, {
      companyId: "c1",
      voucherId: "v3",
      voucherType: "journal",
      amountInr: "100.00",
      voucherDate: "2026-12-15",
      entryDate: "2026-12-23",
      makerUserId: "u-staff",
      makerRole: "staff",
    });
    expect(backdated.requiresApproval).toBe(true);
    expect(backdated.backdatedDays).toBe(8);

    // Credit note
    const cn = evaluateApprovalPolicies(SAMPLE_POLICIES, {
      companyId: "c1",
      voucherId: "v4",
      voucherType: "credit_note",
      amountInr: "10.00",
      voucherDate: "2026-12-23",
      entryDate: "2026-12-23",
      makerUserId: "u-staff",
      makerRole: "staff",
    });
    expect(cn.requiresApproval).toBe(true);
    expect(cn.matchedRules.some((r) => r.policyId === "pol-cn-dn")).toBe(true);

    // Cashfree payment
    const cf = evaluateApprovalPolicies(SAMPLE_POLICIES, {
      companyId: "c1",
      voucherId: "v5",
      voucherType: "payment",
      amountInr: "1000.00",
      voucherDate: "2026-12-23",
      entryDate: "2026-12-23",
      paymentChannel: "cashfree",
      makerUserId: "u-staff",
      makerRole: "staff",
    });
    expect(cf.requiresApproval).toBe(true);
    expect(cf.matchedRules.some((r) => r.policyId === "pol-bank-cf")).toBe(
      true,
    );
  });
});

describe("Maker-Checker state machine & separation of duties", () => {
  function buildTwoLevelRequest() {
    const candidate = {
      companyId: "comp-1",
      voucherId: "v-99",
      voucherType: "purchase" as const,
      amountInr: "125000.00",
      voucherDate: "2026-12-23",
      entryDate: "2026-12-23",
      makerUserId: "maker-1",
      makerRole: "staff",
    };
    const evaluation = evaluateApprovalPolicies(SAMPLE_POLICIES, candidate);
    return createApprovalRequest({
      id: "req-1",
      candidate,
      evaluation,
      now: "2026-12-23T10:00:00.000Z",
    });
  }

  it("progresses through multi-level approvals and emits immutable SHA-256 audit payloads", () => {
    const initial = buildTwoLevelRequest();
    expect(initial.status).toBe("pending");
    expect(initial.currentLevel).toBe(1);

    const step1 = transitionApprovalRequest({
      request: initial,
      actor: { userId: "acct-1", role: "accountant" },
      action: "approve",
      comment: "Verified invoice and HSN",
      eventId: "evt-1",
      occurredAt: "2026-12-23T10:05:00.000Z",
    });
    expect(step1.request.status).toBe("pending");
    expect(step1.request.currentLevel).toBe(2);
    expect(step1.auditEvent.payloadHash).toMatch(/^[a-f0-9]{64}$/);

    const step2 = transitionApprovalRequest({
      request: step1.request,
      actor: { userId: "owner-1", role: "owner" },
      action: "approve",
      comment: "Approved for payment",
      eventId: "evt-2",
      occurredAt: "2026-12-23T10:10:00.000Z",
    });
    expect(step2.request.status).toBe("approved");
    expect(step2.request.history).toHaveLength(2);

    // Finalized request rejects further actions
    expect(() =>
      transitionApprovalRequest({
        request: step2.request,
        actor: { userId: "owner-1", role: "owner" },
        action: "reject",
      }),
    ).toThrow(ApprovalPolicyError);
  });

  it("blocks maker self-approval (separation of duties)", () => {
    const req = buildTwoLevelRequest();
    try {
      transitionApprovalRequest({
        request: req,
        actor: { userId: "maker-1", role: "owner" },
        action: "approve",
      });
      expect.unreachable("Should have thrown SELF_APPROVAL_FORBIDDEN");
    } catch (err) {
      expect(err).toBeInstanceOf(ApprovalPolicyError);
      expect((err as ApprovalPolicyError).code).toBe("SELF_APPROVAL_FORBIDDEN");
    }
  });

  it("grants External CA read-only visibility and denies all approval mutations", () => {
    expect(canViewApprovalChain("external_ca")).toBe(true);
    const req = buildTwoLevelRequest();

    for (const action of [
      "approve",
      "reject",
      "request_changes",
      "escalate",
    ] as const) {
      try {
        transitionApprovalRequest({
          request: req,
          actor: { userId: "ca-1", role: "external_ca" },
          action,
        });
        expect.unreachable(`Should deny External CA action ${action}`);
      } catch (err) {
        expect(err).toBeInstanceOf(ApprovalPolicyError);
        expect((err as ApprovalPolicyError).code).toBe("EXTERNAL_CA_READ_ONLY");
      }
    }
  });

  it("supports reject, changes_requested, and escalated transitions", () => {
    const base = buildTwoLevelRequest();
    const changes = transitionApprovalRequest({
      request: base,
      actor: { userId: "acct-1", role: "accountant" },
      action: "request_changes",
      comment: "Attach vendor GST invoice",
    });
    expect(changes.request.status).toBe("changes_requested");

    const escalated = transitionApprovalRequest({
      request: changes.request,
      actor: { userId: "acct-1", role: "accountant" },
      action: "escalate",
      comment: "Needs owner judgment",
    });
    expect(escalated.request.status).toBe("escalated");

    const rejected = transitionApprovalRequest({
      request: escalated.request,
      actor: { userId: "owner-1", role: "owner" },
      action: "reject",
      comment: "Duplicate entry",
    });
    expect(rejected.request.status).toBe("rejected");
  });
});
