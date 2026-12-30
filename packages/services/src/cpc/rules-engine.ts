import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import { getAiProviderRouter } from "@coridawn/ai";
import type { ReportScope } from "@coridawn/contracts";
import {
  type CpcEntityLabelMap,
  UUID_REGEX,
  formatUuidSafeErrorText,
  resolveCpcEntityLabelsInTx,
  stripOrResolveUuidsForDisplay,
} from "./display-resolver";
import { assertCpcPermission, type Tx } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";
import { CpcValidationError } from "./types";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export type CpcTier = "essentials" | "controller" | "enterprise";

export interface CpcRuleCondition {
  field:
    | "accountId"
    | "accountGroupId"
    | "partyAccountId"
    | "stockGroupId"
    | "voucherType"
    | "branchScope"
    | "amountPaise";
  op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in";
  value: string | number | string[];
}

export interface CpcRuleAction {
  setCostCentreId?: string | null;
  setProfitCentreId?: string | null;
  message?: string;
}

export interface CpcRuleDto {
  id: string;
  ruleKind: "substitution" | "validation";
  name: string;
  priority: number;
  conditions: CpcRuleCondition[];
  actions: CpcRuleAction;
  severity: "warn" | "require_reason" | "block";
  isActive: boolean;
  displaySummary: string;
}

export interface RuleEvalContext {
  voucherType: string;
  accountId?: string | null;
  accountGroupId?: string | null;
  partyAccountId?: string | null;
  stockGroupId?: string | null;
  branchScope?: string | null;
  amountPaise: number;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  overrideReason?: string | null;
}

export interface RuleEvalResult {
  costCentreId: string | null;
  profitCentreId: string | null;
  firedRules: Array<{
    id: string;
    name: string;
    ruleKind: string;
    effect: string;
  }>;
  warnings: string[];
  blockedReason: string | null;
}

function matchesCondition(
  cond: CpcRuleCondition,
  ctx: RuleEvalContext,
): boolean {
  const actual =
    cond.field === "accountId"
      ? ctx.accountId
      : cond.field === "accountGroupId"
        ? ctx.accountGroupId
        : cond.field === "partyAccountId"
          ? ctx.partyAccountId
          : cond.field === "stockGroupId"
            ? ctx.stockGroupId
            : cond.field === "voucherType"
              ? ctx.voucherType
              : cond.field === "branchScope"
                ? ctx.branchScope
                : ctx.amountPaise;

  if (cond.op === "eq") return actual === cond.value;
  if (cond.op === "neq") return actual !== cond.value;
  if (cond.op === "in") {
    return (
      Array.isArray(cond.value) &&
      actual != null &&
      cond.value.includes(String(actual))
    );
  }
  const numActual = D(actual ?? 0);
  const numTarget = D(
    Array.isArray(cond.value) ? (cond.value[0] ?? 0) : (cond.value ?? 0),
  );
  if (cond.op === "gt") return numActual.gt(numTarget);
  if (cond.op === "gte") return numActual.gte(numTarget);
  if (cond.op === "lt") return numActual.lt(numTarget);
  if (cond.op === "lte") return numActual.lte(numTarget);
  return false;
}

export async function createCpcRule(
  scope: ReportScope,
  input: {
    ruleKind: "substitution" | "validation";
    name: string;
    priority?: number;
    conditions: CpcRuleCondition[];
    actions: CpcRuleAction;
    severity?: "warn" | "require_reason" | "block";
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.hasRuleTable) {
      throw new CpcValidationError(
        "Database migration for No-Code Controlling Rules is pending. Run production migrations first.",
        "CPC_MIGRATION_PENDING",
      );
    }
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_rule (
        company_id, rule_kind, name, priority, conditions_json, actions_json, severity, created_by
      ) VALUES (
        ${scope.companyId}::uuid, ${input.ruleKind}, ${input.name.trim()},
        ${input.priority ?? 100}, ${JSON.stringify(input.conditions)}::jsonb,
        ${JSON.stringify(input.actions)}::jsonb, ${input.severity ?? "warn"},
        ${scope.userId}
      )
      RETURNING id::text
    `);
    const createdId = row!.id;
    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `rule:${createdId}`,
      eventType: "RULE_CREATED_OR_PROMOTED",
      causalSeq: CAUSAL_EVENT_SEQ.RULE_CREATED_OR_PROMOTED,
      category: "intelligence",
      costCentreId: input.actions.setCostCentreId ?? null,
      profitCentreId: input.actions.setProfitCentreId ?? null,
      summary: `Created ${input.ruleKind} rule "${input.name.trim()}"`,
      entityRefs: { ruleName: input.name.trim(), ruleKind: input.ruleKind },
      actorType: "user",
    });
    return { id: createdId };
  });
}

const CONDITION_FIELD_LABELS: Record<CpcRuleCondition["field"], string> = {
  accountId: "Ledger",
  accountGroupId: "Account Group",
  partyAccountId: "Party",
  stockGroupId: "Stock Group",
  voucherType: "Voucher Type",
  branchScope: "Branch",
  amountPaise: "Amount",
};

const CONDITION_OP_LABELS: Record<CpcRuleCondition["op"], string> = {
  eq: "is",
  neq: "is not",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  in: "in",
};

function formatRuleConditionSummary(
  cond: CpcRuleCondition,
  labels: CpcEntityLabelMap,
): string {
  const fieldLabel = CONDITION_FIELD_LABELS[cond.field] ?? cond.field;
  const opLabel = CONDITION_OP_LABELS[cond.op] ?? cond.op;

  const formatSingleValue = (raw: string | number): string => {
    if (cond.field === "amountPaise") {
      return `₹${formatMoney(D(raw ?? 0).div(100))}`;
    }
    const str = String(raw ?? "");
    if (
      cond.field === "accountId" ||
      cond.field === "accountGroupId" ||
      cond.field === "partyAccountId" ||
      cond.field === "stockGroupId"
    ) {
      return `"${labels.getLabel(str, "Selected item")}"`;
    }
    return `"${stripOrResolveUuidsForDisplay(str, labels.all, "Selected item")}"`;
  };

  const formattedVal = Array.isArray(cond.value)
    ? `[${cond.value.map((v) => formatSingleValue(v)).join(", ")}]`
    : formatSingleValue(cond.value);

  return `${fieldLabel} ${opLabel} ${formattedVal}`;
}

function buildRuleDisplaySummary(
  rule: {
    ruleKind: "substitution" | "validation";
    name: string;
    severity: "warn" | "require_reason" | "block";
    conditions: CpcRuleCondition[];
    actions: CpcRuleAction;
  },
  labels: CpcEntityLabelMap,
): string {
  const condPart =
    rule.conditions.length > 0
      ? `If ${rule.conditions.map((c) => formatRuleConditionSummary(c, labels)).join(" AND ")}`
      : "Always";

  let actionPart: string;
  if (rule.ruleKind === "substitution") {
    const parts: string[] = [];
    if (rule.actions.setCostCentreId) {
      const ccName =
        labels.costCentres.get(rule.actions.setCostCentreId)?.name ??
        labels.getLabel(rule.actions.setCostCentreId, "Cost Centre");
      parts.push(`Set CC to "${ccName}"`);
    }
    if (rule.actions.setProfitCentreId) {
      const pcName =
        labels.profitCentres.get(rule.actions.setProfitCentreId)?.name ??
        labels.getLabel(rule.actions.setProfitCentreId, "Profit Centre");
      parts.push(`Set PC to "${pcName}"`);
    }
    actionPart = parts.length > 0 ? parts.join(", ") : "No action";
  } else {
    const verb =
      rule.severity === "block"
        ? "Block"
        : rule.severity === "require_reason"
          ? "Require reason"
          : "Warn";
    const msg = formatUuidSafeErrorText(
      rule.actions.message?.trim() || rule.name,
      labels.all,
    );
    actionPart = `${verb}: "${msg}"`;
  }

  return stripOrResolveUuidsForDisplay(
    `${condPart} -> ${actionPart}`,
    labels.all,
    "Selected item",
  );
}

async function loadRulesAndLabelsInTx(
  tx: Tx,
  companyId: string,
): Promise<{ rules: CpcRuleDto[]; labels: CpcEntityLabelMap | null }> {
  const caps = await getCpcSchemaCapsInTx(tx);
  if (!caps.hasRuleTable) {
    return { rules: [], labels: null };
  }
  const rows = await tx.execute<{
    id: string;
    rule_kind: string;
    name: string;
    priority: number;
    conditions_json: CpcRuleCondition[];
    actions_json: CpcRuleAction;
    severity: string;
    is_active: boolean;
  }>(sql`
    SELECT id::text, rule_kind, name, priority::int,
           conditions_json, actions_json, severity, is_active
    FROM cpc_rule
    WHERE company_id = ${companyId}::uuid
      AND is_active = true
    ORDER BY rule_kind ASC, priority ASC, created_at ASC
  `);
  if (rows.length === 0) {
    return { rules: [], labels: null };
  }

  const costCentreIds: string[] = [];
  const profitCentreIds: string[] = [];
  const accountIds: string[] = [];
  const accountGroupIds: string[] = [];
  const partyIds: string[] = [];
  const stockGroupIds: string[] = [];

  const pushCondValues = (target: string[], val: CpcRuleCondition["value"]) => {
    if (Array.isArray(val)) {
      for (const v of val) {
        if (typeof v === "string") target.push(v);
      }
    } else if (typeof val === "string") {
      target.push(val);
    }
  };

  for (const r of rows) {
    const conds = Array.isArray(r.conditions_json) ? r.conditions_json : [];
    const actions = r.actions_json ?? {};
    if (actions.setCostCentreId) costCentreIds.push(actions.setCostCentreId);
    if (actions.setProfitCentreId)
      profitCentreIds.push(actions.setProfitCentreId);
    if (actions.message) {
      const embeddedUuids = actions.message.match(
        new RegExp(UUID_REGEX.source, "gi"),
      );
      if (embeddedUuids) {
        costCentreIds.push(...embeddedUuids);
        profitCentreIds.push(...embeddedUuids);
        accountIds.push(...embeddedUuids);
      }
    }
    for (const c of conds) {
      if (c.field === "accountId") pushCondValues(accountIds, c.value);
      else if (c.field === "accountGroupId")
        pushCondValues(accountGroupIds, c.value);
      else if (c.field === "partyAccountId") pushCondValues(partyIds, c.value);
      else if (c.field === "stockGroupId")
        pushCondValues(stockGroupIds, c.value);
    }
  }

  const labels = await resolveCpcEntityLabelsInTx(tx, companyId, {
    costCentreIds,
    profitCentreIds,
    accountIds,
    accountGroupIds,
    partyIds,
    stockGroupIds,
  });

  const rules: CpcRuleDto[] = rows.map((r) => {
    const ruleKind =
      r.rule_kind === "validation" ? "validation" : "substitution";
    const severity =
      r.severity === "block"
        ? "block"
        : r.severity === "require_reason"
          ? "require_reason"
          : "warn";
    const conditions = Array.isArray(r.conditions_json)
      ? r.conditions_json
      : [];
    const actions = r.actions_json ?? {};
    return {
      id: r.id,
      ruleKind,
      name: r.name,
      priority: r.priority,
      conditions,
      actions,
      severity,
      isActive: Boolean(r.is_active),
      displaySummary: buildRuleDisplaySummary(
        { ruleKind, name: r.name, severity, conditions, actions },
        labels,
      ),
    };
  });

  return { rules, labels };
}

export async function listCpcRules(
  scope: ReportScope,
  customClient?: Sql,
): Promise<CpcRuleDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const { rules } = await loadRulesAndLabelsInTx(tx, scope.companyId);
    return rules;
  });
}

/**
 * Deterministic No-Code Rule Evaluator & Live Simulator (SAP GGB0/GGB1 equivalent).
 * Executes with ZERO AI calls at posting time.
 */
export async function evaluateCpcRules(
  scope: ReportScope,
  ctx: RuleEvalContext,
  options?: { throwOnBlock?: boolean },
  customClient?: Sql,
): Promise<RuleEvalResult> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const { rules, labels } = await loadRulesAndLabelsInTx(tx, scope.companyId);
    let costCentreId = ctx.costCentreId ?? null;
    let profitCentreId = ctx.profitCentreId ?? null;
    const firedRules: RuleEvalResult["firedRules"] = [];
    const warnings: string[] = [];
    let blockedReason: string | null = null;

    // 1. Evaluate Substitution rules first (ordered by priority)
    for (const r of rules.filter((x) => x.ruleKind === "substitution")) {
      const allMatch = r.conditions.every((c) => matchesCondition(c, ctx));
      if (!allMatch) continue;
      const effects: string[] = [];
      if (r.actions.setCostCentreId && !costCentreId) {
        costCentreId = r.actions.setCostCentreId;
        const ccName =
          labels?.costCentres.get(costCentreId)?.name ??
          labels?.getLabel(costCentreId, "Cost Centre") ??
          "Cost Centre";
        effects.push(`Set CC "${ccName}"`);
      }
      if (r.actions.setProfitCentreId && !profitCentreId) {
        profitCentreId = r.actions.setProfitCentreId;
        const pcName =
          labels?.profitCentres.get(profitCentreId)?.name ??
          labels?.getLabel(profitCentreId, "Profit Centre") ??
          "Profit Centre";
        effects.push(`Set PC "${pcName}"`);
      }
      if (effects.length > 0) {
        firedRules.push({
          id: r.id,
          name: r.name,
          ruleKind: "substitution",
          effect: effects.join(", "),
        });
      }
    }

    // 2. Evaluate Validation rules against post-substitution dimensions
    const postCtx: RuleEvalContext = {
      ...ctx,
      costCentreId,
      profitCentreId,
    };
    for (const r of rules.filter((x) => x.ruleKind === "validation")) {
      const allMatch = r.conditions.every((c) => matchesCondition(c, postCtx));
      if (!allMatch) continue;
      const rawMsg = r.actions.message?.trim() || `Rule "${r.name}" triggered.`;
      const msg = formatUuidSafeErrorText(rawMsg, labels?.all);
      firedRules.push({
        id: r.id,
        name: r.name,
        ruleKind: "validation",
        effect: `${r.severity}: ${msg}`,
      });
      if (r.severity === "block") {
        blockedReason = msg;
        if (options?.throwOnBlock) {
          throw new CpcValidationError(msg, "CPC_RULE_BLOCKED");
        }
      } else if (
        r.severity === "require_reason" &&
        !ctx.overrideReason?.trim()
      ) {
        blockedReason = `${msg} (Override reason required)`;
        if (options?.throwOnBlock) {
          throw new CpcValidationError(
            blockedReason,
            "CPC_RULE_REASON_REQUIRED",
          );
        }
      } else {
        warnings.push(msg);
      }
    }

    return {
      costCentreId,
      profitCentreId,
      firedRules,
      warnings,
      blockedReason,
    };
  });
}

/**
 * Module 7.1: 3-Tier Progressive Feature Activation (`Essentials` / `Controller` / `Enterprise`)
 */
export async function getCpcTierSettings(
  scope: ReportScope,
  customClient?: Sql,
): Promise<{
  cpcTier: CpcTier;
  cpcBudgetWarnPct: string;
  cpcDocSplitEnabled: boolean;
  cpcEnabledModules: Record<string, boolean>;
}> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.companyCpcSettings) {
      return {
        cpcTier: "essentials",
        cpcBudgetWarnPct: "80.00",
        cpcDocSplitEnabled: false,
        cpcEnabledModules: {},
      };
    }
    const [row] = await tx.execute<{
      cpc_tier: string;
      cpc_budget_warn_pct: string;
      cpc_doc_split_enabled: boolean;
      cpc_enabled_modules_json: Record<string, boolean>;
    }>(sql`
      SELECT
        COALESCE(cpc_tier, 'essentials') AS cpc_tier,
        COALESCE(cpc_budget_warn_pct, 80.00)::text AS cpc_budget_warn_pct,
        COALESCE(cpc_doc_split_enabled, false) AS cpc_doc_split_enabled,
        COALESCE(cpc_enabled_modules_json, '{}'::jsonb) AS cpc_enabled_modules_json
      FROM company
      WHERE id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const tier =
      row?.cpc_tier === "enterprise"
        ? "enterprise"
        : row?.cpc_tier === "controller"
          ? "controller"
          : "essentials";
    return {
      cpcTier: tier,
      cpcBudgetWarnPct: row?.cpc_budget_warn_pct ?? "80.00",
      cpcDocSplitEnabled: Boolean(row?.cpc_doc_split_enabled),
      cpcEnabledModules: row?.cpc_enabled_modules_json ?? {},
    };
  });
}

export async function updateCpcTierSettings(
  scope: ReportScope,
  input: {
    cpcTier?: CpcTier;
    cpcBudgetWarnPct?: string;
    cpcDocSplitEnabled?: boolean;
    cpcEnabledModules?: Record<string, boolean>;
  },
  customClient?: Sql,
) {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.companyCpcSettings) {
      throw new CpcValidationError(
        "Database migration for Controlling Tier Settings is pending. Run production migrations first.",
        "CPC_MIGRATION_PENDING",
      );
    }
    await tx.execute(sql`
      UPDATE company
      SET
        cpc_tier = COALESCE(${input.cpcTier ?? null}, cpc_tier),
        cpc_budget_warn_pct = CASE WHEN ${input.cpcBudgetWarnPct !== undefined} THEN ${input.cpcBudgetWarnPct ?? "80.00"}::numeric ELSE cpc_budget_warn_pct END,
        cpc_doc_split_enabled = COALESCE(${input.cpcDocSplitEnabled ?? null}, cpc_doc_split_enabled),
        cpc_enabled_modules_json = CASE WHEN ${input.cpcEnabledModules !== undefined} THEN ${JSON.stringify(input.cpcEnabledModules ?? {})}::jsonb ELSE cpc_enabled_modules_json END,
        updated_at = now()
      WHERE id = ${scope.companyId}::uuid
    `);
    return { ok: true as const };
  });
}

const nlCoArchitectSchema = z.object({
  intent: z.enum([
    "validation_rule",
    "substitution_rule",
    "lock_schedule",
    "skf_cycle",
  ]),
  summary: z.string().min(1).max(200),
  previewDiff: z.array(z.string()).min(1).max(8),
  ruleDraft: z
    .object({
      ruleKind: z.enum(["substitution", "validation"]),
      name: z.string().min(1),
      severity: z.enum(["warn", "require_reason", "block"]).default("warn"),
      conditions: z.array(
        z.object({
          field: z.enum([
            "accountId",
            "accountGroupId",
            "partyAccountId",
            "stockGroupId",
            "voucherType",
            "branchScope",
            "amountPaise",
          ]),
          op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in"]),
          value: z.union([z.string(), z.number(), z.array(z.string())]),
        }),
      ),
      actions: z.object({
        setCostCentreId: z.string().nullable().optional(),
        setProfitCentreId: z.string().nullable().optional(),
        message: z.string().optional(),
      }),
    })
    .optional(),
});

/**
 * Module 7.2: Gemini 4 Hydrogen Natural-Language Controlling Co-Architect.
 * Translates plain-English user setup/rule requests into previewable, Zod-validated
 * configuration drafts without auto-saving.
 */
export async function translateNaturalLanguageToCpcConfig(
  _scope: ReportScope,
  userPrompt: string,
): Promise<{
  parsed: z.infer<typeof nlCoArchitectSchema>;
  aiUsed: boolean;
}> {
  const cleanPrompt = userPrompt.trim().slice(0, 400);
  try {
    const router = getAiProviderRouter();
    if (router.getActiveModelMeta().isCloud) {
      const completion = await Promise.race([
        router.complete(
          [
            {
              role: "system",
              content:
                "You are a SAP CO / Indian CA/CMA Controlling Architect powered by Gemini 4 Hydrogen. Translate the user's plain-English rule into strict JSON matching: {intent, summary, previewDiff: string[], ruleDraft?: {ruleKind, name, severity, conditions, actions}}. Never auto-save.",
            },
            { role: "user", content: cleanPrompt },
          ],
          undefined,
          { role: "fast", temperature: 0, maxTokens: 450 },
        ),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      if (completion?.text) {
        const m = completion.text.match(/\{[\s\S]*\}/);
        if (m) {
          const res = nlCoArchitectSchema.safeParse(JSON.parse(m[0]));
          if (res.success) {
            return { parsed: res.data, aiUsed: true };
          }
        }
      }
    }
  } catch {
    // Graceful deterministic fallback
  }

  return {
    parsed: {
      intent: "validation_rule",
      summary: `Draft rule from prompt: "${cleanPrompt.slice(0, 80)}"`,
      previewDiff: [
        "+ Create Validation Rule (Warn mode) pending confirmation",
        "+ Zero AI cost at posting time (deterministic kernel evaluation)",
      ],
      ruleDraft: {
        ruleKind: "validation",
        name: cleanPrompt.slice(0, 60) || "Custom Controlling Rule",
        severity: "warn",
        conditions: [{ field: "amountPaise", op: "gt", value: 0 }],
        actions: {
          message: `Review required: ${cleanPrompt.slice(0, 100)}`,
        },
      },
    },
    aiUsed: false,
  };
}
