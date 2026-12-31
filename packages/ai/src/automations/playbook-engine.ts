import { z } from "zod";
import {
  formatMoney,
  MoneyDecimal,
  toDecimal,
  tryParseDecimal,
} from "../decimal-money";

/**
 * P7-04 — No-Code ERP Playbook Engine
 *
 * Typed `Trigger -> Condition -> Draft Action` evaluator.
 * Strictly emits **staged drafts** (`requiresApproval: true`, `autoPostAllowed: false`).
 * Never auto-posts accounting entries or mutates production records.
 */

export const playbookTriggerEventSchema = z.enum([
  "inventory.low_stock",
  "payable.msme_aging",
  "settlement.cashfree_received",
  "voucher.draft_created",
  "custom.event",
]);

export type PlaybookTriggerEvent = z.infer<typeof playbookTriggerEventSchema>;

export const playbookConditionOpSchema = z.enum([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "contains",
  "exists",
]);

export type PlaybookConditionOp = z.infer<typeof playbookConditionOpSchema>;

export const playbookConditionSchema = z.object({
  field: z.string().min(1),
  op: playbookConditionOpSchema,
  value: z
    .union([
      z.string(),
      z.number(),
      z.boolean(),
      z.array(z.union([z.string(), z.number()])),
      z.null(),
    ])
    .optional(),
});

export type PlaybookCondition = z.infer<typeof playbookConditionSchema>;

export const playbookDraftActionKindSchema = z.enum([
  "purchase_order_draft",
  "msme_43bh_warning_draft",
  "receipt_voucher_draft",
  "payment_reminder_draft",
  "journal_review_draft",
]);

export type PlaybookDraftActionKind = z.infer<
  typeof playbookDraftActionKindSchema
>;

export const playbookRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  enabled: z.boolean().default(true),
  trigger: playbookTriggerEventSchema,
  conditions: z.array(playbookConditionSchema).default([]),
  action: z.object({
    kind: playbookDraftActionKindSchema,
    titleTemplate: z.string().min(1),
    targetRoute: z.string().min(1),
    severity: z.enum(["info", "warning", "critical"]).default("info"),
  }),
});

export type PlaybookRule = z.infer<typeof playbookRuleSchema>;

export interface StagedDraftAction {
  ruleId: string;
  ruleName: string;
  trigger: PlaybookTriggerEvent;
  actionKind: PlaybookDraftActionKind;
  title: string;
  severity: "info" | "warning" | "critical";
  targetRoute: string;
  status: "draft";
  requiresApproval: true;
  autoPostAllowed: false;
  payload: Record<string, unknown>;
  explanation: string;
  statutoryNotes: string[];
}

export interface PlaybookEvaluationContext {
  trigger: PlaybookTriggerEvent;
  data: Record<string, unknown>;
}

function getNestedField(data: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = data;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function compareValues(actual: unknown, expected: unknown): number | null {
  if (typeof actual === "string" && typeof expected === "string") {
    const aDec = tryParseDecimal(actual);
    const eDec = tryParseDecimal(expected);
    if (aDec && eDec) return aDec.comparedTo(eDec);
    return actual.localeCompare(expected);
  }
  if (
    (typeof actual === "number" || typeof actual === "string") &&
    (typeof expected === "number" || typeof expected === "string")
  ) {
    const aDec = tryParseDecimal(String(actual));
    const eDec = tryParseDecimal(String(expected));
    if (aDec && eDec) return aDec.comparedTo(eDec);
  }
  return null;
}

/**
 * Evaluates a single condition against an event payload using Decimal.js
 * for all numeric/decimal comparisons.
 */
export function evaluateCondition(
  data: Record<string, unknown>,
  condition: PlaybookCondition,
): boolean {
  const actual = getNestedField(data, condition.field);
  const expected = condition.value;

  switch (condition.op) {
    case "exists":
      return actual !== undefined && actual !== null && actual !== "";
    case "eq": {
      const cmp = compareValues(actual, expected);
      if (cmp !== null) return cmp === 0;
      return actual === expected;
    }
    case "neq": {
      const cmp = compareValues(actual, expected);
      if (cmp !== null) return cmp !== 0;
      return actual !== expected;
    }
    case "gt": {
      const cmp = compareValues(actual, expected);
      return cmp !== null && cmp > 0;
    }
    case "gte": {
      const cmp = compareValues(actual, expected);
      return cmp !== null && cmp >= 0;
    }
    case "lt": {
      const cmp = compareValues(actual, expected);
      return cmp !== null && cmp < 0;
    }
    case "lte": {
      const cmp = compareValues(actual, expected);
      return cmp !== null && cmp <= 0;
    }
    case "in":
      if (!Array.isArray(expected)) return false;
      return expected.some((candidate) => {
        const cmp = compareValues(actual, candidate);
        return cmp !== null ? cmp === 0 : actual === candidate;
      });
    case "contains":
      if (typeof actual !== "string" || typeof expected !== "string")
        return false;
      return actual.toLowerCase().includes(expected.toLowerCase());
    default:
      return false;
  }
}

function interpolateTemplate(
  template: string,
  data: Record<string, unknown>,
): string {
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g,
    (_, key: string) => {
      const val = getNestedField(data, key);
      return val == null ? "" : String(val);
    },
  );
}

function buildActionPayloadAndNotes(
  rule: PlaybookRule,
  data: Record<string, unknown>,
): {
  payload: Record<string, unknown>;
  explanation: string;
  statutoryNotes: string[];
} {
  if (rule.action.kind === "purchase_order_draft") {
    const available =
      tryParseDecimal(String(data.availableQty ?? "0")) ??
      new MoneyDecimal("0");
    const reorderPoint =
      tryParseDecimal(String(data.reorderPoint ?? "0")) ??
      new MoneyDecimal("0");
    const targetStock =
      tryParseDecimal(
        String(data.targetStockQty ?? reorderPoint.times("2").toString()),
      ) ?? reorderPoint;
    const minOrderQty =
      tryParseDecimal(String(data.minOrderQty ?? "1")) ?? new MoneyDecimal("1");
    const deficit = targetStock.minus(available);
    const suggestedQty = deficit.gt(minOrderQty) ? deficit : minOrderQty;

    return {
      payload: {
        stockItemId: data.stockItemId ?? null,
        itemName: data.itemName ?? "Unknown Item",
        availableQty: formatMoney(available, 2),
        reorderPoint: formatMoney(reorderPoint, 2),
        suggestedOrderQty: formatMoney(suggestedQty, 2),
        preferredSupplierId: data.preferredSupplierId ?? null,
        preferredSupplierName: data.preferredSupplierName ?? null,
        status: "draft",
        requiresApproval: true,
      },
      explanation: `Available stock (${formatMoney(available, 2)}) is at or below reorder point (${formatMoney(reorderPoint, 2)}). Staged a PO draft for ${formatMoney(suggestedQty, 2)} units.`,
      statutoryNotes: [],
    };
  }

  if (rule.action.kind === "msme_43bh_warning_draft") {
    const daysOutstanding = toDecimal(String(data.daysOutstanding ?? "0"));
    const hasWrittenAgreement = Boolean(data.hasWrittenAgreement);
    const statutoryLimitDays = hasWrittenAgreement ? 45 : 15;
    const daysRemaining = new MoneyDecimal(statutoryLimitDays).minus(
      daysOutstanding,
    );
    const invoiceAmount =
      tryParseDecimal(String(data.invoiceAmount ?? "0")) ??
      new MoneyDecimal("0");

    return {
      payload: {
        supplierId: data.supplierId ?? null,
        supplierName: data.supplierName ?? "MSME Supplier",
        udyamCategory: data.udyamCategory ?? "micro_or_small",
        invoiceNumber: data.invoiceNumber ?? null,
        invoiceAmount: formatMoney(invoiceAmount, 2),
        daysOutstanding: formatMoney(daysOutstanding, 0),
        hasWrittenAgreement,
        statutoryLimitDays,
        daysRemaining: formatMoney(daysRemaining, 0),
        overdue: daysRemaining.lt("0"),
        status: "draft",
        requiresApproval: true,
      },
      explanation: daysRemaining.lt("0")
        ? `MSME payable of ₹${formatMoney(invoiceAmount, 2)} has crossed the ${statutoryLimitDays}-day limit (${formatMoney(daysOutstanding, 0)} days). Review for Section 43B(h) disallowance risk.`
        : `MSME payable of ₹${formatMoney(invoiceAmount, 2)} is at ${formatMoney(daysOutstanding, 0)} days (${formatMoney(daysRemaining, 0)} days left under the ${statutoryLimitDays}-day limit).`,
      statutoryNotes: [
        "Income-tax Act Section 43B(h) reference: timely payment window for registered Micro/Small enterprises is 15 days without written agreement or up to 45 days with written agreement (per MSMED Act s.15). Confirm applicability with your CA.",
      ],
    };
  }

  if (rule.action.kind === "receipt_voucher_draft") {
    const gross =
      tryParseDecimal(String(data.grossAmount ?? "0")) ?? new MoneyDecimal("0");
    const fee =
      tryParseDecimal(String(data.gatewayFee ?? "0")) ?? new MoneyDecimal("0");
    const gstOnFee =
      tryParseDecimal(String(data.gstOnFee ?? "0")) ?? new MoneyDecimal("0");
    const netSettlement = gross.minus(fee).minus(gstOnFee);

    const lines: Array<{
      side: "Dr" | "Cr";
      accountLabel: string;
      amount: string;
    }> = [
      {
        side: "Dr",
        accountLabel: "Bank Account (Settlement)",
        amount: formatMoney(netSettlement, 2),
      },
    ];
    if (fee.gt("0")) {
      lines.push({
        side: "Dr",
        accountLabel: "Payment Gateway Charges",
        amount: formatMoney(fee, 2),
      });
    }
    if (gstOnFee.gt("0")) {
      lines.push({
        side: "Dr",
        accountLabel: "Input GST on Gateway Fee (Review ITC)",
        amount: formatMoney(gstOnFee, 2),
      });
    }
    lines.push({
      side: "Cr",
      accountLabel: "Cashfree Settlement Clearing",
      amount: formatMoney(gross, 2),
    });

    const totalDr = lines
      .filter((l) => l.side === "Dr")
      .reduce(
        (acc, l) => acc.plus(new MoneyDecimal(l.amount)),
        new MoneyDecimal("0"),
      );
    const totalCr = lines
      .filter((l) => l.side === "Cr")
      .reduce(
        (acc, l) => acc.plus(new MoneyDecimal(l.amount)),
        new MoneyDecimal("0"),
      );

    return {
      payload: {
        provider: "cashfree",
        settlementId: data.settlementId ?? null,
        settlementDate: data.settlementDate ?? null,
        grossAmount: formatMoney(gross, 2),
        gatewayFee: formatMoney(fee, 2),
        gstOnFee: formatMoney(gstOnFee, 2),
        netAmount: formatMoney(netSettlement, 2),
        balanced: totalDr.equals(totalCr),
        totalDebit: formatMoney(totalDr, 2),
        totalCredit: formatMoney(totalCr, 2),
        journalLines: lines,
        status: "draft",
        requiresApproval: true,
      },
      explanation: `Cashfree settlement of ₹${formatMoney(netSettlement, 2)} net (gross ₹${formatMoney(gross, 2)} minus fee ₹${formatMoney(fee, 2)} and GST ₹${formatMoney(gstOnFee, 2)}) staged as balanced receipt draft.`,
      statutoryNotes: [
        "Input GST on payment gateway fee is staged for review against GSTR-2B before claiming ITC.",
      ],
    };
  }

  return {
    payload: {
      ...data,
      status: "draft",
      requiresApproval: true,
    },
    explanation: `Rule '${rule.name}' matched trigger '${rule.trigger}' and staged a draft for review.`,
    statutoryNotes: [],
  };
}

/**
 * Evaluates a single typed playbook rule against an event context.
 * Returns a staged draft when enabled, trigger matches, and all conditions pass.
 */
export function evaluatePlaybookRule(
  ruleInput: PlaybookRule,
  context: PlaybookEvaluationContext,
): StagedDraftAction | null {
  const rule = playbookRuleSchema.parse(ruleInput);
  if (!rule.enabled) return null;
  if (rule.trigger !== context.trigger) return null;

  const allPassed = rule.conditions.every((cond) =>
    evaluateCondition(context.data, cond),
  );
  if (!allPassed) return null;

  const { payload, explanation, statutoryNotes } = buildActionPayloadAndNotes(
    rule,
    context.data,
  );

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    trigger: rule.trigger,
    actionKind: rule.action.kind,
    title: interpolateTemplate(rule.action.titleTemplate, context.data),
    severity: rule.action.severity,
    targetRoute: rule.action.targetRoute,
    status: "draft",
    requiresApproval: true,
    autoPostAllowed: false,
    payload,
    explanation,
    statutoryNotes,
  };
}

/**
 * Evaluates all matching playbooks for an event and returns only staged drafts.
 */
export function evaluatePlaybooks(
  rules: PlaybookRule[],
  context: PlaybookEvaluationContext,
): StagedDraftAction[] {
  const drafts: StagedDraftAction[] = [];
  for (const rule of rules) {
    const draft = evaluatePlaybookRule(rule, context);
    if (draft) drafts.push(draft);
  }
  return drafts;
}

/**
 * Built-in starter playbooks for Lane B (P7-04).
 */
export const STARTER_ERP_PLAYBOOKS: PlaybookRule[] = [
  {
    id: "pb-reorder-po-draft",
    name: "Reorder-Point Purchase Order Draft",
    description:
      "Drafts a PO whenever available stock drops to or below its configured reorder point.",
    enabled: true,
    trigger: "inventory.low_stock",
    conditions: [
      { field: "availableQty", op: "lte", value: "0" }, // Fallback; override per rule or set reorderPointExceeded=true
    ],
    action: {
      kind: "purchase_order_draft",
      titleTemplate: "Draft PO: {{itemName}}",
      targetRoute: "/procurement/po/new",
      severity: "warning",
    },
  },
  {
    id: "pb-msme-43bh-warning",
    name: "MSME Section 43B(h) 45-Day Watch",
    description:
      "Stages a payment priority warning when a Micro/Small supplier payable approaches or crosses the 45-day cap.",
    enabled: true,
    trigger: "payable.msme_aging",
    conditions: [
      { field: "isMsmeMicroOrSmall", op: "eq", value: true },
      { field: "daysOutstanding", op: "gte", value: 35 },
    ],
    action: {
      kind: "msme_43bh_warning_draft",
      titleTemplate:
        "MSME 43B(h) Review: {{supplierName}} ({{daysOutstanding}}d)",
      targetRoute: "/payables?filter=msme",
      severity: "critical",
    },
  },
  {
    id: "pb-cashfree-settlement-receipt",
    name: "Cashfree Settlement Receipt Draft",
    description:
      "Stages a balanced receipt voucher draft when a Cashfree settlement payout arrives.",
    enabled: true,
    trigger: "settlement.cashfree_received",
    conditions: [{ field: "grossAmount", op: "gt", value: "0" }],
    action: {
      kind: "receipt_voucher_draft",
      titleTemplate: "Draft Receipt: Cashfree {{settlementId}}",
      targetRoute: "/vouchers/new?flow=money-in",
      severity: "info",
    },
  },
];

// Update default reorder rule condition to use boolean flag or explicit comparison helper
export function createReorderPointPlaybook(
  reorderPoint: string,
  overrides?: Partial<Pick<PlaybookRule, "id" | "name" | "enabled">>,
): PlaybookRule {
  return {
    id: overrides?.id ?? "pb-reorder-po-draft",
    name: overrides?.name ?? "Reorder-Point Purchase Order Draft",
    description: `Drafts a PO whenever available stock is at or below ${reorderPoint}.`,
    enabled: overrides?.enabled ?? true,
    trigger: "inventory.low_stock",
    conditions: [{ field: "availableQty", op: "lte", value: reorderPoint }],
    action: {
      kind: "purchase_order_draft",
      titleTemplate: "Draft PO: {{itemName}}",
      targetRoute: "/procurement/po/new",
      severity: "warning",
    },
  };
}
