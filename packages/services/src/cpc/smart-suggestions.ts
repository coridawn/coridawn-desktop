import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import { getAiProviderRouter } from "@coridawn/ai";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  isCentreSelectableOnDate,
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
} from "./derivation";
import {
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
  type Tx,
} from "./masters";
import {
  getCpcSchemaCapsInTx,
  type CpcSchemaCapabilities,
} from "./schema-compat";
import type { AnalysisMode } from "./types";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export type SuggestionTier = 0 | 1 | 2 | 3;

export type BehaviorField =
  | "cost_centre"
  | "profit_centre"
  | "split_template"
  | "ledger"
  | "godown"
  | "stock_group"
  | "uom"
  | "payment_terms";

export interface SmartDimensionSuggestion {
  id: string;
  name: string;
  code: string | null;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "rule" | "history" | "ai";
  tier: SuggestionTier;
}

export interface SplitTemplateSuggestion {
  id: string;
  name: string;
  costCategoryId: string | null;
  rows: Array<{
    costCentreId: string;
    costCentreName?: string;
    percent: string;
  }>;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  tier: SuggestionTier;
}

export interface LedgerSuggestion {
  id: string;
  name: string;
  code: string | null;
  nature: string;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "rule" | "history" | "ai";
  tier: SuggestionTier;
}

export interface GodownSuggestion {
  id: string;
  name: string;
  code: string | null;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "rule" | "history" | "ai";
  tier: SuggestionTier;
}

export interface PaymentTermsSuggestion {
  creditDays: number;
  dueDate: IsoDate;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "rule" | "history";
  tier: SuggestionTier;
}

export interface SmartMistakeWarning {
  dimension: "cost_centre" | "profit_centre";
  code: "historical_mismatch" | "cc_pc_mismatch";
  message: string;
  suggestedId: string;
  suggestedName: string;
  confidence: number;
  basisCount: number;
  totalCount: number;
}

export interface SmartLineBundleResult {
  lineKey: string;
  enabled: boolean;
  tier: SuggestionTier;
  costCentre: SmartDimensionSuggestion | null;
  profitCentre: SmartDimensionSuggestion | null;
  costCentreCandidates?: SmartDimensionSuggestion[];
  profitCentreCandidates?: SmartDimensionSuggestion[];
  recommendedCostCentreNa: boolean;
  naReason: string | null;
  sharedOverheadNote: string | null;
  suggestedSplitTemplate: SplitTemplateSuggestion | null;
  suggestedLedger: LedgerSuggestion | null;
  suggestedGodown: GodownSuggestion | null;
  suggestedPaymentTerms: PaymentTermsSuggestion | null;
  warnings: SmartMistakeWarning[];
  canSaveAsRule: boolean;
  aiUsed: boolean;
}

export interface StockItemDefaultsSuggestion {
  stockGroup: {
    id: string;
    name: string;
    confidence: number;
    confidenceLabel: string;
    reason: string;
  } | null;
  defaultProfitCentre: {
    id: string;
    name: string;
    code: string | null;
    confidence: number;
    confidenceLabel: string;
    reason: string;
  } | null;
  uom: {
    unitId: string | null;
    name: string;
    symbol: string | null;
    confidence: number;
    confidenceLabel: string;
    reason: string;
  } | null;
  /** Strictly copied from matched stock_group configured defaults; NEVER invented. */
  hsnSac: string | null;
  gstRate: string | null;
  gstTaxability: string | null;
  taxSource: "stock_group_configured" | null;
  tier: SuggestionTier;
}

export interface SmartLineInput {
  lineKey?: string;
  postingDate: IsoDate;
  flowId: string;
  partyAccountId?: string | null;
  accountId?: string | null;
  stockItemId?: string | null;
  godownId?: string | null;
  description?: string | null;
  amountPaise?: number | null;
  selectedCostCentreId?: string | null;
  selectedProfitCentreId?: string | null;
  documentDefaultCostCentreId?: string | null;
  documentDefaultProfitCentreId?: string | null;
  linkedSalesCostCentreId?: string | null;
  linkedSalesProfitCentreId?: string | null;
  allowAiFallback?: boolean;
}

export const suggestBundleLinesInputSchema = z.object({
  postingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "postingDate must be YYYY-MM-DD"),
  flowId: z.string().trim().min(1).max(64).optional().default("purchase"),
  partyAccountId: z.string().uuid().optional().nullable(),
  godownId: z.string().uuid().optional().nullable(),
  documentDefaultCostCentreId: z.string().uuid().optional().nullable(),
  documentDefaultProfitCentreId: z.string().uuid().optional().nullable(),
  allowAiFallback: z.boolean().optional().default(true),
  lines: z
    .array(
      z.object({
        lineKey: z.string().trim().min(1).max(64).optional(),
        accountId: z.string().uuid().optional().nullable(),
        stockItemId: z.string().uuid().optional().nullable(),
        godownId: z.string().uuid().optional().nullable(),
        description: z.string().max(300).optional().nullable(),
        amountPaise: z.number().int().optional().nullable(),
        selectedCostCentreId: z.string().uuid().optional().nullable(),
        selectedProfitCentreId: z.string().uuid().optional().nullable(),
        linkedSalesCostCentreId: z.string().uuid().optional().nullable(),
        linkedSalesProfitCentreId: z.string().uuid().optional().nullable(),
      }),
    )
    .min(1)
    .max(50),
});

export type SuggestBundleLinesInput = z.input<
  typeof suggestBundleLinesInputSchema
>;

export const suggestStockItemDefaultsInputSchema = z.object({
  itemName: z.string().trim().min(1).max(160),
  itemType: z.enum(["stock", "service"]).optional().default("stock"),
  postingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const DEFAULT_DAILY_AI_LIMIT = 250;

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "towards",
  "against",
  "being",
  "paid",
  "received",
  "bill",
  "invoice",
  "voucher",
  "pvt",
  "ltd",
  "llp",
  "inc",
  "corp",
  "account",
  "ledger",
  "group",
  "unit",
  "centre",
  "center",
  "cost",
  "profit",
  "expenses",
  "expense",
  "income",
  "gst",
  "cgst",
  "sgst",
  "igst",
  "tds",
  "india",
]);

const MARKETING_DEMAND_GEN_CC_RE =
  /\b(marketing|brand|advertising|ad\s*spend|demand\s*gen|promotion|promo|seo|social\s*media)\b/i;

const SHARED_OVERHEAD_RE =
  /\b(hq\s*rent|office\s*rent|head\s*office|rent|staff\s*salary|salaries|wages|payroll|audit\s*fee|legal|general\s*overhead|admin\s*overhead|electricity|internet|telephone|director\s*remuneration)\b/i;

const COGS_LEDGER_RE =
  /\b(cost\s+of\s+goods\s+sold|cost\s+of\s+sales|cogs|consumption\s+of\s+materials)\b/i;

const LEDGER_KEYWORD_RULES: Array<{
  pattern: RegExp;
  tokens: string[];
  reason: string;
}> = [
  {
    pattern:
      /\b(freight|courier|shipping|logistics|transport|delivery|cartage)\b/i,
    tokens: ["freight", "courier", "carriage", "logistics", "transport"],
    reason: "Logistics / freight keyword match",
  },
  {
    pattern: /\b(rent|lease|warehouse rent|office rent)\b/i,
    tokens: ["rent", "lease"],
    reason: "Rent / lease keyword match",
  },
  {
    pattern:
      /\b(software|saas|cloud|aws|azure|gcp|subscription|hosting|domain)\b/i,
    tokens: ["software", "saas", "it", "subscription", "cloud"],
    reason: "Software / SaaS keyword match",
  },
  {
    pattern:
      /\b(consult|audit|legal|advocate|chartered|professional|advisory)\b/i,
    tokens: ["professional", "consult", "legal", "audit"],
    reason: "Professional fees keyword match",
  },
  {
    pattern:
      /\b(electricity|power|water|internet|broadband|telephone|mobile|utility)\b/i,
    tokens: ["electricity", "power", "internet", "telephone", "utility"],
    reason: "Utility expense keyword match",
  },
  {
    pattern: /\b(travel|flight|train|hotel|conveyance|fuel|petrol|diesel)\b/i,
    tokens: ["travel", "conveyance", "fuel"],
    reason: "Travel / conveyance keyword match",
  },
  {
    pattern: /\b(repair|maintenance|service charge|amc)\b/i,
    tokens: ["repair", "maintenance"],
    reason: "Repairs & maintenance keyword match",
  },
];

/**
 * Strips all PII (GSTIN, PAN, IFSC, emails, phone numbers, bank accounts, UUIDs,
 * long digit sequences, and prompt-injection patterns) before any text enters
 * an AI prompt or cache key.
 */
export function redactForAiPrompt(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "[ID]",
    )
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, "[GSTIN]")
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, "[PAN]")
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, "[IFSC]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]")
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, "[PHONE]")
    .replace(/\b\d{9,18}\b/g, "[ACCT]")
    .replace(/\b\d{5,}\b/g, "[NUM]")
    .replace(
      /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

/**
 * Extracts normalized, zero-PII keyword tokens for behavioral memory and cache keys.
 */
export function extractSanitizedKeywords(
  text: string | null | undefined,
): string[] {
  const clean = redactForAiPrompt(text);
  if (!clean) return [];
  const tokens = clean
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));
  return Array.from(new Set(tokens)).slice(0, 8);
}

/**
 * Clean semantic confidence label — never surfaces raw floats like `0.87342`.
 */
export function formatSemanticConfidenceLabel(
  source: "rule" | "history" | "ai",
  confidence: number,
  matchCount?: number,
): string {
  if (source === "rule") return "Rule";
  if (source === "history") {
    if (matchCount && matchCount >= 2) {
      return `History (${matchCount}x)`;
    }
    return "History";
  }
  const dec = D(confidence);
  if (dec.gte("0.85")) return "AI · High";
  if (dec.gte("0.65")) return "AI · Medium";
  return "AI · Low";
}

function addDaysIso(isoDate: string, days: number): IsoDate {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const dt = new Date(
    Date.UTC(
      parseInt(yStr!, 10),
      parseInt(mStr!, 10) - 1,
      parseInt(dStr!, 10) + days,
    ),
  );
  return dt.toISOString().slice(0, 10) as IsoDate;
}

function isSalesFlowId(flowId: string): boolean {
  const f = flowId.toLowerCase();
  return (
    f === "sale" ||
    f === "sales" ||
    f === "sales_invoice" ||
    f === "sales-invoice" ||
    f === "sale-order" ||
    f === "sales_order" ||
    f === "sales-order" ||
    f === "sales_quotation" ||
    f === "sales-quotation" ||
    f === "delivery_note" ||
    f === "delivery-note" ||
    f === "sale-return" ||
    f === "sale_return" ||
    f === "sales-return" ||
    f === "sales_return" ||
    f === "credit_note" ||
    f === "credit-note"
  );
}

function isPurchaseFlowId(flowId: string): boolean {
  const f = flowId.toLowerCase();
  return (
    f === "purchase" ||
    f === "purchase_bill" ||
    f === "purchase-bill" ||
    f === "po" ||
    f === "purchase-order" ||
    f === "purchase_order" ||
    f === "grn" ||
    f === "purchase-return" ||
    f === "purchase_return" ||
    f === "debit_note" ||
    f === "debit-note"
  );
}

interface SelectableCentreDetail {
  id: string;
  name: string;
  code: string | null;
  type: string;
  status: string;
  validFrom: string | null;
  validTo: string | null;
  isSystem: boolean;
  defaultProfitCentreId: string | null;
  godownId: string | null;
  lifecycleState: string;
  lockActualPrimaryCosts: boolean;
  lockActualRevenues: boolean;
}

function isCentreAllowedForSuggestion(
  centre: SelectableCentreDetail,
  postingDate: string,
  postingSide: "cost" | "revenue" | "neutral",
): boolean {
  if (centre.isSystem) return false;
  if (centre.status && centre.status.toLowerCase() !== "active") return false;
  const sel = isCentreSelectableOnDate(
    {
      status: centre.status,
      validFrom: centre.validFrom,
      validTo: centre.validTo,
      isSystem: centre.isSystem,
    },
    postingDate,
  );
  if (!sel.selectable) return false;

  const state = (centre.lifecycleState || "ACTIVE").toUpperCase();
  if (state !== "ACTIVE") return false;

  if (postingSide === "cost" && centre.lockActualPrimaryCosts) return false;
  if (postingSide === "revenue" && centre.lockActualRevenues) return false;
  if (
    postingSide === "neutral" &&
    (centre.lockActualPrimaryCosts || centre.lockActualRevenues)
  ) {
    return false;
  }
  return true;
}

/**
 * Lightweight master schema version for automatic Tier 2 AI cache invalidation
 * whenever Cost Centres, Profit Centres, or Ledgers are added, updated, or locked.
 */
export async function computeMasterSchemaVersionInTx(
  tx: Tx,
  companyId: string,
): Promise<string> {
  const [ccStat, pcStat, acStat] = await Promise.all([
    tx.execute<{ cnt: number; max_ts: string | null }>(sql`
      SELECT COUNT(*)::int AS cnt,
             MAX(COALESCE(updated_at, created_at))::text AS max_ts
      FROM cost_centre
      WHERE company_id = ${companyId}::uuid
    `),
    tx.execute<{ cnt: number; max_ts: string | null }>(sql`
      SELECT COUNT(*)::int AS cnt,
             MAX(COALESCE(updated_at, created_at))::text AS max_ts
      FROM profit_centre
      WHERE company_id = ${companyId}::uuid AND is_system = false
    `),
    tx.execute<{ cnt: number; max_ts: string | null }>(sql`
      SELECT COUNT(*)::int AS cnt,
             MAX(COALESCE(updated_at, created_at))::text AS max_ts
      FROM account
      WHERE company_id = ${companyId}::uuid AND is_archived = false
    `),
  ]);

  const raw = [
    `cc:${ccStat[0]?.cnt ?? 0}:${ccStat[0]?.max_ts ?? ""}`,
    `pc:${pcStat[0]?.cnt ?? 0}:${pcStat[0]?.max_ts ?? ""}`,
    `ac:${acStat[0]?.cnt ?? 0}:${acStat[0]?.max_ts ?? ""}`,
  ].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

/**
 * Computes deterministic SHA-256 signature from SANITIZED structural inputs only
 * (zero PII: never hashes customer/vendor names, GSTINs, emails, or amounts).
 */
export function computeSanitizedSuggestionHash(input: {
  companyId: string;
  entityScope: string;
  flowId: string;
  accountGroupNature: string;
  accountCodeOrNormalizedName: string;
  stockGroupOrNormalizedKeywords: string;
  masterSchemaVersion: string;
}): string {
  const payload = [
    input.companyId,
    input.entityScope,
    input.flowId.trim().toLowerCase(),
    input.accountGroupNature.trim().toLowerCase(),
    redactForAiPrompt(input.accountCodeOrNormalizedName).toLowerCase(),
    redactForAiPrompt(input.stockGroupOrNormalizedKeywords).toLowerCase(),
    input.masterSchemaVersion,
  ].join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

export interface RecordBehaviorPatternInput {
  entityScope?: string;
  voucherType?: string | null;
  partyAccountId?: string | null;
  accountId?: string | null;
  stockItemId?: string | null;
  stockGroupId?: string | null;
  keywordToken?: string | null;
  suggestedField: BehaviorField;
  suggestedTargetId: string;
  suggestedLabel: string;
  wasOverride?: boolean;
}

/**
 * Incrementally updates `cpc_behavior_pattern` inside the caller's transaction
 * on voucher post, reclassification, or suggestion acceptance/override.
 * Degrades cleanly if the migration hasn't run yet.
 */
export async function recordCpcBehaviorPatternInTx(
  tx: Tx,
  companyId: string,
  pattern: RecordBehaviorPatternInput,
): Promise<void> {
  const caps = await getCpcSchemaCapsInTx(tx);
  if (!caps.hasBehaviorPatternTable) return;
  if (!pattern.suggestedTargetId) return;

  const entityScope = (pattern.entityScope || "voucher_line").slice(0, 48);
  const voucherType = (pattern.voucherType || "*")
    .trim()
    .toLowerCase()
    .slice(0, 48);
  const keywordToken = redactForAiPrompt(pattern.keywordToken ?? "")
    .toLowerCase()
    .slice(0, 64);
  const label =
    redactForAiPrompt(pattern.suggestedLabel).slice(0, 120) || "Target";

  const existing = await tx.execute<{ id: string }>(sql`
    SELECT id::text
    FROM cpc_behavior_pattern
    WHERE company_id = ${companyId}::uuid
      AND entity_scope = ${entityScope}
      AND voucher_type = ${voucherType}
      AND COALESCE(party_account_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = COALESCE(${pattern.partyAccountId ?? null}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = COALESCE(${pattern.accountId ?? null}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(stock_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = COALESCE(${pattern.stockGroupId ?? null}::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
      AND keyword_token = ${keywordToken}
      AND suggested_field = ${pattern.suggestedField}
      AND suggested_target_id = ${pattern.suggestedTargetId}
    LIMIT 1
  `);

  if (existing[0]) {
    await tx.execute(sql`
      UPDATE cpc_behavior_pattern
      SET hit_count = hit_count + 1,
          override_count = override_count + ${pattern.wasOverride ? 1 : 0},
          suggested_label = ${label},
          last_used_at = now()
      WHERE id = ${existing[0].id}::uuid
        AND company_id = ${companyId}::uuid
    `);
  } else {
    await tx.execute(sql`
      INSERT INTO cpc_behavior_pattern (
        company_id, entity_scope, voucher_type, party_account_id, account_id,
        stock_item_id, stock_group_id, keyword_token, suggested_field,
        suggested_target_id, suggested_label, hit_count, override_count
      ) VALUES (
        ${companyId}::uuid,
        ${entityScope},
        ${voucherType},
        ${pattern.partyAccountId ?? null}::uuid,
        ${pattern.accountId ?? null}::uuid,
        ${pattern.stockItemId ?? null}::uuid,
        ${pattern.stockGroupId ?? null}::uuid,
        ${keywordToken},
        ${pattern.suggestedField},
        ${pattern.suggestedTargetId},
        ${label},
        1,
        ${pattern.wasOverride ? 1 : 0}
      )
    `);
  }
}

export async function checkAndConsumeAiDailyQuotaInTx(
  tx: Tx,
  companyId: string,
  estimatedTokens: number,
  caps?: CpcSchemaCapabilities,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const resolvedCaps = caps ?? (await getCpcSchemaCapsInTx(tx));
  if (!resolvedCaps.hasAiUsageDailyTable) {
    return { allowed: true, used: 0, limit: DEFAULT_DAILY_AI_LIMIT };
  }

  const rows = await tx.execute<{
    call_count: number;
    daily_call_limit: number;
  }>(sql`
    INSERT INTO cpc_ai_usage_daily (company_id, usage_date, call_count, token_estimate, daily_call_limit)
    VALUES (${companyId}::uuid, CURRENT_DATE, 0, 0, ${DEFAULT_DAILY_AI_LIMIT})
    ON CONFLICT (company_id, usage_date)
    DO UPDATE SET updated_at = now()
    RETURNING call_count::int, daily_call_limit::int
  `);

  const cur = rows[0];
  const limit = cur?.daily_call_limit ?? DEFAULT_DAILY_AI_LIMIT;
  const used = cur?.call_count ?? 0;
  if (used >= limit) {
    return { allowed: false, used, limit };
  }

  const updated = await tx.execute<{ call_count: number }>(sql`
    UPDATE cpc_ai_usage_daily
    SET call_count = call_count + 1,
        token_estimate = token_estimate + ${Math.max(0, estimatedTokens)},
        updated_at = now()
    WHERE company_id = ${companyId}::uuid
      AND usage_date = CURRENT_DATE
      AND call_count < daily_call_limit
    RETURNING call_count::int
  `);

  if (!updated[0]) {
    return { allowed: false, used, limit };
  }
  return { allowed: true, used: updated[0].call_count, limit };
}

export async function getAiDailyQuotaStatusInTx(
  tx: Tx,
  companyId: string,
): Promise<{ used: number; limit: number; remaining: number }> {
  const caps = await getCpcSchemaCapsInTx(tx);
  if (!caps.hasAiUsageDailyTable) {
    return {
      used: 0,
      limit: DEFAULT_DAILY_AI_LIMIT,
      remaining: DEFAULT_DAILY_AI_LIMIT,
    };
  }
  const rows = await tx.execute<{
    call_count: number;
    daily_call_limit: number;
  }>(sql`
    SELECT call_count::int, daily_call_limit::int
    FROM cpc_ai_usage_daily
    WHERE company_id = ${companyId}::uuid AND usage_date = CURRENT_DATE
    LIMIT 1
  `);
  const used = rows[0]?.call_count ?? 0;
  const limit = rows[0]?.daily_call_limit ?? DEFAULT_DAILY_AI_LIMIT;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

function evaluateBayesianDominance(
  bestHits: number,
  totalHits: number,
  overrideCount = 0,
): { dominance: string; score: number; isHighConfidence: boolean } {
  if (totalHits <= 0 || bestHits <= 0) {
    return { dominance: "0.0000", score: 0, isHighConfidence: false };
  }
  const effectiveDenom = D(totalHits).plus(D(overrideCount));
  const domDec = D(bestHits).div(effectiveDenom);
  // Weak uniform Beta(1,1) smoothing for confidence score
  const smoothedDec = D(bestHits).plus("0.5").div(effectiveDenom.plus("1"));
  const capped = smoothedDec.gt("0.97") ? D("0.97") : smoothedDec;
  return {
    dominance: formatFixed(domDec, 4),
    score: capped.toNumber(),
    isHighConfidence: bestHits >= 2 && domDec.gte("0.75"),
  };
}

interface StockGroupNode {
  id: string;
  name: string;
  parentId: string | null;
  alias: string | null;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
  cogsAccountId: string | null;
  defaultHsnSac: string | null;
  defaultGstRate: string | null;
  defaultGstTaxability: string | null;
}

function walkStockGroupHierarchy(
  startGroupId: string | null,
  groupsById: Map<string, StockGroupNode>,
): StockGroupNode[] {
  const chain: StockGroupNode[] = [];
  const visited = new Set<string>();
  let curId = startGroupId;
  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const node = groupsById.get(curId);
    if (!node) break;
    chain.push(node);
    curId = node.parentId;
  }
  return chain;
}

const batchAiLineSchema = z.object({
  lineKey: z.string(),
  costCentreId: z.string().nullable().optional(),
  profitCentreId: z.string().nullable().optional(),
  ledgerId: z.string().nullable().optional(),
  recommendedCostCentreNa: z.boolean().optional().default(false),
  confidence: z.number().min(0).max(1).optional().default(0.76),
  reason: z
    .string()
    .min(1)
    .max(160)
    .optional()
    .default("Matched via Gemini 4 Hydrogen"),
});

const batchAiResponseSchema = z.array(batchAiLineSchema);

/**
 * 4-Tier Contextual Suggestion Engine supporting both single-line and
 * batched multi-line voucher suggestions (at most 1 Gemini call per voucher).
 */
export async function suggestBundleForLines(
  scope: ReportScope,
  rawInput: SuggestBundleLinesInput,
  customClient?: Sql,
): Promise<{
  enabled: boolean;
  lines: SmartLineBundleResult[];
  aiUsed: boolean;
}> {
  const input = suggestBundleLinesInputSchema.parse(rawInput);
  const client = customClient ?? pgClient;

  const preResolved = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const caps = await getCpcSchemaCapsInTx(tx);
      const settings = await getCpcSettingsInTx(tx, scope.companyId);
      const isSales = isSalesFlowId(input.flowId);
      const isPurchase = isPurchaseFlowId(input.flowId);
      const postingSide: "cost" | "revenue" | "neutral" = isSales
        ? "revenue"
        : isPurchase
          ? "cost"
          : "neutral";

      const [
        ccRows,
        pcRows,
        ccAccess,
        pcAccess,
        groupRows,
        sgRows,
        gdRows,
        tplRows,
        masterSchemaVersion,
      ] = await Promise.all([
        tx.execute<{
          id: string;
          name: string;
          code: string | null;
          type: string;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          default_profit_centre_id: string | null;
          lifecycle_state: string;
          lock_actual_primary_costs: boolean;
          lock_actual_revenues: boolean;
        }>(sql`
          SELECT id::text, name, code, type, status,
            valid_from::text, valid_to::text, default_profit_centre_id::text,
            ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
            ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
            ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues
          FROM cost_centre
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY sort_order ASC, name ASC
        `),
        tx.execute<{
          id: string;
          name: string;
          code: string;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          is_system: boolean;
          godown_id: string | null;
          lifecycle_state: string;
          lock_actual_primary_costs: boolean;
          lock_actual_revenues: boolean;
        }>(sql`
          SELECT id::text, name, code, status,
            valid_from::text, valid_to::text, is_system, godown_id::text,
            ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
            ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
            ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues
          FROM profit_centre
          WHERE company_id = ${scope.companyId}::uuid
            AND is_system = false
          ORDER BY sort_order ASC, name ASC
        `),
        getUserAllowedCentreScope(
          tx,
          scope.companyId,
          scope.userId,
          "cost_centre",
          "post",
        ),
        getUserAllowedCentreScope(
          tx,
          scope.companyId,
          scope.userId,
          "profit_centre",
          "post",
        ),
        tx.execute<{
          id: string;
          name: string;
          parent_id: string | null;
          nature: string;
          reserved_key: string | null;
          cost_centre_mode: string;
          profit_centre_mode: string;
          cc_applicability: string | null;
          pc_applicability: string | null;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, parent_id::text, nature, reserved_key,
            cost_centre_mode, profit_centre_mode,
            ${caps.accountGroupApplicability ? sql`cc_applicability` : sql`NULL`} AS cc_applicability,
            ${caps.accountGroupApplicability ? sql`pc_applicability` : sql`NULL`} AS pc_applicability,
            default_cost_centre_id::text, default_profit_centre_id::text
          FROM account_group
          WHERE company_id = ${scope.companyId}::uuid
        `),
        tx.execute<{
          id: string;
          name: string;
          parent_id: string | null;
          alias: string | null;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
          cogs_account_id: string | null;
          default_hsn_sac: string | null;
          default_gst_rate: string | null;
          default_gst_taxability: string | null;
        }>(sql`
          SELECT id::text, name, parent_id::text, alias,
            default_cost_centre_id::text, default_profit_centre_id::text,
            cogs_account_id::text, default_hsn_sac,
            default_gst_rate::text, default_gst_taxability
          FROM stock_group
          WHERE company_id = ${scope.companyId}::uuid AND is_active = true
        `),
        tx.execute<{
          id: string;
          name: string;
          code: string | null;
          city: string | null;
          state_code: string | null;
          is_default: boolean;
          allow_direct_stock: boolean;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, code, city, state_code, is_default, allow_direct_stock,
            default_cost_centre_id::text, default_profit_centre_id::text
          FROM godown
          WHERE company_id = ${scope.companyId}::uuid
            AND is_active = true
            AND allow_direct_stock = true
          ORDER BY is_default DESC, name ASC
        `),
        tx.execute<{
          id: string;
          name: string;
          cost_category_id: string | null;
          rows: Array<{
            costCentreId: string;
            costCentreName?: string;
            percent: string;
          }>;
        }>(sql`
          SELECT id::text, name, cost_category_id::text, rows
          FROM allocation_template
          WHERE company_id = ${scope.companyId}::uuid AND is_active = true
          ORDER BY name ASC
        `),
        computeMasterSchemaVersionInTx(tx, scope.companyId),
      ]);

      const selectableCcs: SelectableCentreDetail[] = ccRows
        .map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          type: c.type,
          status: c.status,
          validFrom: c.valid_from,
          validTo: c.valid_to,
          isSystem: false,
          defaultProfitCentreId: c.default_profit_centre_id,
          godownId: null,
          lifecycleState: c.lifecycle_state,
          lockActualPrimaryCosts: Boolean(c.lock_actual_primary_costs),
          lockActualRevenues: Boolean(c.lock_actual_revenues),
        }))
        .filter(
          (c) =>
            (!ccAccess.restricted || ccAccess.allowedIds.has(c.id)) &&
            isCentreAllowedForSuggestion(c, input.postingDate, postingSide),
        );

      // Sales flows NEVER suggest demand-gen Marketing cost centres
      const flowFilteredCcs = isSales
        ? selectableCcs.filter((c) => !MARKETING_DEMAND_GEN_CC_RE.test(c.name))
        : selectableCcs;

      const selectablePcs: SelectableCentreDetail[] = pcRows
        .map((p) => ({
          id: p.id,
          name: p.name,
          code: p.code,
          type: "profit_centre",
          status: p.status,
          validFrom: p.valid_from,
          validTo: p.valid_to,
          isSystem: p.is_system,
          defaultProfitCentreId: null,
          godownId: p.godown_id,
          lifecycleState: p.lifecycle_state,
          lockActualPrimaryCosts: Boolean(p.lock_actual_primary_costs),
          lockActualRevenues: Boolean(p.lock_actual_revenues),
        }))
        .filter(
          (p) =>
            (!pcAccess.restricted || pcAccess.allowedIds.has(p.id)) &&
            isCentreAllowedForSuggestion(p, input.postingDate, postingSide),
        );

      const ccById = new Map(flowFilteredCcs.map((c) => [c.id, c]));
      const pcById = new Map(selectablePcs.map((p) => [p.id, p]));
      const sgById = new Map<string, StockGroupNode>(
        sgRows.map((g) => [
          g.id,
          {
            id: g.id,
            name: g.name,
            parentId: g.parent_id,
            alias: g.alias,
            defaultCostCentreId: g.default_cost_centre_id,
            defaultProfitCentreId: g.default_profit_centre_id,
            cogsAccountId: g.cogs_account_id,
            defaultHsnSac: g.default_hsn_sac,
            defaultGstRate: g.default_gst_rate,
            defaultGstTaxability: g.default_gst_taxability,
          },
        ]),
      );
      const gdById = new Map(gdRows.map((g) => [g.id, g]));
      const groupMap = new Map<string, AccountGroupAnalysisNode>(
        groupRows.map((g) => [
          g.id,
          {
            id: g.id,
            name: g.name,
            parentId: g.parent_id,
            nature: g.nature,
            reservedKey: g.reserved_key,
            costCentreMode: g.cost_centre_mode as AnalysisMode,
            profitCentreMode: g.profit_centre_mode as AnalysisMode,
            ccApplicability: g.cc_applicability,
            pcApplicability: g.pc_applicability,
            defaultCostCentreId: g.default_cost_centre_id,
            defaultProfitCentreId: g.default_profit_centre_id,
          },
        ]),
      );

      // Load operating P&L ledgers + referenced party/accounts
      const accountRows = await tx.execute<{
        id: string;
        name: string;
        code: string | null;
        account_group_id: string;
        nature: string;
        is_party: boolean;
        is_system: boolean;
        state_code: string | null;
        credit_period_days: number | null;
        cost_centre_mode_override: string | null;
        profit_centre_mode_override: string | null;
        cc_applicability_override: string | null;
        pc_applicability_override: string | null;
        default_cost_centre_id: string | null;
        default_profit_centre_id: string | null;
      }>(sql`
        SELECT a.id::text, a.name, a.code, a.account_group_id::text, g.nature,
          a.is_party, a.is_system, a.state_code, a.credit_period_days::int,
          a.cost_centre_mode_override, a.profit_centre_mode_override,
          ${caps.accountGroupApplicability ? sql`a.cc_applicability_override` : sql`NULL`} AS cc_applicability_override,
          ${caps.accountGroupApplicability ? sql`a.pc_applicability_override` : sql`NULL`} AS pc_applicability_override,
          a.default_cost_centre_id::text, a.default_profit_centre_id::text
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.is_archived = false
          AND (
            g.nature IN ('income', 'expense')
            ${input.partyAccountId ? sql`OR a.id = ${input.partyAccountId}::uuid` : sql``}
          )
        ORDER BY a.name ASC
      `);
      const acctById = new Map(accountRows.map((a) => [a.id, a]));
      const operatingLedgers = accountRows.filter(
        (a) =>
          !a.is_party &&
          !a.is_system &&
          (a.nature === "income" || a.nature === "expense"),
      );

      // Load stock items referenced by lines
      const itemIds = Array.from(
        new Set(
          input.lines
            .map((l) => l.stockItemId)
            .filter((x): x is string => Boolean(x)),
        ),
      );
      const itemById = new Map<
        string,
        {
          id: string;
          name: string;
          itemType: string;
          stockGroupId: string | null;
          defaultGodownId: string | null;
          defaultCostCentreId: string | null;
          defaultProfitCentreId: string | null;
          incomeAccountId: string | null;
          expenseAccountId: string | null;
          cogsAccountId: string | null;
        }
      >();
      const itemStockByGodown = new Map<string, string>(); // itemId -> top available godownId

      if (itemIds.length > 0) {
        const itemSql = sql.join(
          itemIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        );
        const [itemRows, stockBalanceRows] = await Promise.all([
          tx.execute<{
            id: string;
            name: string;
            item_type: string;
            stock_group_id: string | null;
            default_godown_id: string | null;
            default_cost_centre_id: string | null;
            default_profit_centre_id: string | null;
            income_account_id: string | null;
            expense_account_id: string | null;
            cogs_account_id: string | null;
          }>(sql`
            SELECT id::text, name, item_type, stock_group_id::text,
              default_godown_id::text, default_cost_centre_id::text,
              default_profit_centre_id::text, income_account_id::text,
              expense_account_id::text, cogs_account_id::text
            FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND id IN (${itemSql})
          `),
          tx.execute<{
            stock_item_id: string;
            godown_id: string;
            net_qty: string;
          }>(sql`
            SELECT q.stock_item_id::text, q.godown_id::text, SUM(q.qty)::text AS net_qty
            FROM (
              SELECT so.stock_item_id, so.godown_id, so.quantity::numeric AS qty
              FROM stock_opening so
              WHERE so.company_id = ${scope.companyId}::uuid
                AND so.stock_item_id IN (${itemSql})
                AND so.godown_id IS NOT NULL
              UNION ALL
              SELECT vsl.stock_item_id, vsl.godown_id,
                CASE WHEN COALESCE(vsl.is_deemed_positive, false)
                  THEN vsl.quantity::numeric
                  ELSE -vsl.quantity::numeric
                END AS qty
              FROM voucher_stock_line vsl
              JOIN voucher v ON v.id = vsl.voucher_id AND v.company_id = vsl.company_id
              WHERE vsl.company_id = ${scope.companyId}::uuid
                AND vsl.stock_item_id IN (${itemSql})
                AND vsl.godown_id IS NOT NULL
                AND v.status = 'posted'
                AND v.is_cancelled = false
            ) q
            GROUP BY q.stock_item_id, q.godown_id
            HAVING SUM(q.qty) > 0
            ORDER BY SUM(q.qty) DESC
          `),
        ]);
        for (const r of itemRows) {
          itemById.set(r.id, {
            id: r.id,
            name: r.name,
            itemType: r.item_type,
            stockGroupId: r.stock_group_id,
            defaultGodownId: r.default_godown_id,
            defaultCostCentreId: r.default_cost_centre_id,
            defaultProfitCentreId: r.default_profit_centre_id,
            incomeAccountId: r.income_account_id,
            expenseAccountId: r.expense_account_id,
            cogsAccountId: r.cogs_account_id,
          });
        }
        for (const b of stockBalanceRows) {
          if (
            !itemStockByGodown.has(b.stock_item_id) &&
            gdById.has(b.godown_id)
          ) {
            itemStockByGodown.set(b.stock_item_id, b.godown_id);
          }
        }
      }

      // Active cpc_rule substitutions (Tier 0) & learned cpc_derivation_rule (Tier 0)
      const [cpcRules, learnedRules] = await Promise.all([
        caps.hasRuleTable
          ? tx.execute<{
              id: string;
              name: string;
              conditions_json: Array<{
                field: string;
                op: string;
                value: unknown;
              }>;
              actions_json: {
                setCostCentreId?: string | null;
                setProfitCentreId?: string | null;
              };
            }>(sql`
              SELECT id::text, name, conditions_json, actions_json
              FROM cpc_rule
              WHERE company_id = ${scope.companyId}::uuid
                AND rule_kind = 'substitution'
                AND is_active = true
              ORDER BY priority ASC, created_at ASC
            `)
          : Promise.resolve([]),
        caps.hasDerivationRuleTable
          ? tx.execute<{
              id: string;
              rule_name: string;
              voucher_type: string | null;
              account_id: string | null;
              party_account_id: string | null;
              stock_item_id: string | null;
              stock_group_id: string | null;
              cost_centre_id: string | null;
              profit_centre_id: string | null;
              priority: number;
            }>(sql`
              SELECT id::text, rule_name, voucher_type, account_id::text,
                party_account_id::text, stock_item_id::text, stock_group_id::text,
                cost_centre_id::text, profit_centre_id::text, priority::int
              FROM cpc_derivation_rule
              WHERE company_id = ${scope.companyId}::uuid
                AND is_active = true
                AND (voucher_type IS NULL OR voucher_type = ${input.flowId})
              ORDER BY priority ASC, hit_count DESC
              LIMIT 100
            `)
          : Promise.resolve([]),
      ]);

      // Tier 1: Behavior patterns + recent voucher co-occurrence + payment terms history
      const behaviorRows = caps.hasBehaviorPatternTable
        ? await tx.execute<{
            voucher_type: string;
            party_account_id: string | null;
            account_id: string | null;
            stock_group_id: string | null;
            keyword_token: string;
            suggested_field: string;
            suggested_target_id: string;
            suggested_label: string;
            hit_count: number;
            override_count: number;
          }>(sql`
            SELECT voucher_type, party_account_id::text, account_id::text,
              stock_group_id::text, keyword_token, suggested_field,
              suggested_target_id, suggested_label, hit_count::int, override_count::int
            FROM cpc_behavior_pattern
            WHERE company_id = ${scope.companyId}::uuid
              AND entity_scope = 'voucher_line'
              AND voucher_type IN (${input.flowId.toLowerCase()}, '*')
            ORDER BY hit_count DESC, last_used_at DESC
            LIMIT 250
          `)
        : [];

      const lineAccountIds = Array.from(
        new Set(
          input.lines
            .map((l) => l.accountId)
            .filter((x): x is string => Boolean(x)),
        ),
      );
      const recentPostedRows =
        input.partyAccountId || lineAccountIds.length > 0
          ? await tx.execute<{
              account_id: string;
              cc_id: string | null;
              pc_id: string | null;
              matches_party: boolean;
            }>(sql`
              SELECT
                vl.account_id::text,
                (
                  SELECT cca.cost_centre_id::text
                  FROM cost_centre_allocation cca
                  WHERE cca.company_id = vl.company_id
                    AND cca.voucher_line_id = vl.id
                    AND cca.superseded_by IS NULL
                    AND cca.cost_centre_id IS NOT NULL
                  ORDER BY cca.amount_paise DESC
                  LIMIT 1
                ) AS cc_id,
                CASE WHEN pc.is_system = false THEN vl.profit_centre_id::text ELSE NULL END AS pc_id,
                ${
                  input.partyAccountId
                    ? sql`EXISTS (
                        SELECT 1 FROM voucher_line pl
                        WHERE pl.company_id = v.company_id
                          AND pl.voucher_id = v.id
                          AND pl.account_id = ${input.partyAccountId}::uuid
                      )`
                    : sql`false`
                } AS matches_party
              FROM voucher_line vl
              JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
              JOIN account a ON a.id = vl.account_id
              JOIN account_group g ON g.id = a.account_group_id
              LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id
              WHERE vl.company_id = ${scope.companyId}::uuid
                AND v.status = 'posted'
                AND v.is_cancelled = false
                AND g.nature IN ('income', 'expense')
                AND vl.is_party = false
                AND v.date >= (${input.postingDate}::date - INTERVAL '12 months')
                AND v.date <= ${input.postingDate}::date
              ORDER BY v.date DESC
              LIMIT 250
            `)
          : [];

      let partyHistCreditDays: {
        days: number;
        cnt: number;
        total: number;
      } | null = null;
      const partyMeta = input.partyAccountId
        ? acctById.get(input.partyAccountId)
        : undefined;
      if (
        input.partyAccountId &&
        (!partyMeta?.credit_period_days || partyMeta.credit_period_days <= 0)
      ) {
        const termRows = await tx.execute<{ credit_days: number }>(sql`
          SELECT COALESCE(
            v.credit_days,
            CASE WHEN v.due_date IS NOT NULL THEN (v.due_date - v.date) ELSE NULL END
          )::int AS credit_days
          FROM voucher v
          JOIN voucher_line pl ON pl.voucher_id = v.id AND pl.company_id = v.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND pl.account_id = ${input.partyAccountId}::uuid
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND (v.credit_days IS NOT NULL OR v.due_date IS NOT NULL)
          ORDER BY v.date DESC
          LIMIT 15
        `);
        const validDays = termRows
          .map((r) => r.credit_days)
          .filter((d) => typeof d === "number" && d >= 0 && d <= 365);
        if (validDays.length >= 2) {
          const freq = new Map<number, number>();
          for (const d of validDays) freq.set(d, (freq.get(d) ?? 0) + 1);
          let bestD = 0;
          let bestC = 0;
          for (const [d, c] of freq.entries()) {
            if (c > bestC) {
              bestD = d;
              bestC = c;
            }
          }
          partyHistCreditDays = {
            days: bestD,
            cnt: bestC,
            total: validDays.length,
          };
        }
      }

      // Evaluate each line through Tiers 0 -> 1 -> 2
      const lineStates: Array<{
        lineKey: string;
        lineInput: (typeof input.lines)[number];
        signatureHash: string;
        sanitizedLedger: string;
        sanitizedItem: string;
        sanitizedDesc: string;
        accountGroupNature: string;
        needsAiCc: boolean;
        needsAiPc: boolean;
        needsAiLedger: boolean;
        result: SmartLineBundleResult;
      }> = [];

      // Preload Tier 2 cache hits in one query if table exists
      const computedHashes: string[] = [];
      const lineMetaList = input.lines.map((line, idx) => {
        const lineKey = line.lineKey || `line-${idx}`;
        const item = line.stockItemId
          ? itemById.get(line.stockItemId)
          : undefined;
        const ledger = line.accountId
          ? acctById.get(line.accountId)
          : undefined;
        const sgChain = walkStockGroupHierarchy(
          item?.stockGroupId ?? null,
          sgById,
        );
        const keywords = extractSanitizedKeywords(line.description);
        const sigHash = computeSanitizedSuggestionHash({
          companyId: scope.companyId,
          entityScope: "voucher_line",
          flowId: input.flowId,
          accountGroupNature:
            ledger?.nature ?? (isSales ? "income" : "expense"),
          accountCodeOrNormalizedName: ledger?.code || ledger?.name || "",
          stockGroupOrNormalizedKeywords:
            sgChain[0]?.name || keywords.join(" "),
          masterSchemaVersion,
        });
        computedHashes.push(sigHash);
        return { lineKey, line, item, ledger, sgChain, keywords, sigHash };
      });

      const cacheMap = new Map<
        string,
        {
          ccId: string | null;
          pcId: string | null;
          recommendedNa: boolean;
          confidence: string;
          rationale: string;
          payload: Record<string, unknown>;
        }
      >();
      if (caps.hasAiCacheTable && computedHashes.length > 0) {
        const hashSql = sql.join(
          computedHashes.map((h) => sql`${h}`),
          sql`, `,
        );
        const cacheRows = await tx.execute<{
          signature_hash: string;
          suggested_cost_centre_id: string | null;
          suggested_profit_centre_id: string | null;
          recommended_cost_centre_na: boolean;
          confidence: string;
          rationale: string;
          master_schema_version: string | null;
          payload_json: Record<string, unknown>;
        }>(sql`
          SELECT signature_hash, suggested_cost_centre_id::text,
            suggested_profit_centre_id::text, recommended_cost_centre_na,
            confidence::text, rationale,
            ${caps.aiCacheSchemaVersionCol ? sql`master_schema_version` : sql`NULL`} AS master_schema_version,
            payload_json
          FROM cpc_ai_rule_cache
          WHERE company_id = ${scope.companyId}::uuid
            AND signature_hash IN (${hashSql})
            AND expires_at > now()
        `);
        for (const r of cacheRows) {
          if (
            caps.aiCacheSchemaVersionCol &&
            r.master_schema_version &&
            r.master_schema_version !== masterSchemaVersion
          ) {
            continue;
          }
          cacheMap.set(r.signature_hash, {
            ccId: r.suggested_cost_centre_id,
            pcId: r.suggested_profit_centre_id,
            recommendedNa: Boolean(r.recommended_cost_centre_na),
            confidence: r.confidence,
            rationale: r.rationale,
            payload: r.payload_json ?? {},
          });
        }
      }

      for (const meta of lineMetaList) {
        const { lineKey, line, item, ledger, sgChain, keywords, sigHash } =
          meta;
        const ledgerEff = ledger
          ? resolveEffectiveAnalysisMode(
              {
                accountId: ledger.id,
                accountName: ledger.name,
                accountGroupId: ledger.account_group_id,
                nature: ledger.nature,
                isParty: ledger.is_party,
                isSystem: ledger.is_system,
                costCentreModeOverride:
                  (ledger.cost_centre_mode_override as AnalysisMode | null) ??
                  null,
                profitCentreModeOverride:
                  (ledger.profit_centre_mode_override as AnalysisMode | null) ??
                  null,
                ccApplicabilityOverride: ledger.cc_applicability_override,
                pcApplicabilityOverride: ledger.pc_applicability_override,
                defaultCostCentreId: ledger.default_cost_centre_id,
                defaultProfitCentreId: ledger.default_profit_centre_id,
              },
              groupMap,
            )
          : null;

        let tier: SuggestionTier = 0;
        const ccCandidates: SmartDimensionSuggestion[] = [];
        const pcCandidates: SmartDimensionSuggestion[] = [];
        let costCentre: SmartDimensionSuggestion | null = null;
        let profitCentre: SmartDimensionSuggestion | null = null;
        let recommendedCostCentreNa = false;
        let naReason: string | null = null;
        let sharedOverheadNote: string | null = null;
        let suggestedSplitTemplate: SplitTemplateSuggestion | null = null;
        let suggestedLedger: LedgerSuggestion | null = null;
        let suggestedGodown: GodownSuggestion | null = null;
        let suggestedPaymentTerms: PaymentTermsSuggestion | null = null;
        const warnings: SmartMistakeWarning[] = [];
        let canSaveAsRule = false;
        let aiUsed = false;

        const pushCcCandidate = (cand: SmartDimensionSuggestion) => {
          if (recommendedCostCentreNa || !settings.trackCostCentres) return;
          if (ccCandidates.some((c) => c.id === cand.id)) return;
          if (ccCandidates.length >= 2) return;
          if (ccCandidates.length === 0 && cand.tier > tier) {
            tier = cand.tier;
          }
          ccCandidates.push(cand);
          costCentre = ccCandidates[0] ?? null;
        };

        const pushPcCandidate = (cand: SmartDimensionSuggestion) => {
          if (!settings.trackProfitCentres) return;
          if (pcCandidates.some((p) => p.id === cand.id)) return;
          if (pcCandidates.length >= 2) return;
          if (pcCandidates.length === 0 && cand.tier > tier) {
            tier = cand.tier;
          }
          pcCandidates.push(cand);
          profitCentre = pcCandidates[0] ?? null;
        };

        // --- GODOWN RESOLUTION (Tier 0 -> Tier 1) ---
        const effectiveGodownId = line.godownId ?? input.godownId ?? null;
        if (item?.defaultGodownId && gdById.has(item.defaultGodownId)) {
          const g = gdById.get(item.defaultGodownId)!;
          suggestedGodown = {
            id: g.id,
            name: g.name,
            code: g.code,
            confidence: 0.96,
            confidenceLabel: formatSemanticConfidenceLabel("rule", 0.96),
            reason: `Default godown for "${item.name}"`,
            source: "rule",
            tier: 0,
          };
        } else if (item && itemStockByGodown.has(item.id)) {
          const gId = itemStockByGodown.get(item.id)!;
          const g = gdById.get(gId)!;
          suggestedGodown = {
            id: g.id,
            name: g.name,
            code: g.code,
            confidence: 0.91,
            confidenceLabel: formatSemanticConfidenceLabel("rule", 0.91),
            reason: `Active stock available in ${g.name}`,
            source: "rule",
            tier: 0,
          };
        } else if (effectiveGodownId && gdById.has(effectiveGodownId)) {
          const g = gdById.get(effectiveGodownId)!;
          suggestedGodown = {
            id: g.id,
            name: g.name,
            code: g.code,
            confidence: 0.89,
            confidenceLabel: formatSemanticConfidenceLabel("rule", 0.89),
            reason: "Matches document header godown",
            source: "rule",
            tier: 0,
          };
        } else if (partyMeta?.state_code) {
          const stateGd = gdRows.find(
            (g) => g.state_code === partyMeta.state_code,
          );
          if (stateGd) {
            suggestedGodown = {
              id: stateGd.id,
              name: stateGd.name,
              code: stateGd.code,
              confidence: 0.84,
              confidenceLabel: formatSemanticConfidenceLabel("rule", 0.84),
              reason: `Matches party state (${partyMeta.state_code})`,
              source: "rule",
              tier: 0,
            };
          }
        }
        if (!suggestedGodown) {
          const gdBeh = behaviorRows.find(
            (b) =>
              b.suggested_field === "godown" &&
              (!input.partyAccountId ||
                b.party_account_id === input.partyAccountId) &&
              gdById.has(b.suggested_target_id),
          );
          if (gdBeh) {
            const bay = evaluateBayesianDominance(
              gdBeh.hit_count,
              gdBeh.hit_count,
              gdBeh.override_count,
            );
            if (bay.isHighConfidence) {
              const g = gdById.get(gdBeh.suggested_target_id)!;
              suggestedGodown = {
                id: g.id,
                name: g.name,
                code: g.code,
                confidence: bay.score,
                confidenceLabel: formatSemanticConfidenceLabel(
                  "history",
                  bay.score,
                  gdBeh.hit_count,
                ),
                reason: `Used ${gdBeh.hit_count}x in prior transactions`,
                source: "history",
                tier: 1,
              };
            }
          }
        }
        if (!suggestedGodown && gdRows.length > 0) {
          const defGd =
            gdRows.find((g) => g.is_default) ??
            (gdRows.length === 1 ? gdRows[0] : undefined);
          if (defGd) {
            suggestedGodown = {
              id: defGd.id,
              name: defGd.name,
              code: defGd.code,
              confidence: 0.78,
              confidenceLabel: formatSemanticConfidenceLabel("rule", 0.78),
              reason:
                gdRows.length === 1
                  ? "Only active godown"
                  : "Primary default godown",
              source: "rule",
              tier: 0,
            };
          }
        }

        // --- PAYMENT TERMS RESOLUTION (Tier 0 -> Tier 1) ---
        if (partyMeta?.credit_period_days && partyMeta.credit_period_days > 0) {
          suggestedPaymentTerms = {
            creditDays: partyMeta.credit_period_days,
            dueDate: addDaysIso(
              input.postingDate,
              partyMeta.credit_period_days,
            ),
            confidence: 0.96,
            confidenceLabel: formatSemanticConfidenceLabel("rule", 0.96),
            reason: `Party master credit period (${partyMeta.credit_period_days} days)`,
            source: "rule",
            tier: 0,
          };
        } else if (partyHistCreditDays) {
          const bay = evaluateBayesianDominance(
            partyHistCreditDays.cnt,
            partyHistCreditDays.total,
          );
          if (bay.score >= 0.65) {
            suggestedPaymentTerms = {
              creditDays: partyHistCreditDays.days,
              dueDate: addDaysIso(input.postingDate, partyHistCreditDays.days),
              confidence: bay.score,
              confidenceLabel: formatSemanticConfidenceLabel(
                "history",
                bay.score,
                partyHistCreditDays.cnt,
              ),
              reason: `Recent bills used ${partyHistCreditDays.days}-day credit`,
              source: "history",
              tier: 1,
            };
          }
        }

        // --- LEDGER SUGGESTION (Tier 0 -> Tier 1) ---
        if (!line.accountId) {
          const itemAcctId = isSales
            ? item?.incomeAccountId
            : (item?.expenseAccountId ?? item?.cogsAccountId);
          const itemAcct = itemAcctId ? acctById.get(itemAcctId) : undefined;
          if (itemAcct && !itemAcct.is_party && !itemAcct.is_system) {
            suggestedLedger = {
              id: itemAcct.id,
              name: itemAcct.name,
              code: itemAcct.code,
              nature: itemAcct.nature,
              confidence: 0.96,
              confidenceLabel: formatSemanticConfidenceLabel("rule", 0.96),
              reason: isSales
                ? "Item default income ledger"
                : "Item default expense/COGS ledger",
              source: "rule",
              tier: 0,
            };
          }
          if (!suggestedLedger && keywords.length > 0) {
            const targetNature = isSales ? "income" : "expense";
            const candidates = operatingLedgers.filter(
              (a) => a.nature === targetNature,
            );
            const descStr = redactForAiPrompt(line.description);
            for (const rule of LEDGER_KEYWORD_RULES) {
              if (!rule.pattern.test(descStr)) continue;
              const hit = candidates.find((a) => {
                const lower = a.name.toLowerCase();
                return rule.tokens.some((tok) => lower.includes(tok));
              });
              if (hit) {
                suggestedLedger = {
                  id: hit.id,
                  name: hit.name,
                  code: hit.code,
                  nature: hit.nature,
                  confidence: 0.88,
                  confidenceLabel: formatSemanticConfidenceLabel("rule", 0.88),
                  reason: rule.reason,
                  source: "rule",
                  tier: 0,
                };
                break;
              }
            }
          }
          if (!suggestedLedger && input.partyAccountId) {
            const ledgerBeh = behaviorRows.find(
              (b) =>
                b.suggested_field === "ledger" &&
                b.party_account_id === input.partyAccountId,
            );
            const behAcct = ledgerBeh
              ? acctById.get(ledgerBeh.suggested_target_id)
              : undefined;
            if (
              ledgerBeh &&
              behAcct &&
              !behAcct.is_party &&
              !behAcct.is_system
            ) {
              const bay = evaluateBayesianDominance(
                ledgerBeh.hit_count,
                ledgerBeh.hit_count,
                ledgerBeh.override_count,
              );
              if (bay.isHighConfidence) {
                suggestedLedger = {
                  id: behAcct.id,
                  name: behAcct.name,
                  code: behAcct.code,
                  nature: behAcct.nature,
                  confidence: bay.score,
                  confidenceLabel: formatSemanticConfidenceLabel(
                    "history",
                    bay.score,
                    ledgerBeh.hit_count,
                  ),
                  reason: "Vendor ledger pattern",
                  source: "history",
                  tier: 1,
                };
              }
            }
          }
        }

        // --- EFFECTIVE LEDGER & SHARED OVERHEAD ---
        const effectiveLedger =
          ledger ??
          (suggestedLedger ? acctById.get(suggestedLedger.id) : undefined);
        const effectiveLedgerEff =
          effectiveLedger && effectiveLedger.id !== ledger?.id
            ? resolveEffectiveAnalysisMode(
                {
                  accountId: effectiveLedger.id,
                  accountName: effectiveLedger.name,
                  accountGroupId: effectiveLedger.account_group_id,
                  nature: effectiveLedger.nature,
                  isParty: effectiveLedger.is_party,
                  isSystem: effectiveLedger.is_system,
                  costCentreModeOverride:
                    (effectiveLedger.cost_centre_mode_override as AnalysisMode | null) ??
                    null,
                  profitCentreModeOverride:
                    (effectiveLedger.profit_centre_mode_override as AnalysisMode | null) ??
                    null,
                  ccApplicabilityOverride:
                    effectiveLedger.cc_applicability_override,
                  pcApplicabilityOverride:
                    effectiveLedger.pc_applicability_override,
                  defaultCostCentreId: effectiveLedger.default_cost_centre_id,
                  defaultProfitCentreId:
                    effectiveLedger.default_profit_centre_id,
                },
                groupMap,
              )
            : ledgerEff;

        const ledgerOrDesc = `${effectiveLedger?.name ?? ""} ${line.description ?? ""}`;
        if (
          SHARED_OVERHEAD_RE.test(ledgerOrDesc) &&
          (!effectiveLedger || effectiveLedger.nature === "expense")
        ) {
          sharedOverheadNote =
            "General overhead (e.g. HQ Rent / Staff Salary) — assign to a Shared/HO Profit Centre or distribute via Period-End Allocation Cycle.";
        }

        // --- SPLIT TEMPLATE MATCHING (Tier 0 -> Tier 1) ---
        const validTemplates = tplRows.filter(
          (t) =>
            Array.isArray(t.rows) &&
            t.rows.length > 0 &&
            t.rows.every((r) => ccById.has(r.costCentreId)),
        );
        if (validTemplates.length > 0) {
          const tplBeh = behaviorRows.find(
            (b) =>
              b.suggested_field === "split_template" &&
              (!effectiveLedger?.id || b.account_id === effectiveLedger.id) &&
              (!input.partyAccountId ||
                b.party_account_id === input.partyAccountId),
          );
          const behTpl = tplBeh
            ? validTemplates.find((t) => t.id === tplBeh.suggested_target_id)
            : undefined;
          if (tplBeh && behTpl) {
            const bay = evaluateBayesianDominance(
              tplBeh.hit_count,
              tplBeh.hit_count,
              tplBeh.override_count,
            );
            if (bay.isHighConfidence) {
              suggestedSplitTemplate = {
                id: behTpl.id,
                name: behTpl.name,
                costCategoryId: behTpl.cost_category_id,
                rows: behTpl.rows,
                confidence: bay.score,
                confidenceLabel: formatSemanticConfidenceLabel(
                  "history",
                  bay.score,
                  tplBeh.hit_count,
                ),
                reason: `Split template "${behTpl.name}" used previously`,
                tier: 1,
              };
            }
          }
          if (
            !suggestedSplitTemplate &&
            (keywords.length > 0 || effectiveLedger?.name)
          ) {
            const ledgerTokens = extractSanitizedKeywords(
              effectiveLedger?.name,
            );
            const allTokens = new Set([...keywords, ...ledgerTokens]);
            for (const tpl of validTemplates) {
              const tplTokens = extractSanitizedKeywords(tpl.name);
              const overlap = tplTokens.filter((t) => allTokens.has(t));
              if (overlap.length > 0) {
                suggestedSplitTemplate = {
                  id: tpl.id,
                  name: tpl.name,
                  costCategoryId: tpl.cost_category_id,
                  rows: tpl.rows,
                  confidence: 0.88,
                  confidenceLabel: formatSemanticConfidenceLabel("rule", 0.88),
                  reason: `Matches split template "${tpl.name}"`,
                  tier: 0,
                };
                break;
              }
            }
          }
        }

        if (!settings.effectiveEnabled) {
          lineStates.push({
            lineKey,
            lineInput: line,
            signatureHash: sigHash,
            sanitizedLedger: redactForAiPrompt(effectiveLedger?.name),
            sanitizedItem: redactForAiPrompt(item?.name),
            sanitizedDesc: redactForAiPrompt(line.description),
            accountGroupNature:
              effectiveLedger?.nature ?? (isSales ? "income" : "expense"),
            needsAiCc: false,
            needsAiPc: false,
            needsAiLedger: !line.accountId && !suggestedLedger,
            result: {
              lineKey,
              enabled: false,
              tier,
              costCentre: null,
              profitCentre: null,
              costCentreCandidates: [],
              profitCentreCandidates: [],
              recommendedCostCentreNa: false,
              naReason: null,
              sharedOverheadNote,
              suggestedSplitTemplate,
              suggestedLedger,
              suggestedGodown,
              suggestedPaymentTerms,
              warnings: [],
              canSaveAsRule: false,
              aiUsed: false,
            },
          });
          continue;
        }

        // --- TIER 0 COST CENTRE & PROFIT CENTRE RESOLUTION ---
        const tryCc = (
          id: string | null | undefined,
          confidence: number,
          reason: string,
          source: "rule" | "history",
          hitTier: SuggestionTier,
          cnt?: number,
        ) => {
          if (recommendedCostCentreNa || !id || !settings.trackCostCentres)
            return;
          if (ccCandidates.length >= 2) return;
          const cc = ccById.get(id);
          if (!cc) return;
          pushCcCandidate({
            id: cc.id,
            name: cc.name,
            code: cc.code,
            confidence,
            confidenceLabel: formatSemanticConfidenceLabel(
              source,
              confidence,
              cnt,
            ),
            reason: redactForAiPrompt(reason) || "Rule match",
            source,
            tier: hitTier,
          });
        };

        const tryPc = (
          id: string | null | undefined,
          confidence: number,
          reason: string,
          source: "rule" | "history",
          hitTier: SuggestionTier,
          cnt?: number,
        ) => {
          if (!id || !settings.trackProfitCentres) return;
          if (pcCandidates.length >= 2) return;
          const pc = pcById.get(id);
          if (!pc) return;
          pushPcCandidate({
            id: pc.id,
            name: pc.name,
            code: pc.code,
            confidence,
            confidenceLabel: formatSemanticConfidenceLabel(
              source,
              confidence,
              cnt,
            ),
            reason: redactForAiPrompt(reason) || "Rule match",
            source,
            tier: hitTier,
          });
        };

        // 0a. Applicability & Purchase-of-resale-stock N/A intelligence
        const ccApp = effectiveLedgerEff?.ccApplicability;
        const pcApp = effectiveLedgerEff?.pcApplicability;
        const isResaleStockPurchase =
          isPurchase &&
          (effectiveLedgerEff?.isPurchaseStock ||
            (Boolean(item) && item!.itemType !== "service"));

        if (ccApp === "excluded" || ccApp === "not_applicable") {
          recommendedCostCentreNa = true;
          naReason = effectiveLedgerEff?.isPurchaseStock
            ? "Inventory stock-in-trade purchases default to Cost Centre N/A"
            : "Cost Centre is not applicable for this control/tax ledger";
          suggestedSplitTemplate = null;
        } else if (isResaleStockPurchase && !item?.defaultCostCentreId) {
          recommendedCostCentreNa = true;
          naReason =
            "Inventory stock-in-trade purchases default to Cost Centre N/A";
          suggestedSplitTemplate = null;
        }

        if (pcApp === "excluded" || pcApp === "not_applicable") {
          // Profit centre excluded on this control ledger
        }

        // 0b. COGS strict 1:1 inheritance
        const isCogsLine =
          Boolean(
            effectiveLedger && COGS_LEDGER_RE.test(effectiveLedger.name),
          ) ||
          Boolean(
            effectiveLedger &&
            groupMap.get(effectiveLedger.account_group_id)?.reservedKey ===
              "cost_of_goods_sold",
          );
        if (isCogsLine) {
          if (line.linkedSalesCostCentreId) {
            tryCc(
              line.linkedSalesCostCentreId,
              0.99,
              "COGS inherits 1:1 from Sales invoice Cost Centre",
              "rule",
              0,
            );
          }
          if (line.linkedSalesProfitCentreId) {
            tryPc(
              line.linkedSalesProfitCentreId,
              0.99,
              "COGS inherits 1:1 from Sales invoice Profit Centre",
              "rule",
              0,
            );
          }
        }

        // 0c. Active cpc_rule substitution (Tier 0)
        for (const r of cpcRules) {
          const allMatch = (r.conditions_json ?? []).every((c) => {
            const actual =
              c.field === "accountId"
                ? effectiveLedger?.id
                : c.field === "accountGroupId"
                  ? effectiveLedger?.account_group_id
                  : c.field === "partyAccountId"
                    ? input.partyAccountId
                    : c.field === "stockGroupId"
                      ? sgChain[0]?.id
                      : c.field === "voucherType"
                        ? input.flowId
                        : c.field === "amountPaise"
                          ? (line.amountPaise ?? 0)
                          : null;
            if (c.op === "eq") return actual === c.value;
            if (c.op === "neq") return actual !== c.value;
            if (c.op === "in") {
              return (
                Array.isArray(c.value) &&
                actual != null &&
                c.value.includes(String(actual))
              );
            }
            return false;
          });
          if (!allMatch) continue;
          tryCc(
            r.actions_json?.setCostCentreId,
            0.98,
            `Rule "${r.name}"`,
            "rule",
            0,
          );
          tryPc(
            r.actions_json?.setProfitCentreId,
            0.98,
            `Rule "${r.name}"`,
            "rule",
            0,
          );
        }

        // 0d. Learned cpc_derivation_rule (Tier 0)
        const matchingLearned = learnedRules
          .filter((r) => {
            if (r.stock_item_id && r.stock_item_id !== line.stockItemId)
              return false;
            if (r.stock_group_id && r.stock_group_id !== sgChain[0]?.id)
              return false;
            if (
              r.party_account_id &&
              r.party_account_id !== input.partyAccountId
            )
              return false;
            if (r.account_id && r.account_id !== effectiveLedger?.id)
              return false;
            return Boolean(
              r.stock_item_id ||
              r.stock_group_id ||
              r.party_account_id ||
              r.account_id,
            );
          })
          .sort((a, b) => {
            const specA =
              (a.stock_item_id ? 4 : 0) +
              (a.party_account_id ? 2 : 0) +
              (a.account_id ? 2 : 0) +
              (a.stock_group_id ? 1 : 0);
            const specB =
              (b.stock_item_id ? 4 : 0) +
              (b.party_account_id ? 2 : 0) +
              (b.account_id ? 2 : 0) +
              (b.stock_group_id ? 1 : 0);
            return specB - specA;
          });
        for (const learned of matchingLearned.slice(0, 2)) {
          tryCc(
            learned.cost_centre_id,
            0.97,
            `Learned rule "${learned.rule_name}"`,
            "rule",
            0,
          );
          tryPc(
            learned.profit_centre_id,
            0.97,
            `Learned rule "${learned.rule_name}"`,
            "rule",
            0,
          );
        }

        // 0e. Stock Item -> Recursive Stock Group Hierarchy -> Godown -> Ledger -> Party -> Document
        tryCc(
          item?.defaultCostCentreId,
          0.96,
          "Default cost centre on item",
          "rule",
          0,
        );
        for (const sg of sgChain) {
          if (recommendedCostCentreNa || ccCandidates.length >= 2) break;
          if (sg.defaultCostCentreId) {
            tryCc(
              sg.defaultCostCentreId,
              0.93,
              `Default on stock group "${sg.name}"`,
              "rule",
              0,
            );
          }
        }
        const activeGodown = effectiveGodownId
          ? gdById.get(effectiveGodownId)
          : undefined;
        tryCc(
          activeGodown?.default_cost_centre_id,
          0.92,
          activeGodown
            ? `Linked to godown "${activeGodown.name}"`
            : "Godown default",
          "rule",
          0,
        );
        tryCc(
          partyMeta?.default_cost_centre_id,
          0.89,
          "Default cost centre on party",
          "rule",
          0,
        );
        tryCc(
          effectiveLedger?.default_cost_centre_id,
          0.88,
          "Default cost centre on ledger",
          "rule",
          0,
        );
        tryCc(
          effectiveLedgerEff?.inheritedDefaultCostCentreId,
          0.84,
          "Inherited from account group",
          "rule",
          0,
        );
        tryCc(
          input.documentDefaultCostCentreId,
          0.8,
          "Inherited from document default",
          "rule",
          0,
        );

        // Sales flow prefers selling/branch cost centre when no explicit master default exists
        if (!costCentre && !recommendedCostCentreNa && isSales) {
          const sellingCcs = flowFilteredCcs.filter(
            (c) => c.type === "selling",
          );
          if (sellingCcs.length === 1) {
            tryCc(
              sellingCcs[0]!.id,
              0.82,
              "Sales flow branch/selling Cost Centre",
              "rule",
              0,
            );
          }
        }

        // Profit Centre Tier 0 hierarchy: Item -> Stock Group recursive -> Service Ledger -> Godown/Branch -> CC link -> Party -> Doc
        if (pcApp !== "excluded" && pcApp !== "not_applicable") {
          tryPc(
            item?.defaultProfitCentreId,
            0.96,
            "Default profit centre on item",
            "rule",
            0,
          );
          for (const sg of sgChain) {
            if (pcCandidates.length >= 2) break;
            if (sg.defaultProfitCentreId) {
              tryPc(
                sg.defaultProfitCentreId,
                0.93,
                `Inherited from stock group "${sg.name}"`,
                "rule",
                0,
              );
            }
          }
          if (
            item?.itemType === "service" ||
            effectiveLedger?.nature === "income" ||
            effectiveLedger?.nature === "expense"
          ) {
            tryPc(
              effectiveLedger?.default_profit_centre_id,
              0.91,
              "Default profit centre on ledger",
              "rule",
              0,
            );
          }
          tryPc(
            activeGodown?.default_profit_centre_id,
            0.9,
            activeGodown
              ? `Linked to godown "${activeGodown.name}"`
              : "Godown default",
            "rule",
            0,
          );
          if (activeGodown) {
            const branchPc = selectablePcs.find(
              (p) => p.godownId === activeGodown.id,
            );
            if (branchPc) {
              tryPc(
                branchPc.id,
                0.9,
                `Branch Profit Centre for "${activeGodown.name}"`,
                "rule",
                0,
              );
            }
          }
          const activeCcId =
            line.selectedCostCentreId ??
            (costCentre as SmartDimensionSuggestion | null)?.id ??
            null;
          const activeCcLinkedPc = activeCcId
            ? ccById.get(activeCcId)?.defaultProfitCentreId
            : null;
          tryPc(
            activeCcLinkedPc,
            0.9,
            "Linked default profit centre for cost centre",
            "rule",
            0,
          );
          tryPc(
            partyMeta?.default_profit_centre_id,
            0.88,
            "Default profit centre on party",
            "rule",
            0,
          );
          tryPc(
            effectiveLedgerEff?.inheritedDefaultProfitCentreId,
            0.84,
            "Inherited from account group",
            "rule",
            0,
          );
          tryPc(
            input.documentDefaultProfitCentreId,
            0.8,
            "Inherited from document default",
            "rule",
            0,
          );
        }

        // --- TIER 1: BEHAVIOR PATTERN + RECENT HISTORY BAYESIAN DOMINANCE ---
        const resolveFromTier1 = (field: "cost_centre" | "profit_centre") => {
          const matchingBeh = behaviorRows.filter((b) => {
            if (b.suggested_field !== field) return false;
            const validId =
              field === "cost_centre"
                ? ccById.has(b.suggested_target_id)
                : pcById.has(b.suggested_target_id);
            if (!validId) return false;
            const partyHit =
              input.partyAccountId &&
              b.party_account_id === input.partyAccountId;
            const acctHit =
              effectiveLedger?.id && b.account_id === effectiveLedger.id;
            const sgHit = sgChain[0]?.id && b.stock_group_id === sgChain[0].id;
            const kwHit = b.keyword_token && keywords.includes(b.keyword_token);
            return Boolean(partyHit || acctHit || sgHit || kwHit);
          });

          if (matchingBeh.length > 0) {
            const totalHits = matchingBeh.reduce((s, r) => s + r.hit_count, 0);
            const best = matchingBeh[0]!;
            const bay = evaluateBayesianDominance(
              best.hit_count,
              totalHits,
              best.override_count,
            );
            if (bay.isHighConfidence) {
              if (field === "cost_centre") {
                tryCc(
                  best.suggested_target_id,
                  bay.score,
                  `Learned from ${best.hit_count} prior confirmations`,
                  "history",
                  1,
                  best.hit_count,
                );
              } else {
                tryPc(
                  best.suggested_target_id,
                  bay.score,
                  `Learned from ${best.hit_count} prior confirmations`,
                  "history",
                  1,
                  best.hit_count,
                );
              }
              return {
                bestId: best.suggested_target_id,
                cnt: best.hit_count,
                total: totalHits,
                ratio: D(best.hit_count).div(totalHits).toNumber(),
              };
            }
          }

          // Fallback to recent posted voucher_line co-occurrence
          const relevant = recentPostedRows.filter((r) => {
            const val = field === "cost_centre" ? r.cc_id : r.pc_id;
            if (!val) return false;
            if (field === "cost_centre" && !ccById.has(val)) return false;
            if (field === "profit_centre" && !pcById.has(val)) return false;
            if (input.partyAccountId && effectiveLedger?.id) {
              return r.matches_party || r.account_id === effectiveLedger.id;
            }
            if (effectiveLedger?.id) return r.account_id === effectiveLedger.id;
            return r.matches_party;
          });
          if (relevant.length >= 2) {
            const counts = new Map<string, number>();
            for (const r of relevant) {
              const val = (field === "cost_centre" ? r.cc_id : r.pc_id)!;
              counts.set(val, (counts.get(val) ?? 0) + 1);
            }
            let bestId = "";
            let bestCnt = 0;
            for (const [id, cnt] of counts.entries()) {
              if (cnt > bestCnt) {
                bestId = id;
                bestCnt = cnt;
              }
            }
            const bay = evaluateBayesianDominance(bestCnt, relevant.length);
            if (
              bestId &&
              bestCnt >= 2 &&
              D(bestCnt).div(relevant.length).gte("0.65")
            ) {
              if (field === "cost_centre") {
                tryCc(
                  bestId,
                  bay.score,
                  `Used in ${bestCnt} of ${relevant.length} prior transactions`,
                  "history",
                  1,
                  bestCnt,
                );
              } else {
                tryPc(
                  bestId,
                  bay.score,
                  `Used in ${bestCnt} of ${relevant.length} prior transactions`,
                  "history",
                  1,
                  bestCnt,
                );
              }
              return {
                bestId,
                cnt: bestCnt,
                total: relevant.length,
                ratio: D(bestCnt).div(relevant.length).toNumber(),
              };
            }
          }
          return null;
        };

        const ccHist = !recommendedCostCentreNa
          ? resolveFromTier1("cost_centre")
          : null;
        const pcHist =
          pcApp !== "excluded" && pcApp !== "not_applicable"
            ? resolveFromTier1("profit_centre")
            : null;

        // Company default PC fallback (low-priority Tier 0)
        if (pcApp !== "excluded" && pcApp !== "not_applicable") {
          tryPc(
            settings.defaultProfitCentreId,
            0.72,
            "Company default profit centre",
            "rule",
            0,
          );
        }

        // Mistake / Anomaly Warnings
        if (
          settings.trackCostCentres &&
          line.selectedCostCentreId &&
          ccHist &&
          ccHist.total >= 3 &&
          D(ccHist.ratio).gte("0.75") &&
          ccHist.bestId !== line.selectedCostCentreId
        ) {
          const expected = ccById.get(ccHist.bestId);
          if (expected) {
            warnings.push({
              dimension: "cost_centre",
              code: "historical_mismatch",
              message: `Usually allocated to ${expected.name} — switch?`,
              suggestedId: expected.id,
              suggestedName: expected.name,
              confidence: ccHist.ratio,
              basisCount: ccHist.cnt,
              totalCount: ccHist.total,
            });
          }
        }
        if (settings.trackProfitCentres && line.selectedProfitCentreId) {
          if (
            pcHist &&
            pcHist.total >= 3 &&
            D(pcHist.ratio).gte("0.75") &&
            pcHist.bestId !== line.selectedProfitCentreId
          ) {
            const expected = pcById.get(pcHist.bestId);
            if (expected) {
              warnings.push({
                dimension: "profit_centre",
                code: "historical_mismatch",
                message: `Usually allocated to ${expected.name} — switch?`,
                suggestedId: expected.id,
                suggestedName: expected.name,
                confidence: pcHist.ratio,
                basisCount: pcHist.cnt,
                totalCount: pcHist.total,
              });
            }
          } else if (line.selectedCostCentreId) {
            const linkedPc = ccById.get(
              line.selectedCostCentreId,
            )?.defaultProfitCentreId;
            if (linkedPc && linkedPc !== line.selectedProfitCentreId) {
              const expected = pcById.get(linkedPc);
              if (expected) {
                warnings.push({
                  dimension: "profit_centre",
                  code: "cc_pc_mismatch",
                  message: `Cost centre normally maps to ${expected.name} — switch?`,
                  suggestedId: expected.id,
                  suggestedName: expected.name,
                  confidence: 0.9,
                  basisCount: 1,
                  totalCount: 1,
                });
              }
            }
          }
        }

        // --- TIER 2: SANITIZED AI RULE CACHE (<10ms, ₹0) ---
        const needsCcBeforeCache =
          settings.trackCostCentres &&
          !recommendedCostCentreNa &&
          !line.selectedCostCentreId &&
          !suggestedSplitTemplate &&
          !costCentre &&
          flowFilteredCcs.length > 0;
        const needsPcBeforeCache =
          settings.trackProfitCentres &&
          pcApp !== "excluded" &&
          pcApp !== "not_applicable" &&
          !line.selectedProfitCentreId &&
          !profitCentre &&
          selectablePcs.length > 0;
        const needsLedgerBeforeCache =
          !line.accountId && !suggestedLedger && operatingLedgers.length > 0;

        const cached = cacheMap.get(sigHash);
        if (
          cached &&
          (needsCcBeforeCache || needsPcBeforeCache || needsLedgerBeforeCache)
        ) {
          const confVal = parseSafeDecimal(
            cached.confidence || "0.8",
          ).toNumber();
          const safeRationale =
            redactForAiPrompt(cached.rationale) ||
            "Matched from cached AI rule";
          if (
            needsCcBeforeCache &&
            !cached.recommendedNa &&
            cached.ccId &&
            ccById.has(cached.ccId)
          ) {
            const cc = ccById.get(cached.ccId)!;
            pushCcCandidate({
              id: cc.id,
              name: cc.name,
              code: cc.code,
              confidence: confVal,
              confidenceLabel: formatSemanticConfidenceLabel("ai", confVal),
              reason: safeRationale,
              source: "ai",
              tier: 2,
            });
            tier = 2;
            aiUsed = true;
            canSaveAsRule = true;
          } else if (needsCcBeforeCache && cached.recommendedNa) {
            recommendedCostCentreNa = true;
            naReason = safeRationale || "Cost Centre N/A";
            suggestedSplitTemplate = null;
            tier = 2;
          }
          if (needsPcBeforeCache && cached.pcId && pcById.has(cached.pcId)) {
            const pc = pcById.get(cached.pcId)!;
            pushPcCandidate({
              id: pc.id,
              name: pc.name,
              code: pc.code,
              confidence: confVal,
              confidenceLabel: formatSemanticConfidenceLabel("ai", confVal),
              reason: safeRationale,
              source: "ai",
              tier: 2,
            });
            tier = 2;
            aiUsed = true;
            canSaveAsRule = true;
          }
          const cachedLedgerId =
            typeof cached.payload?.suggestedLedgerId === "string"
              ? cached.payload.suggestedLedgerId
              : null;
          if (
            needsLedgerBeforeCache &&
            cachedLedgerId &&
            acctById.has(cachedLedgerId)
          ) {
            const acct = acctById.get(cachedLedgerId)!;
            if (!acct.is_party && !acct.is_system) {
              suggestedLedger = {
                id: acct.id,
                name: acct.name,
                code: acct.code,
                nature: acct.nature,
                confidence: confVal,
                confidenceLabel: formatSemanticConfidenceLabel("ai", confVal),
                reason: safeRationale,
                source: "ai",
                tier: 2,
              };
              tier = 2;
              aiUsed = true;
              canSaveAsRule = true;
            }
          }
        }

        // Strict cost-efficiency: any line resolved by Tier 0, Tier 1, or Tier 2 NEVER calls Gemini Tier 3.
        const needsAiCc =
          !cached &&
          settings.trackCostCentres &&
          !recommendedCostCentreNa &&
          !line.selectedCostCentreId &&
          !suggestedSplitTemplate &&
          !costCentre &&
          flowFilteredCcs.length > 0;
        const needsAiPc =
          !cached &&
          settings.trackProfitCentres &&
          pcApp !== "excluded" &&
          pcApp !== "not_applicable" &&
          !line.selectedProfitCentreId &&
          !profitCentre &&
          selectablePcs.length > 0;
        const needsAiLedger =
          !cached &&
          !line.accountId &&
          !suggestedLedger &&
          operatingLedgers.length > 0;

        lineStates.push({
          lineKey,
          lineInput: line,
          signatureHash: sigHash,
          sanitizedLedger: redactForAiPrompt(effectiveLedger?.name),
          sanitizedItem: redactForAiPrompt(item?.name),
          sanitizedDesc: redactForAiPrompt(line.description),
          accountGroupNature:
            effectiveLedger?.nature ?? (isSales ? "income" : "expense"),
          needsAiCc,
          needsAiPc,
          needsAiLedger,
          result: {
            lineKey,
            enabled: true,
            tier,
            costCentre: recommendedCostCentreNa ? null : costCentre,
            profitCentre,
            costCentreCandidates: recommendedCostCentreNa ? [] : ccCandidates,
            profitCentreCandidates: pcCandidates,
            recommendedCostCentreNa,
            naReason,
            sharedOverheadNote,
            suggestedSplitTemplate,
            suggestedLedger,
            suggestedGodown,
            suggestedPaymentTerms,
            warnings,
            canSaveAsRule,
            aiUsed,
          },
        });
      }

      return {
        caps,
        settings,
        masterSchemaVersion,
        flowFilteredCcs,
        selectablePcs,
        operatingLedgers,
        ccById,
        pcById,
        acctById,
        lineStates,
      };
    },
  );

  // --- TIER 3: BATCHED MINIMAL-TOKEN GEMINI 4 HYDROGEN FALLBACK ---
  const unresolvedForAi = preResolved.lineStates.filter(
    (st) =>
      input.allowAiFallback &&
      (st.needsAiCc || st.needsAiPc || st.needsAiLedger) &&
      (st.sanitizedDesc || st.sanitizedItem || st.sanitizedLedger),
  );

  let anyAiUsed = preResolved.lineStates.some((s) => s.result.aiUsed);

  if (unresolvedForAi.length > 0) {
    try {
      const router = getAiProviderRouter();
      if (router.getActiveModelMeta().isCloud) {
        const quota = await withTenantTx(
          client,
          scope.companyId,
          scope.userId,
          (tx) =>
            checkAndConsumeAiDailyQuotaInTx(
              tx,
              scope.companyId,
              250,
              preResolved.caps,
            ),
        );

        if (quota.allowed) {
          const ccCatalog = preResolved.flowFilteredCcs
            .slice(0, 35)
            .map((c) => ({
              id: c.id,
              code: c.code ?? "",
              name: c.name,
              type: c.type,
            }));
          const pcCatalog = preResolved.selectablePcs
            .slice(0, 35)
            .map((p) => ({ id: p.id, code: p.code, name: p.name }));
          const ledgerCatalog = unresolvedForAi.some((u) => u.needsAiLedger)
            ? preResolved.operatingLedgers
                .slice(0, 35)
                .map((a) => ({
                  id: a.id,
                  code: a.code ?? "",
                  name: a.name,
                  nature: a.nature,
                }))
            : [];

          const compactLines = unresolvedForAi.map((u) => ({
            lineKey: u.lineKey,
            ledger: u.sanitizedLedger || undefined,
            item: u.sanitizedItem || undefined,
            desc: u.sanitizedDesc || undefined,
            needCc: u.needsAiCc,
            needPc: u.needsAiPc,
            needLedger: u.needsAiLedger,
          }));

          const prompt = [
            "Classify Indian accounting lines into Cost Centre, Profit Centre, and/or Ledger.",
            "Rules: Stock-in-trade purchases => costCentreId=null, recommendedCostCentreNa=true. Sales => never pick Marketing CC.",
            'Return STRICT JSON array only: [{"lineKey":string,"costCentreId":string|null,"profitCentreId":string|null,"ledgerId":string|null,"recommendedCostCentreNa":boolean,"confidence":number,"reason":string}]',
            `Flow: ${input.flowId}`,
            `CostCentres: ${JSON.stringify(ccCatalog)}`,
            `ProfitCentres: ${JSON.stringify(pcCatalog)}`,
            ledgerCatalog.length > 0
              ? `Ledgers: ${JSON.stringify(ledgerCatalog)}`
              : "",
            `Lines: ${JSON.stringify(compactLines)}`,
          ]
            .filter(Boolean)
            .join("\n");

          const completion = await Promise.race([
            router.complete(
              [
                {
                  role: "system",
                  content:
                    "You classify zero-PII Indian accounting lines using Gemini 4 Hydrogen. Return valid JSON array only.",
                },
                { role: "user", content: prompt },
              ],
              undefined,
              { role: "fast", temperature: 0, maxTokens: 340 },
            ),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 2800),
            ),
          ]);

          if (completion?.text) {
            const arrMatch = completion.text.match(/\[[\s\S]*\]/);
            if (arrMatch) {
              const parsedArr = batchAiResponseSchema.safeParse(
                JSON.parse(arrMatch[0]),
              );
              if (parsedArr.success) {
                const cacheWrites: Array<{
                  signatureHash: string;
                  accountId: string | null;
                  stockItemId: string | null;
                  ccId: string | null;
                  pcId: string | null;
                  recommendedNa: boolean;
                  confidence: string;
                  reason: string;
                  payload: Record<string, unknown>;
                }> = [];

                for (const aiItem of parsedArr.data) {
                  const target = unresolvedForAi.find(
                    (u) => u.lineKey === aiItem.lineKey,
                  );
                  if (!target) continue;

                  const reason =
                    redactForAiPrompt(aiItem.reason).slice(0, 140) ||
                    "Matched via Gemini 4 Hydrogen";
                  let resolvedCcId: string | null = null;
                  let resolvedPcId: string | null = null;
                  let resolvedLedgerId: string | null = null;

                  if (target.needsAiCc && aiItem.recommendedCostCentreNa) {
                    target.result.recommendedCostCentreNa = true;
                    target.result.naReason =
                      "Inventory stock-in-trade purchases default to Cost Centre N/A";
                    target.result.costCentre = null;
                    target.result.costCentreCandidates = [];
                    target.result.suggestedSplitTemplate = null;
                    target.result.tier = 3;
                    target.result.aiUsed = true;
                    anyAiUsed = true;
                  } else if (
                    target.needsAiCc &&
                    aiItem.costCentreId &&
                    preResolved.ccById.has(aiItem.costCentreId)
                  ) {
                    const cc = preResolved.ccById.get(aiItem.costCentreId)!;
                    resolvedCcId = cc.id;
                    const ccSug: SmartDimensionSuggestion = {
                      id: cc.id,
                      name: cc.name,
                      code: cc.code,
                      confidence: aiItem.confidence,
                      confidenceLabel: formatSemanticConfidenceLabel(
                        "ai",
                        aiItem.confidence,
                      ),
                      reason,
                      source: "ai",
                      tier: 3,
                    };
                    target.result.costCentre = ccSug;
                    target.result.costCentreCandidates = [
                      ccSug,
                      ...(target.result.costCentreCandidates ?? []).filter(
                        (c) => c.id !== ccSug.id,
                      ),
                    ].slice(0, 2);
                    target.result.tier = 3;
                    target.result.aiUsed = true;
                    target.result.canSaveAsRule = true;
                    anyAiUsed = true;
                  }

                  if (
                    target.needsAiPc &&
                    aiItem.profitCentreId &&
                    preResolved.pcById.has(aiItem.profitCentreId)
                  ) {
                    const pc = preResolved.pcById.get(aiItem.profitCentreId)!;
                    resolvedPcId = pc.id;
                    const pcSug: SmartDimensionSuggestion = {
                      id: pc.id,
                      name: pc.name,
                      code: pc.code,
                      confidence: aiItem.confidence,
                      confidenceLabel: formatSemanticConfidenceLabel(
                        "ai",
                        aiItem.confidence,
                      ),
                      reason,
                      source: "ai",
                      tier: 3,
                    };
                    target.result.profitCentre = pcSug;
                    target.result.profitCentreCandidates = [
                      pcSug,
                      ...(target.result.profitCentreCandidates ?? []).filter(
                        (p) => p.id !== pcSug.id,
                      ),
                    ].slice(0, 2);
                    target.result.tier = 3;
                    target.result.aiUsed = true;
                    target.result.canSaveAsRule = true;
                    anyAiUsed = true;
                  }

                  if (
                    target.needsAiLedger &&
                    aiItem.ledgerId &&
                    preResolved.acctById.has(aiItem.ledgerId)
                  ) {
                    const acct = preResolved.acctById.get(aiItem.ledgerId)!;
                    if (!acct.is_party && !acct.is_system) {
                      resolvedLedgerId = acct.id;
                      target.result.suggestedLedger = {
                        id: acct.id,
                        name: acct.name,
                        code: acct.code,
                        nature: acct.nature,
                        confidence: aiItem.confidence,
                        confidenceLabel: formatSemanticConfidenceLabel(
                          "ai",
                          aiItem.confidence,
                        ),
                        reason,
                        source: "ai",
                        tier: 3,
                      };
                      target.result.tier = 3;
                      target.result.aiUsed = true;
                      anyAiUsed = true;
                    }
                  }

                  if (
                    resolvedCcId ||
                    resolvedPcId ||
                    aiItem.recommendedCostCentreNa ||
                    resolvedLedgerId
                  ) {
                    cacheWrites.push({
                      signatureHash: target.signatureHash,
                      accountId: target.lineInput.accountId ?? null,
                      stockItemId: target.lineInput.stockItemId ?? null,
                      ccId: resolvedCcId,
                      pcId: resolvedPcId,
                      recommendedNa: Boolean(aiItem.recommendedCostCentreNa),
                      confidence: formatFixed(D(aiItem.confidence), 4),
                      reason,
                      payload: resolvedLedgerId
                        ? { suggestedLedgerId: resolvedLedgerId }
                        : {},
                    });
                  }
                }

                if (
                  cacheWrites.length > 0 &&
                  preResolved.caps.hasAiCacheTable
                ) {
                  await withTenantTx(
                    client,
                    scope.companyId,
                    scope.userId,
                    async (tx) => {
                      for (const cw of cacheWrites) {
                        if (preResolved.caps.aiCacheSchemaVersionCol) {
                          await tx.execute(sql`
                            INSERT INTO cpc_ai_rule_cache (
                              company_id, signature_hash, voucher_type, account_id,
                              party_account_id, stock_item_id, suggested_cost_centre_id,
                              suggested_profit_centre_id, recommended_cost_centre_na,
                              confidence, rationale, model_id, master_schema_version,
                              payload_json, expires_at
                            ) VALUES (
                              ${scope.companyId}::uuid,
                              ${cw.signatureHash},
                              ${input.flowId},
                              ${cw.accountId}::uuid,
                              ${input.partyAccountId ?? null}::uuid,
                              ${cw.stockItemId}::uuid,
                              ${cw.ccId}::uuid,
                              ${cw.pcId}::uuid,
                              ${cw.recommendedNa},
                              ${cw.confidence},
                              ${cw.reason},
                              'gemini-4-hydrogen',
                              ${preResolved.masterSchemaVersion},
                              ${JSON.stringify(cw.payload)}::jsonb,
                              now() + interval '30 days'
                            )
                            ON CONFLICT (company_id, signature_hash)
                            DO UPDATE SET
                              suggested_cost_centre_id = EXCLUDED.suggested_cost_centre_id,
                              suggested_profit_centre_id = EXCLUDED.suggested_profit_centre_id,
                              recommended_cost_centre_na = EXCLUDED.recommended_cost_centre_na,
                              confidence = EXCLUDED.confidence,
                              rationale = EXCLUDED.rationale,
                              master_schema_version = EXCLUDED.master_schema_version,
                              payload_json = EXCLUDED.payload_json,
                              expires_at = EXCLUDED.expires_at
                          `);
                        } else {
                          await tx.execute(sql`
                            INSERT INTO cpc_ai_rule_cache (
                              company_id, signature_hash, voucher_type, account_id,
                              party_account_id, stock_item_id, suggested_cost_centre_id,
                              suggested_profit_centre_id, recommended_cost_centre_na,
                              confidence, rationale, model_id, payload_json, expires_at
                            ) VALUES (
                              ${scope.companyId}::uuid,
                              ${cw.signatureHash},
                              ${input.flowId},
                              ${cw.accountId}::uuid,
                              ${input.partyAccountId ?? null}::uuid,
                              ${cw.stockItemId}::uuid,
                              ${cw.ccId}::uuid,
                              ${cw.pcId}::uuid,
                              ${cw.recommendedNa},
                              ${cw.confidence},
                              ${cw.reason},
                              'gemini-4-hydrogen',
                              ${JSON.stringify(cw.payload)}::jsonb,
                              now() + interval '30 days'
                            )
                            ON CONFLICT (company_id, signature_hash)
                            DO UPDATE SET
                              suggested_cost_centre_id = EXCLUDED.suggested_cost_centre_id,
                              suggested_profit_centre_id = EXCLUDED.suggested_profit_centre_id,
                              recommended_cost_centre_na = EXCLUDED.recommended_cost_centre_na,
                              confidence = EXCLUDED.confidence,
                              rationale = EXCLUDED.rationale,
                              payload_json = EXCLUDED.payload_json,
                              expires_at = EXCLUDED.expires_at
                          `);
                        }
                      }
                    },
                  );
                }
              }
            }
          }
        }
      }
    } catch {
      // Graceful Tier 0/1 fallback — never fail voucher entry when AI is unavailable/throttled
    }
  }

  return {
    enabled: preResolved.settings.effectiveEnabled,
    lines: preResolved.lineStates.map((s) => s.result),
    aiUsed: anyAiUsed,
  };
}

/**
 * Suggests Stock Group, Default Profit Centre, UOM, and ONLY already-configured
 * HSN/GST defaults from the matched Stock Group (never invents statutory tax rates).
 */
export async function suggestStockItemDefaults(
  scope: ReportScope,
  rawInput: z.input<typeof suggestStockItemDefaultsInputSchema>,
  customClient?: Sql,
): Promise<StockItemDefaultsSuggestion> {
  const input = suggestStockItemDefaultsInputSchema.parse(rawInput);
  const client = customClient ?? pgClient;
  const postingDate =
    input.postingDate ?? (new Date().toISOString().slice(0, 10) as IsoDate);
  const nameTokens = extractSanitizedKeywords(input.itemName);

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const [sgRows, itemRows, unitRows, pcRows, behaviorRows] =
      await Promise.all([
        tx.execute<{
          id: string;
          name: string;
          parent_id: string | null;
          alias: string | null;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
          cogs_account_id: string | null;
          default_hsn_sac: string | null;
          default_gst_rate: string | null;
          default_gst_taxability: string | null;
        }>(sql`
        SELECT id::text, name, parent_id::text, alias,
          default_cost_centre_id::text, default_profit_centre_id::text,
          cogs_account_id::text, default_hsn_sac,
          default_gst_rate::text, default_gst_taxability
        FROM stock_group
        WHERE company_id = ${scope.companyId}::uuid AND is_active = true
      `),
        tx.execute<{
          name: string;
          stock_group_id: string | null;
          unit_id: string | null;
          base_unit: string | null;
        }>(sql`
        SELECT name, stock_group_id::text, unit_id::text, base_unit
        FROM stock_item
        WHERE company_id = ${scope.companyId}::uuid AND is_active = true
        ORDER BY updated_at DESC
        LIMIT 250
      `),
        tx.execute<{ id: string; name: string; symbol: string | null }>(sql`
        SELECT id::text, name, symbol
        FROM unit
        WHERE company_id = ${scope.companyId}::uuid AND is_active = true
      `),
        tx.execute<{
          id: string;
          name: string;
          code: string;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          is_system: boolean;
          lifecycle_state: string;
        }>(sql`
        SELECT id::text, name, code, status, valid_from::text, valid_to::text, is_system,
          ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state
        FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid AND is_system = false
      `),
        caps.hasBehaviorPatternTable
          ? tx.execute<{
              keyword_token: string;
              suggested_field: string;
              suggested_target_id: string;
              suggested_label: string;
              hit_count: number;
            }>(sql`
            SELECT keyword_token, suggested_field, suggested_target_id, suggested_label, hit_count::int
            FROM cpc_behavior_pattern
            WHERE company_id = ${scope.companyId}::uuid
              AND suggested_field IN ('stock_group', 'uom')
            ORDER BY hit_count DESC
            LIMIT 100
          `)
          : Promise.resolve([]),
      ]);

    const sgById = new Map<string, StockGroupNode>(
      sgRows.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          parentId: g.parent_id,
          alias: g.alias,
          defaultCostCentreId: g.default_cost_centre_id,
          defaultProfitCentreId: g.default_profit_centre_id,
          cogsAccountId: g.cogs_account_id,
          defaultHsnSac: g.default_hsn_sac,
          defaultGstRate: g.default_gst_rate,
          defaultGstTaxability: g.default_gst_taxability,
        },
      ]),
    );
    const pcById = new Map(
      pcRows
        .filter(
          (p) =>
            p.lifecycle_state.toUpperCase() === "ACTIVE" &&
            isCentreSelectableOnDate(
              {
                status: p.status,
                validFrom: p.valid_from,
                validTo: p.valid_to,
                isSystem: p.is_system,
              },
              postingDate,
            ).selectable,
        )
        .map((p) => [p.id, p]),
    );
    const unitById = new Map(unitRows.map((u) => [u.id, u]));

    let matchedGroup: StockGroupNode | null = null;
    let groupConfidence = 0;
    let groupLabel = "Medium";
    let groupReason = "";
    let tier: SuggestionTier = 0;

    // 1. Direct token match against Stock Groups
    let bestOverlap = 0;
    for (const g of sgById.values()) {
      const gTokens = new Set([
        ...extractSanitizedKeywords(g.name),
        ...extractSanitizedKeywords(g.alias),
      ]);
      const overlap = nameTokens.filter((t) => gTokens.has(t)).length;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        matchedGroup = g;
        groupConfidence = overlap >= 2 ? 0.91 : 0.85;
        groupLabel = formatSemanticConfidenceLabel("rule", groupConfidence);
        groupReason = `Matched stock group "${g.name}"`;
      }
    }

    // 2. Sibling stock items token match -> Stock Group
    if (!matchedGroup && nameTokens.length > 0) {
      let bestSiblingScore = 0;
      for (const it of itemRows) {
        if (!it.stock_group_id || !sgById.has(it.stock_group_id)) continue;
        const iTokens = new Set(extractSanitizedKeywords(it.name));
        const overlap = nameTokens.filter((t) => iTokens.has(t)).length;
        if (overlap > bestSiblingScore) {
          bestSiblingScore = overlap;
          matchedGroup = sgById.get(it.stock_group_id)!;
          groupConfidence = overlap >= 2 ? 0.87 : 0.78;
          groupLabel = formatSemanticConfidenceLabel(
            "history",
            groupConfidence,
          );
          groupReason = `Similar to existing items in "${matchedGroup.name}"`;
          tier = 1;
        }
      }
    }

    // 3. Tier 1 behavioral pattern
    if (!matchedGroup) {
      const behSg = behaviorRows.find(
        (b) =>
          b.suggested_field === "stock_group" &&
          b.keyword_token &&
          nameTokens.includes(b.keyword_token) &&
          sgById.has(b.suggested_target_id),
      );
      if (behSg) {
        matchedGroup = sgById.get(behSg.suggested_target_id)!;
        groupConfidence = 0.84;
        groupLabel = formatSemanticConfidenceLabel(
          "history",
          0.84,
          behSg.hit_count,
        );
        groupReason = `Selected for similar items (${behSg.hit_count}x)`;
        tier = 1;
      }
    }

    // Walk matched Stock Group hierarchy recursively for Profit Centre + configured HSN/GST
    let defaultProfitCentre: StockItemDefaultsSuggestion["defaultProfitCentre"] =
      null;
    let hsnSac: string | null = null;
    let gstRate: string | null = null;
    let gstTaxability: string | null = null;

    if (matchedGroup) {
      const chain = walkStockGroupHierarchy(matchedGroup.id, sgById);
      for (const sg of chain) {
        if (
          !defaultProfitCentre &&
          sg.defaultProfitCentreId &&
          pcById.has(sg.defaultProfitCentreId)
        ) {
          const pc = pcById.get(sg.defaultProfitCentreId)!;
          defaultProfitCentre = {
            id: pc.id,
            name: pc.name,
            code: pc.code,
            confidence: 0.92,
            confidenceLabel: formatSemanticConfidenceLabel("rule", 0.92),
            reason: `Inherited from stock group "${sg.name}"`,
          };
        }
        if (!hsnSac && sg.defaultHsnSac) hsnSac = sg.defaultHsnSac;
        if (!gstRate && sg.defaultGstRate) gstRate = sg.defaultGstRate;
        if (!gstTaxability && sg.defaultGstTaxability)
          gstTaxability = sg.defaultGstTaxability;
      }
    }

    // UOM from sibling items in matched group or behavioral history
    let uom: StockItemDefaultsSuggestion["uom"] = null;
    if (matchedGroup) {
      const unitCounts = new Map<string, number>();
      for (const it of itemRows) {
        if (
          it.stock_group_id === matchedGroup.id &&
          it.unit_id &&
          unitById.has(it.unit_id)
        ) {
          unitCounts.set(it.unit_id, (unitCounts.get(it.unit_id) ?? 0) + 1);
        }
      }
      let bestUId = "";
      let bestUCnt = 0;
      for (const [uid, cnt] of unitCounts.entries()) {
        if (cnt > bestUCnt) {
          bestUId = uid;
          bestUCnt = cnt;
        }
      }
      if (bestUId) {
        const u = unitById.get(bestUId)!;
        uom = {
          unitId: u.id,
          name: u.name,
          symbol: u.symbol,
          confidence: 0.86,
          confidenceLabel: formatSemanticConfidenceLabel(
            "history",
            0.86,
            bestUCnt,
          ),
          reason: `Common UOM in "${matchedGroup.name}"`,
        };
      }
    }
    if (!uom) {
      const defaultNos =
        unitRows.find((u) =>
          /^(nos|pcs|units?|each)$/i.test(u.symbol ?? u.name),
        ) ??
        (input.itemType === "service"
          ? unitRows.find((u) =>
              /^(hrs?|hours?|nos|service)$/i.test(u.symbol ?? u.name),
            )
          : undefined);
      if (defaultNos) {
        uom = {
          unitId: defaultNos.id,
          name: defaultNos.name,
          symbol: defaultNos.symbol,
          confidence: 0.72,
          confidenceLabel: formatSemanticConfidenceLabel("rule", 0.72),
          reason: "Standard company unit",
        };
      }
    }

    const hasConfiguredTax = Boolean(hsnSac || gstRate || gstTaxability);
    return {
      stockGroup: matchedGroup
        ? {
            id: matchedGroup.id,
            name: matchedGroup.name,
            confidence: groupConfidence,
            confidenceLabel: groupLabel,
            reason: groupReason,
          }
        : null,
      defaultProfitCentre,
      uom,
      hsnSac,
      gstRate,
      gstTaxability,
      taxSource: hasConfiguredTax ? "stock_group_configured" : null,
      tier,
    };
  });
}
