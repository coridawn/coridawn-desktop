import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";

ensureMoneyDecimalConfig();
import { getAiProviderRouter } from "@coridawn/ai";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import {
  isCentreSelectableOnDate,
  resolveEffectiveAnalysisMode,
  type AccountGroupAnalysisNode,
  type LedgerAnalysisConfig,
} from "./derivation";
import { ensureUnassignedPcInTx, getCpcSettingsInTx } from "./masters";
import { paiseToMoney, splitAmountPaise } from "./split-rounding";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";
import { getProfitCentreUnitEconomics } from "./unit-economics";
import {
  getCostCentreSummaryReport,
  getProfitCentrePnlReport,
  verifyCpcGlReconciliation,
} from "./reports";
import {
  checkAndConsumeAiDailyQuotaInTx,
  computeMasterSchemaVersionInTx,
  extractSanitizedKeywords,
  formatSemanticConfidenceLabel,
  getAiDailyQuotaStatusInTx,
  recordCpcBehaviorPatternInTx,
  redactForAiPrompt,
  suggestBundleForLines,
  suggestBundleLinesInputSchema,
  suggestStockItemDefaults,
  suggestStockItemDefaultsInputSchema,
  type GodownSuggestion,
  type LedgerSuggestion,
  type SplitTemplateSuggestion,
  type SuggestionTier,
} from "./smart-suggestions";
import { CpcValidationError, type AnalysisMode } from "./types";

export {
  checkAndConsumeAiDailyQuotaInTx,
  computeMasterSchemaVersionInTx,
  extractSanitizedKeywords,
  formatSemanticConfidenceLabel,
  getAiDailyQuotaStatusInTx,
  recordCpcBehaviorPatternInTx,
  redactForAiPrompt,
  suggestBundleForLines,
  suggestBundleLinesInputSchema,
  suggestStockItemDefaults,
  suggestStockItemDefaultsInputSchema,
};
export type {
  GodownSuggestion,
  LedgerSuggestion,
  PaymentTermsSuggestion,
  SplitTemplateSuggestion,
  StockItemDefaultsSuggestion,
  SuggestBundleLinesInput,
  SuggestionTier,
} from "./smart-suggestions";

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export const inferCpcIntelligenceInputSchema = z.object({
  postingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "postingDate must be YYYY-MM-DD"),
  flowId: z.string().trim().min(1).max(64).optional().default("purchase"),
  partyAccountId: z.string().uuid().optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
  stockItemId: z.string().uuid().optional().nullable(),
  godownId: z.string().uuid().optional().nullable(),
  description: z.string().max(300).optional().nullable(),
  amountPaise: z.number().int().optional().nullable(),
  selectedCostCentreId: z.string().uuid().optional().nullable(),
  selectedProfitCentreId: z.string().uuid().optional().nullable(),
  documentDefaultCostCentreId: z.string().uuid().optional().nullable(),
  documentDefaultProfitCentreId: z.string().uuid().optional().nullable(),
  linkedSalesCostCentreId: z.string().uuid().optional().nullable(),
  linkedSalesProfitCentreId: z.string().uuid().optional().nullable(),
  allowAiFallback: z.boolean().optional().default(true),
});

export type InferCpcIntelligenceInput = z.input<
  typeof inferCpcIntelligenceInputSchema
>;

export interface CpcDimensionSuggestion {
  id: string;
  name: string;
  code: string | null;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "rule" | "history" | "ai";
  tier?: SuggestionTier;
}

export interface CpcMistakeWarning {
  dimension: "cost_centre" | "profit_centre";
  code: "historical_mismatch" | "cc_pc_mismatch";
  message: string;
  suggestedId: string;
  suggestedName: string;
  confidence: number;
  basisCount: number;
  totalCount: number;
}

export interface CpcIntelligenceResult {
  enabled: boolean;
  suggestion: {
    costCentre: CpcDimensionSuggestion | null;
    profitCentre: CpcDimensionSuggestion | null;
  };
  warnings: CpcMistakeWarning[];
  aiUsed: boolean;
  tier?: SuggestionTier;
  canSaveAsRule?: boolean;
  recommendedCostCentreNa?: boolean;
  naReason?: string | null;
  sharedOverheadNote?: string | null;
  suggestedSplitTemplate?: SplitTemplateSuggestion | null;
  suggestedLedger?: LedgerSuggestion | null;
  suggestedGodown?: GodownSuggestion | null;
  suggestedPaymentTermsDays?: number | null;
  suggestedDueDate?: string | null;
}

export interface CpcAuditIssueItem {
  voucherId: string;
  voucherLineId: string;
  voucherNumber: string;
  voucherType: string;
  date: IsoDate;
  partyName: string | null;
  ledgerName: string;
  accountId: string;
  amount: Money;
  amountPaise: number;
  kind: "unallocated" | "mismatch";
  missingCostCentre: boolean;
  missingProfitCentre: boolean;
  currentCostCentreId: string | null;
  currentCostCentreName: string | null;
  currentProfitCentreId: string | null;
  currentProfitCentreName: string | null;
  suggestedCostCentreId: string | null;
  suggestedCostCentreName: string | null;
  suggestedProfitCentreId: string | null;
  suggestedProfitCentreName: string | null;
  reason: string;
}

export interface CpcIntegrityAuditResult {
  enabled: boolean;
  fromDate: IsoDate;
  toDate: IsoDate;
  healthy: boolean;
  checks: {
    orphanAllocationsCount: number;
    sumMismatchCount: number;
    invalidProfitCentreCount: number;
    glReconciliationDiffPaise: number;
    glReconciliationDiff: Money;
    glReconciled: boolean;
  };
  summary: {
    unallocatedCount: number;
    mismatchedCount: number;
    totalActionableCount: number;
    unallocatedVolume: Money;
    unallocatedVolumePaise: number;
  };
  unallocatedItems: CpcAuditIssueItem[];
  mismatchedItems: CpcAuditIssueItem[];
}

export function computeCpcSignatureHash(input: {
  flowId?: string | null;
  accountId?: string | null;
  partyAccountId?: string | null;
  stockItemId?: string | null;
  description?: string | null;
}): string {
  const normalized = [
    (input.flowId ?? "").trim().toLowerCase(),
    input.accountId ?? "",
    input.partyAccountId ?? "",
    input.stockItemId ?? "",
    redactForAiPrompt(input.description).toLowerCase().slice(0, 120),
  ].join("|");
  return createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

export async function inferLineCpcIntelligence(
  scope: ReportScope,
  rawInput: InferCpcIntelligenceInput,
  customClient?: Sql,
): Promise<CpcIntelligenceResult> {
  const input = inferCpcIntelligenceInputSchema.parse(rawInput);
  const client = customClient ?? pgClient;

  const bundle = await suggestBundleForLines(
    scope,
    {
      postingDate: input.postingDate,
      flowId: input.flowId,
      partyAccountId: input.partyAccountId ?? null,
      godownId: input.godownId ?? null,
      documentDefaultCostCentreId: input.documentDefaultCostCentreId ?? null,
      documentDefaultProfitCentreId:
        input.documentDefaultProfitCentreId ?? null,
      allowAiFallback: input.allowAiFallback,
      lines: [
        {
          lineKey: "line-0",
          accountId: input.accountId ?? null,
          stockItemId: input.stockItemId ?? null,
          godownId: input.godownId ?? null,
          description: input.description ?? null,
          amountPaise: input.amountPaise ?? null,
          selectedCostCentreId: input.selectedCostCentreId ?? null,
          selectedProfitCentreId: input.selectedProfitCentreId ?? null,
          linkedSalesCostCentreId: input.linkedSalesCostCentreId ?? null,
          linkedSalesProfitCentreId: input.linkedSalesProfitCentreId ?? null,
        },
      ],
    },
    client,
  );

  const line = bundle.lines[0];
  if (!bundle.enabled || !line) {
    return {
      enabled: false,
      suggestion: { costCentre: null, profitCentre: null },
      warnings: [],
      aiUsed: false,
      tier: 0,
      canSaveAsRule: false,
      recommendedCostCentreNa: false,
      naReason: null,
      sharedOverheadNote: null,
      suggestedSplitTemplate: null,
      suggestedLedger: line?.suggestedLedger ?? null,
      suggestedGodown: line?.suggestedGodown ?? null,
      suggestedPaymentTermsDays:
        line?.suggestedPaymentTerms?.creditDays ?? null,
      suggestedDueDate: line?.suggestedPaymentTerms?.dueDate ?? null,
    };
  }

  return {
    enabled: true,
    suggestion: {
      costCentre: line.costCentre,
      profitCentre: line.profitCentre,
    },
    warnings: line.warnings,
    aiUsed: line.aiUsed,
    tier: line.tier,
    canSaveAsRule: line.canSaveAsRule,
    recommendedCostCentreNa: line.recommendedCostCentreNa,
    naReason: line.naReason,
    sharedOverheadNote: line.sharedOverheadNote,
    suggestedSplitTemplate: line.suggestedSplitTemplate,
    suggestedLedger: line.suggestedLedger,
    suggestedGodown: line.suggestedGodown,
    suggestedPaymentTermsDays: line.suggestedPaymentTerms?.creditDays ?? null,
    suggestedDueDate: line.suggestedPaymentTerms?.dueDate ?? null,
  };
}

/**
 * Algorithmic Data-Purity Auditor: verifies 100% referential integrity,
 * allocation sum accuracy, GL P&L reconciliation, and returns actionable
 * unallocated and mismatched transactions for 1-click batch tagging.
 */
export async function auditCpcIntegrity(
  scope: ReportScope,
  opts?: { fromDate?: IsoDate; toDate?: IsoDate; limit?: number },
  customClient?: Sql,
): Promise<CpcIntegrityAuditResult> {
  const client = customClient ?? pgClient;
  const fromDate = opts?.fromDate ?? scope.period.from;
  const toDate = opts?.toDate ?? scope.period.to;
  const limit = Math.min(Math.max(opts?.limit ?? 150, 10), 500);

  const recon = await verifyCpcGlReconciliation(
    scope,
    { fromDate, toDate },
    client,
  );
  const maxGlDiffPaise = recon.checks.reduce(
    (max, c) => (Math.abs(c.diffPaise) > Math.abs(max) ? c.diffPaise : max),
    0,
  );

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const settings = await getCpcSettingsInTx(tx, scope.companyId);
    if (!settings.effectiveEnabled) {
      return {
        enabled: false,
        fromDate,
        toDate,
        healthy: true,
        checks: {
          orphanAllocationsCount: 0,
          sumMismatchCount: 0,
          invalidProfitCentreCount: 0,
          glReconciliationDiffPaise: 0,
          glReconciliationDiff: "0.00" as Money,
          glReconciled: true,
        },
        summary: {
          unallocatedCount: 0,
          mismatchedCount: 0,
          totalActionableCount: 0,
          unallocatedVolume: "0.00" as Money,
          unallocatedVolumePaise: 0,
        },
        unallocatedItems: [],
        mismatchedItems: [],
      };
    }

    const unassignedPcId = await ensureUnassignedPcInTx(tx, scope.companyId);

    const [
      orphanRows,
      sumMismatchRows,
      invalidPcRows,
      groupRows,
      ccRows,
      pcRows,
      lineRows,
    ] = await Promise.all([
      tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt
        FROM cost_centre_allocation cca
        JOIN voucher v ON v.id = cca.voucher_id AND v.company_id = cca.company_id
        LEFT JOIN cost_centre cc ON cc.id = cca.cost_centre_id AND cc.company_id = cca.company_id
        LEFT JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
        WHERE cca.company_id = ${scope.companyId}::uuid
          AND cca.superseded_by IS NULL
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND v.date >= ${fromDate}::date
          AND v.date <= ${toDate}::date
          AND (cc.id IS NULL OR vl.id IS NULL)
      `),
      tx.execute<{ cnt: number }>(sql`
        WITH sums AS (
          SELECT
            cca.voucher_line_id,
            cca.cost_category_id,
            SUM(COALESCE(cca.amount_paise, 0))::bigint AS alloc_paise,
            ROUND(ABS(vl.debit - vl.credit) * 100)::bigint AS line_paise
          FROM cost_centre_allocation cca
          JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
          JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
          WHERE cca.company_id = ${scope.companyId}::uuid
            AND cca.superseded_by IS NULL
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND v.date >= ${fromDate}::date
            AND v.date <= ${toDate}::date
          GROUP BY cca.voucher_line_id, cca.cost_category_id, vl.debit, vl.credit
        )
        SELECT COUNT(*)::int AS cnt
        FROM sums
        WHERE ABS(alloc_paise - line_paise) > 1
      `),
      tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
        LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id AND pc.company_id = vl.company_id
        WHERE vl.company_id = ${scope.companyId}::uuid
          AND vl.profit_centre_id IS NOT NULL
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND v.date >= ${fromDate}::date
          AND v.date <= ${toDate}::date
          AND pc.id IS NULL
      `),
      tx.execute<{
        id: string;
        name: string;
        parent_id: string | null;
        nature: string;
        reserved_key: string | null;
        cost_centre_mode: string;
        profit_centre_mode: string;
        default_cost_centre_id: string | null;
        default_profit_centre_id: string | null;
      }>(sql`
        SELECT id::text, name, parent_id::text, nature, reserved_key,
          cost_centre_mode, profit_centre_mode,
          default_cost_centre_id::text, default_profit_centre_id::text
        FROM account_group
        WHERE company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{
        id: string;
        name: string;
        default_profit_centre_id: string | null;
        status: string;
      }>(sql`
        SELECT id::text, name, default_profit_centre_id::text, status
        FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{ id: string; name: string; is_system: boolean }>(sql`
        SELECT id::text, name, is_system
        FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid
      `),
      tx.execute<{
        voucher_id: string;
        voucher_line_id: string;
        voucher_number: string;
        voucher_type: string;
        date: string;
        party_name: string | null;
        account_id: string;
        ledger_name: string;
        account_group_id: string;
        nature: string;
        is_party: boolean;
        is_system: boolean;
        cost_centre_mode_override: string | null;
        profit_centre_mode_override: string | null;
        default_cost_centre_id: string | null;
        default_profit_centre_id: string | null;
        debit: string;
        credit: string;
        profit_centre_id: string | null;
        top_cc_id: string | null;
        alloc_count: number;
      }>(sql`
        SELECT
          v.id::text AS voucher_id,
          vl.id::text AS voucher_line_id,
          v.voucher_number,
          v.voucher_type,
          v.date::text,
          v.party_name,
          a.id::text AS account_id,
          COALESCE(vl.ledger_name, a.name) AS ledger_name,
          g.id::text AS account_group_id,
          g.nature,
          a.is_party,
          a.is_system,
          a.cost_centre_mode_override,
          a.profit_centre_mode_override,
          a.default_cost_centre_id::text,
          a.default_profit_centre_id::text,
          vl.debit::text,
          vl.credit::text,
          vl.profit_centre_id::text,
          (
            SELECT cca.cost_centre_id::text
            FROM cost_centre_allocation cca
            WHERE cca.company_id = vl.company_id
              AND cca.voucher_line_id = vl.id
              AND cca.superseded_by IS NULL
              AND cca.cost_centre_id IS NOT NULL
            ORDER BY cca.amount_paise DESC
            LIMIT 1
          ) AS top_cc_id,
          (
            SELECT COUNT(*)::int
            FROM cost_centre_allocation cca
            WHERE cca.company_id = vl.company_id
              AND cca.voucher_line_id = vl.id
              AND cca.superseded_by IS NULL
          ) AS alloc_count
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE vl.company_id = ${scope.companyId}::uuid
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND g.nature IN ('income', 'expense')
          AND v.date >= ${fromDate}::date
          AND v.date <= ${toDate}::date
        ORDER BY v.date DESC, v.created_at DESC
        LIMIT 1000
      `),
    ]);

    const groupMap = new Map<string, AccountGroupAnalysisNode>(
      groupRows.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          parentId: g.parent_id,
          nature: g.nature,
          reservedKey: g.reserved_key,
          costCentreMode:
            g.cost_centre_mode as AccountGroupAnalysisNode["costCentreMode"],
          profitCentreMode:
            g.profit_centre_mode as AccountGroupAnalysisNode["profitCentreMode"],
          defaultCostCentreId: g.default_cost_centre_id,
          defaultProfitCentreId: g.default_profit_centre_id,
        },
      ]),
    );
    const ccMap = new Map(ccRows.map((c) => [c.id, c]));
    const pcMap = new Map(pcRows.map((p) => [p.id, p]));

    const ccCountsByCtx = new Map<string, Map<string, number>>();
    const pcCountsByCtx = new Map<string, Map<string, number>>();
    for (const r of lineRows) {
      const ctxKey = `${r.account_id}|${(r.party_name ?? "").toLowerCase()}`;
      if (r.top_cc_id) {
        const m = ccCountsByCtx.get(ctxKey) ?? new Map<string, number>();
        m.set(r.top_cc_id, (m.get(r.top_cc_id) ?? 0) + 1);
        ccCountsByCtx.set(ctxKey, m);
      }
      if (r.profit_centre_id && r.profit_centre_id !== unassignedPcId) {
        const m = pcCountsByCtx.get(ctxKey) ?? new Map<string, number>();
        m.set(r.profit_centre_id, (m.get(r.profit_centre_id) ?? 0) + 1);
        pcCountsByCtx.set(ctxKey, m);
      }
    }

    const dominantOf = (
      m: Map<string, number> | undefined,
    ): { id: string; count: number; total: number; ratio: number } | null => {
      if (!m || m.size === 0) return null;
      let total = 0;
      let bestId = "";
      let bestCnt = 0;
      for (const [id, cnt] of m.entries()) {
        total += cnt;
        if (cnt > bestCnt) {
          bestId = id;
          bestCnt = cnt;
        }
      }
      return { id: bestId, count: bestCnt, total, ratio: bestCnt / total };
    };

    const unallocatedItems: CpcAuditIssueItem[] = [];
    const mismatchedItems: CpcAuditIssueItem[] = [];
    let unallocatedVolumePaise = 0;
    const applyFrom = settings.cpcApplyFromDate;

    for (const r of lineRows) {
      const dr = D(r.debit || "0");
      const cr = D(r.credit || "0");
      const amountPaise = parseInt(
        formatFixed(dr.minus(cr).abs().times(100), 0),
        10,
      );
      if (amountPaise <= 0) continue;

      const ledgerCfg: LedgerAnalysisConfig = {
        accountId: r.account_id,
        accountName: r.ledger_name,
        accountGroupId: r.account_group_id,
        nature: r.nature,
        isParty: r.is_party,
        isSystem: r.is_system,
        costCentreModeOverride:
          (r.cost_centre_mode_override as AnalysisMode | null) ?? null,
        profitCentreModeOverride:
          (r.profit_centre_mode_override as AnalysisMode | null) ?? null,
        defaultCostCentreId: r.default_cost_centre_id,
        defaultProfitCentreId: r.default_profit_centre_id,
      };
      const eff = resolveEffectiveAnalysisMode(ledgerCfg, groupMap);
      if (eff.isControlLedger) continue;

      const ctxKey = `${r.account_id}|${(r.party_name ?? "").toLowerCase()}`;
      const domCc = dominantOf(ccCountsByCtx.get(ctxKey));
      const domPc = dominantOf(pcCountsByCtx.get(ctxKey));

      const missingCc =
        settings.trackCostCentres &&
        eff.costCentreMode !== "none" &&
        r.alloc_count === 0;
      const missingPc =
        settings.trackProfitCentres &&
        eff.profitCentreMode !== "none" &&
        (!r.profit_centre_id || r.profit_centre_id === unassignedPcId);

      const isExemptByDate = Boolean(applyFrom && r.date < applyFrom);

      if ((missingCc || missingPc) && !isExemptByDate) {
        unallocatedVolumePaise += amountPaise;
        if (unallocatedItems.length < limit) {
          const sugCcId = eff.inheritedDefaultCostCentreId ?? domCc?.id ?? null;
          const sugPcId =
            (r.top_cc_id
              ? ccMap.get(r.top_cc_id)?.default_profit_centre_id
              : null) ??
            (sugCcId ? ccMap.get(sugCcId)?.default_profit_centre_id : null) ??
            eff.inheritedDefaultProfitCentreId ??
            domPc?.id ??
            settings.defaultProfitCentreId ??
            null;
          unallocatedItems.push({
            voucherId: r.voucher_id,
            voucherLineId: r.voucher_line_id,
            voucherNumber: r.voucher_number,
            voucherType: r.voucher_type,
            date: r.date as IsoDate,
            partyName: r.party_name,
            ledgerName: r.ledger_name,
            accountId: r.account_id,
            amount: paiseToMoney(amountPaise),
            amountPaise,
            kind: "unallocated",
            missingCostCentre: missingCc,
            missingProfitCentre: missingPc,
            currentCostCentreId: r.top_cc_id,
            currentCostCentreName: r.top_cc_id
              ? (ccMap.get(r.top_cc_id)?.name ?? null)
              : null,
            currentProfitCentreId:
              r.profit_centre_id && r.profit_centre_id !== unassignedPcId
                ? r.profit_centre_id
                : null,
            currentProfitCentreName:
              r.profit_centre_id && r.profit_centre_id !== unassignedPcId
                ? (pcMap.get(r.profit_centre_id)?.name ?? null)
                : null,
            suggestedCostCentreId: missingCc ? sugCcId : null,
            suggestedCostCentreName:
              missingCc && sugCcId ? (ccMap.get(sugCcId)?.name ?? null) : null,
            suggestedProfitCentreId: missingPc ? sugPcId : null,
            suggestedProfitCentreName:
              missingPc && sugPcId ? (pcMap.get(sugPcId)?.name ?? null) : null,
            reason:
              missingCc && missingPc
                ? "Missing Cost Centre & Profit Centre"
                : missingCc
                  ? "Missing Cost Centre"
                  : "Missing Profit Centre",
          });
        }
        continue;
      }

      if (mismatchedItems.length < limit) {
        let mismatchReason: string | null = null;
        let sugCcId: string | null = null;
        let sugPcId: string | null = null;

        if (
          r.top_cc_id &&
          domCc &&
          domCc.total >= 3 &&
          domCc.ratio >= 0.8 &&
          domCc.id !== r.top_cc_id
        ) {
          sugCcId = domCc.id;
          const expectedName = ccMap.get(domCc.id)?.name ?? "usual centre";
          mismatchReason = `Usually allocated to ${expectedName} (${parseInt(formatFixed(D(domCc.ratio).times(100), 0), 10)}% of ${domCc.total} postings)`;
        } else if (
          r.top_cc_id &&
          r.profit_centre_id &&
          r.profit_centre_id !== unassignedPcId
        ) {
          const linkedPcId = ccMap.get(r.top_cc_id)?.default_profit_centre_id;
          if (linkedPcId && linkedPcId !== r.profit_centre_id) {
            sugPcId = linkedPcId;
            const expectedPcName = pcMap.get(linkedPcId)?.name ?? "linked PC";
            mismatchReason = `Cost centre maps to ${expectedPcName}, not ${pcMap.get(r.profit_centre_id)?.name ?? "current PC"}`;
          } else if (
            domPc &&
            domPc.total >= 3 &&
            domPc.ratio >= 0.8 &&
            domPc.id !== r.profit_centre_id
          ) {
            sugPcId = domPc.id;
            const expectedPcName = pcMap.get(domPc.id)?.name ?? "usual PC";
            mismatchReason = `Usually allocated to ${expectedPcName} (${parseInt(formatFixed(D(domPc.ratio).times(100), 0), 10)}% of ${domPc.total} postings)`;
          }
        }

        if (mismatchReason) {
          mismatchedItems.push({
            voucherId: r.voucher_id,
            voucherLineId: r.voucher_line_id,
            voucherNumber: r.voucher_number,
            voucherType: r.voucher_type,
            date: r.date as IsoDate,
            partyName: r.party_name,
            ledgerName: r.ledger_name,
            accountId: r.account_id,
            amount: paiseToMoney(amountPaise),
            amountPaise,
            kind: "mismatch",
            missingCostCentre: false,
            missingProfitCentre: false,
            currentCostCentreId: r.top_cc_id,
            currentCostCentreName: r.top_cc_id
              ? (ccMap.get(r.top_cc_id)?.name ?? null)
              : null,
            currentProfitCentreId:
              r.profit_centre_id && r.profit_centre_id !== unassignedPcId
                ? r.profit_centre_id
                : null,
            currentProfitCentreName:
              r.profit_centre_id && r.profit_centre_id !== unassignedPcId
                ? (pcMap.get(r.profit_centre_id)?.name ?? null)
                : null,
            suggestedCostCentreId: sugCcId,
            suggestedCostCentreName: sugCcId
              ? (ccMap.get(sugCcId)?.name ?? null)
              : null,
            suggestedProfitCentreId: sugPcId,
            suggestedProfitCentreName: sugPcId
              ? (pcMap.get(sugPcId)?.name ?? null)
              : null,
            reason: mismatchReason,
          });
        }
      }
    }

    const orphanAllocationsCount = orphanRows[0]?.cnt ?? 0;
    const sumMismatchCount = sumMismatchRows[0]?.cnt ?? 0;
    const invalidProfitCentreCount = invalidPcRows[0]?.cnt ?? 0;
    const healthy =
      orphanAllocationsCount === 0 &&
      sumMismatchCount === 0 &&
      invalidProfitCentreCount === 0 &&
      recon.reconciled;

    return {
      enabled: true,
      fromDate,
      toDate,
      healthy,
      checks: {
        orphanAllocationsCount,
        sumMismatchCount,
        invalidProfitCentreCount,
        glReconciliationDiffPaise: maxGlDiffPaise,
        glReconciliationDiff: paiseToMoney(maxGlDiffPaise),
        glReconciled: recon.reconciled,
      },
      summary: {
        unallocatedCount: unallocatedItems.length,
        mismatchedCount: mismatchedItems.length,
        totalActionableCount: unallocatedItems.length + mismatchedItems.length,
        unallocatedVolume: paiseToMoney(unallocatedVolumePaise),
        unallocatedVolumePaise,
      },
      unallocatedItems,
      mismatchedItems,
    };
  });
}

/**
 * Learn-Once Pattern: Promotes an accepted AI suggestion into a deterministic
 * Tier 0 rule (`cpc_derivation_rule`) so future identical lines resolve at ₹0 / 0ms.
 */
export async function saveLearnedCpcRule(
  scope: ReportScope,
  input: {
    ruleName: string;
    voucherType?: string | null;
    accountId?: string | null;
    partyAccountId?: string | null;
    stockItemId?: string | null;
    stockGroupId?: string | null;
    costCentreId?: string | null;
    profitCentreId?: string | null;
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.hasDerivationRuleTable) {
      throw new CpcValidationError(
        "Database migration for Learned Derivation Rules is pending. Run production migrations first.",
        "CPC_MIGRATION_PENDING",
      );
    }
    const rows = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_derivation_rule (
        company_id, rule_name, voucher_type, account_id, party_account_id,
        stock_item_id, stock_group_id, cost_centre_id, profit_centre_id,
        source, created_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${input.ruleName.trim().slice(0, 120) || "Learned Classification Rule"},
        ${input.voucherType ?? null},
        ${input.accountId ?? null}::uuid,
        ${input.partyAccountId ?? null}::uuid,
        ${input.stockItemId ?? null}::uuid,
        ${input.stockGroupId ?? null}::uuid,
        ${input.costCentreId ?? null}::uuid,
        ${input.profitCentreId ?? null}::uuid,
        'learned',
        ${scope.userId}
      )
      RETURNING id::text
    `);

    if (input.costCentreId) {
      await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
        voucherType: input.voucherType ?? "*",
        partyAccountId: input.partyAccountId ?? null,
        accountId: input.accountId ?? null,
        stockItemId: input.stockItemId ?? null,
        stockGroupId: input.stockGroupId ?? null,
        suggestedField: "cost_centre",
        suggestedTargetId: input.costCentreId,
        suggestedLabel: input.ruleName,
      });
    }
    if (input.profitCentreId) {
      await recordCpcBehaviorPatternInTx(tx, scope.companyId, {
        voucherType: input.voucherType ?? "*",
        partyAccountId: input.partyAccountId ?? null,
        accountId: input.accountId ?? null,
        stockItemId: input.stockItemId ?? null,
        stockGroupId: input.stockGroupId ?? null,
        suggestedField: "profit_centre",
        suggestedTargetId: input.profitCentreId,
        suggestedLabel: input.ruleName,
      });
    }

    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `rule:${rows[0]!.id}`,
      eventType: "RULE_CREATED_OR_PROMOTED",
      causalSeq: CAUSAL_EVENT_SEQ.RULE_CREATED_OR_PROMOTED,
      category: "intelligence",
      costCentreId: input.costCentreId ?? null,
      profitCentreId: input.profitCentreId ?? null,
      summary: `Promoted learned rule "${input.ruleName.trim().slice(0, 120) || "Learned Classification Rule"}" to Tier 0`,
      entityRefs: { ruleName: input.ruleName },
      actorType: "user",
    });

    return { id: rows[0]!.id };
  });
}

export interface BatchUnallocatedProposal {
  voucherLineId: string;
  voucherId: string;
  voucherNumber: string;
  ledgerName: string;
  amount: Money;
  suggestedCostCentreId: string | null;
  suggestedCostCentreName: string | null;
  suggestedProfitCentreId: string | null;
  suggestedProfitCentreName: string | null;
  rationale: string;
  source: "deterministic" | "gemini-4-hydrogen";
}

/**
 * One-Click AI Unallocated Queue Resolver:
 * Batches genuinely unallocated P&L transactions in a single Gemini 4 Hydrogen call
 * with graceful deterministic fallback.
 */
export async function batchResolveUnallocatedWithAi(
  scope: ReportScope,
  opts?: { fromDate?: IsoDate; toDate?: IsoDate; limit?: number },
  customClient?: Sql,
): Promise<{ proposals: BatchUnallocatedProposal[]; aiUsed: boolean }> {
  const client = customClient ?? pgClient;
  const audit = await auditCpcIntegrity(scope, opts, client);
  if (!audit.enabled || audit.unallocatedItems.length === 0) {
    return { proposals: [], aiUsed: false };
  }

  const proposals: BatchUnallocatedProposal[] = audit.unallocatedItems
    .slice(0, 40)
    .map((item) => ({
      voucherLineId: item.voucherLineId,
      voucherId: item.voucherId,
      voucherNumber: item.voucherNumber,
      ledgerName: item.ledgerName,
      amount: item.amount,
      suggestedCostCentreId: item.suggestedCostCentreId,
      suggestedCostCentreName: item.suggestedCostCentreName,
      suggestedProfitCentreId: item.suggestedProfitCentreId,
      suggestedProfitCentreName: item.suggestedProfitCentreName,
      rationale: item.reason || "Pattern-matched from account & party context",
      source: "deterministic" as const,
    }));

  const unresolved = proposals.filter(
    (p) => !p.suggestedCostCentreId && !p.suggestedProfitCentreId,
  );
  if (unresolved.length === 0) {
    return { proposals, aiUsed: false };
  }

  let aiUsed = false;
  try {
    const router = getAiProviderRouter();
    if (router.getActiveModelMeta().isCloud) {
      const refDate = opts?.toDate ?? scope.period.to;
      const { masters, quotaAllowed } = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const caps = await getCpcSchemaCapsInTx(tx);
          const quota = await checkAndConsumeAiDailyQuotaInTx(
            tx,
            scope.companyId,
            350,
            caps,
          );
          if (!quota.allowed) {
            return { masters: { ccs: [], pcs: [] }, quotaAllowed: false };
          }
          const [ccs, pcs] = await Promise.all([
            tx.execute<{
              id: string;
              name: string;
              status: string;
              valid_from: string | null;
              valid_to: string | null;
              lifecycle_state: string;
              lock_actual_primary_costs: boolean;
              lock_actual_revenues: boolean;
            }>(sql`
              SELECT id::text, name, status, valid_from::text, valid_to::text,
                ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
                ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
                ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues
              FROM cost_centre
              WHERE company_id = ${scope.companyId}::uuid AND status = 'active'
              LIMIT 40
            `),
            tx.execute<{
              id: string;
              name: string;
              status: string;
              valid_from: string | null;
              valid_to: string | null;
              lifecycle_state: string;
              lock_actual_primary_costs: boolean;
              lock_actual_revenues: boolean;
            }>(sql`
              SELECT id::text, name, status, valid_from::text, valid_to::text,
                ${caps.costCentreLifecycle ? sql`COALESCE(lifecycle_state, 'ACTIVE')` : sql`'ACTIVE'`} AS lifecycle_state,
                ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_primary_costs, false)` : sql`false`} AS lock_actual_primary_costs,
                ${caps.costCentreLifecycle ? sql`COALESCE(lock_actual_revenues, false)` : sql`false`} AS lock_actual_revenues
              FROM profit_centre
              WHERE company_id = ${scope.companyId}::uuid AND status = 'active' AND is_system = false
              LIMIT 40
            `),
          ]);
          const validCcs = ccs.filter(
            (c) =>
              c.lifecycle_state.toUpperCase() === "ACTIVE" &&
              !c.lock_actual_primary_costs &&
              isCentreSelectableOnDate(
                {
                  status: c.status,
                  validFrom: c.valid_from,
                  validTo: c.valid_to,
                },
                refDate,
              ).selectable,
          );
          const validPcs = pcs.filter(
            (p) =>
              p.lifecycle_state.toUpperCase() === "ACTIVE" &&
              !p.lock_actual_primary_costs &&
              isCentreSelectableOnDate(
                {
                  status: p.status,
                  validFrom: p.valid_from,
                  validTo: p.valid_to,
                },
                refDate,
              ).selectable,
          );
          return {
            masters: {
              ccs: validCcs.map((c) => ({ id: c.id, name: c.name })),
              pcs: validPcs.map((p) => ({ id: p.id, name: p.name })),
            },
            quotaAllowed: true,
          };
        },
      );

      if (quotaAllowed && (masters.ccs.length > 0 || masters.pcs.length > 0)) {
        const batchPrompt = [
          "Classify these unallocated Indian accounting lines in batch.",
          'Return STRICT JSON array: [{"voucherLineId": string, "costCentreId": string|null, "profitCentreId": string|null, "rationale": string}]',
          `CostCentres: ${JSON.stringify(masters.ccs)}`,
          `ProfitCentres: ${JSON.stringify(masters.pcs)}`,
          `Lines: ${JSON.stringify(unresolved.map((u) => ({ voucherLineId: u.voucherLineId, ledger: redactForAiPrompt(u.ledgerName) })))}`,
        ].join("\n");

        const completion = await Promise.race([
          router.complete(
            [
              {
                role: "system",
                content:
                  "You are an Indian CA/CMA classifier powered by Gemini 4 Hydrogen. Output JSON array only.",
              },
              { role: "user", content: batchPrompt },
            ],
            undefined,
            { role: "fast", temperature: 0, maxTokens: 350 },
          ),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);

        if (completion?.text) {
          const match = completion.text.match(/\[[\s\S]*\]/);
          if (match) {
            const arr = JSON.parse(match[0]) as Array<{
              voucherLineId?: string;
              costCentreId?: string | null;
              profitCentreId?: string | null;
              rationale?: string;
            }>;
            const ccNameById = new Map(masters.ccs.map((c) => [c.id, c.name]));
            const pcNameById = new Map(masters.pcs.map((p) => [p.id, p.name]));
            for (const item of arr) {
              const target = proposals.find(
                (p) => p.voucherLineId === item.voucherLineId,
              );
              if (!target) continue;
              if (item.costCentreId && ccNameById.has(item.costCentreId)) {
                target.suggestedCostCentreId = item.costCentreId;
                target.suggestedCostCentreName =
                  ccNameById.get(item.costCentreId) ?? null;
                target.source = "gemini-4-hydrogen";
                aiUsed = true;
              }
              if (item.profitCentreId && pcNameById.has(item.profitCentreId)) {
                target.suggestedProfitCentreId = item.profitCentreId;
                target.suggestedProfitCentreName =
                  pcNameById.get(item.profitCentreId) ?? null;
                target.source = "gemini-4-hydrogen";
                aiUsed = true;
              }
              if (item.rationale) {
                target.rationale = redactForAiPrompt(item.rationale).slice(
                  0,
                  140,
                );
              }
            }
          }
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return { proposals, aiUsed };
}

export interface GroundedCfoInsight {
  headline: string;
  insights: Array<{
    title: string;
    detail: string;
    severity: "info" | "positive" | "warning";
  }>;
  reconciledToGl: boolean;
  glVariance: Money;
  aiUsed: boolean;
}

/**
 * Grounded AI Management Accountant / CFO Insights Panel:
 * Runs ONLY on verified SQL-reconciled figures passed as structured context.
 */
export interface PeriodEndAllocationDraftSuggestion {
  hasUnallocatedOverhead: boolean;
  recommendedDriver: "revenue" | "direct_cost" | "equal";
  suggestedCycleName: string;
  periodMonth: string;
  senderCentres: Array<{
    id: string;
    name: string;
    poolAmount: Money;
    poolPaise: number;
  }>;
  receivers: Array<{
    costCentreId: string;
    costCentreName: string;
    sharePercent: string;
    estimatedAmount: Money;
    estimatedPaise: number;
  }>;
  rationale: string;
  aiUsed: boolean;
  isDraftOnly: true;
}

/**
 * Tier-0 + Gemini 4 Hydrogen period-end close advisor.
 * Detects unallocated shared overhead cost centres and returns a DRAFT
 * allocation cycle proposal (Revenue / Direct Cost / Equal Split) for review.
 * Never auto-posts or mutates ledger entries.
 */
export async function suggestPeriodEndAllocationDraft(
  scope: ReportScope,
  opts?: {
    fromDate?: IsoDate;
    toDate?: IsoDate;
    preferredDriver?: "revenue" | "direct_cost" | "equal";
  },
  customClient?: Sql,
): Promise<PeriodEndAllocationDraftSuggestion> {
  const client = customClient ?? pgClient;
  const fromDate = opts?.fromDate ?? scope.period.from;
  const toDate = opts?.toDate ?? scope.period.to;
  const periodMonth = toDate.slice(0, 7);

  const [ccSummary, recon] = await Promise.all([
    getCostCentreSummaryReport(scope, { fromDate, toDate }, client),
    verifyCpcGlReconciliation(scope, { fromDate, toDate }, client),
  ]);

  const postingsOnly = ccSummary.rows.filter(
    (r) =>
      r.id !== "unallocated" &&
      (r.nodeType ?? r.cells.nodeType?.value) !== "GROUP_ROLLUP",
  );

  // Identify support/overhead CCs flagged by health diagnostics or carrying unallocated cost > 0 without revenue
  const diagIds = new Set(
    (recon.diagnostics ?? [])
      .filter((d) => d.id.startsWith("unalloc-oh-"))
      .map((d) => d.id.replace("unalloc-oh-", "")),
  );

  const senderCandidates = postingsOnly.filter((r) => {
    const costPaise = r.cells.rolledNetCost?.paise ?? 0;
    const revPaise = r.cells.revenue?.paise ?? 0;
    const allocOutPaise = r.cells.allocatedOverheadsOut?.paise ?? 0;
    return (
      (diagIds.has(r.id) || (costPaise > 0 && revPaise === 0)) &&
      allocOutPaise === 0
    );
  });

  if (senderCandidates.length === 0) {
    return {
      hasUnallocatedOverhead: false,
      recommendedDriver: "revenue",
      suggestedCycleName: `Overhead Absorption ${periodMonth}`,
      periodMonth,
      senderCentres: [],
      receivers: [],
      rationale:
        "No unallocated shared overhead cost centres detected for this period.",
      aiUsed: false,
      isDraftOnly: true,
    };
  }

  const senderIdSet = new Set(senderCandidates.map((s) => s.id));
  const receiverCandidates = postingsOnly.filter((r) => {
    if (senderIdSet.has(r.id)) return false;
    const revPaise = r.cells.revenue?.paise ?? 0;
    const costPaise = r.cells.rolledNetCost?.paise ?? 0;
    return revPaise > 0 || costPaise > 0;
  });

  const targetReceivers =
    receiverCandidates.length > 0
      ? receiverCandidates
      : postingsOnly.filter((r) => !senderIdSet.has(r.id));

  const totalPoolPaise = senderCandidates.reduce(
    (sum, s) => sum + Math.max(0, s.cells.rolledNetCost?.paise ?? 0),
    0,
  );

  if (targetReceivers.length === 0 || totalPoolPaise <= 0) {
    return {
      hasUnallocatedOverhead: true,
      recommendedDriver: "equal",
      suggestedCycleName: `Overhead Absorption ${periodMonth}`,
      periodMonth,
      senderCentres: senderCandidates.map((s) => ({
        id: s.id,
        name: s.cells.name?.text.trim() ?? "Shared CC",
        poolAmount: paiseToMoney(
          Math.max(0, s.cells.rolledNetCost?.paise ?? 0),
        ),
        poolPaise: Math.max(0, s.cells.rolledNetCost?.paise ?? 0),
      })),
      receivers: [],
      rationale:
        "Shared overhead balance found, but no active receiving revenue/operating cost centres exist yet.",
      aiUsed: false,
      isDraftOnly: true,
    };
  }

  const totalRevAcrossReceivers = targetReceivers.reduce(
    (sum, r) => sum + Math.max(0, r.cells.revenue?.paise ?? 0),
    0,
  );
  const totalCostAcrossReceivers = targetReceivers.reduce(
    (sum, r) => sum + Math.max(0, r.cells.rolledNetCost?.paise ?? 0),
    0,
  );

  const driver: "revenue" | "direct_cost" | "equal" =
    opts?.preferredDriver ??
    (totalRevAcrossReceivers > 0
      ? "revenue"
      : totalCostAcrossReceivers > 0
        ? "direct_cost"
        : "equal");

  const weights = targetReceivers.map((r) => {
    if (driver === "revenue")
      return D(Math.max(0, r.cells.revenue?.paise ?? 0));
    if (driver === "direct_cost")
      return D(Math.max(0, r.cells.rolledNetCost?.paise ?? 0));
    return D(1);
  });
  const totalWeight = weights.reduce((acc, w) => acc.plus(w), D(0));
  const safeWeights = totalWeight.gt(0)
    ? weights
    : targetReceivers.map(() => D(1));
  const splitWeightItems = targetReceivers.map((r, idx) => ({
    costCentreId: r.id,
    costCentreName: r.cells.name?.text.trim() ?? "Cost Centre",
    weight: safeWeights[idx]!.toString(),
  }));
  const splitResults = splitAmountPaise(totalPoolPaise, splitWeightItems);
  const safeWeightSum = safeWeights.reduce((acc, w) => acc.plus(w), D(0));

  const receivers = targetReceivers.map((r, idx) => {
    const estPaise = splitResults[idx]?.amountPaise ?? 0;
    const sharePct = safeWeightSum.gt(0)
      ? formatFixed(safeWeights[idx]!.div(safeWeightSum).times(100), 2)
      : "0.00";
    return {
      costCentreId: r.id,
      costCentreName: r.cells.name?.text.trim() ?? "Cost Centre",
      sharePercent: sharePct,
      estimatedAmount: paiseToMoney(estPaise),
      estimatedPaise: estPaise,
    };
  });

  const senderCentres = senderCandidates.map((s) => {
    const p = Math.max(0, s.cells.rolledNetCost?.paise ?? 0);
    return {
      id: s.id,
      name: s.cells.name?.text.trim() ?? "Overhead CC",
      poolAmount: paiseToMoney(p),
      poolPaise: p,
    };
  });

  const driverLabel =
    driver === "revenue"
      ? "Revenue Share"
      : driver === "direct_cost"
        ? "Direct Cost Share"
        : "Equal Split";
  let rationale = `Draft allocation of ₹${paiseToMoney(totalPoolPaise)} from ${senderCentres.map((s) => s.name).join(", ")} across ${receivers.length} operating cost centre(s) using ${driverLabel} preserves company EBIT cleanly.`;
  let aiUsed = false;

  try {
    const router = getAiProviderRouter();
    if (router.getActiveModelMeta().isCloud) {
      const ctx = {
        senders: senderCentres.map((s) => ({
          name: s.name,
          amount: s.poolAmount,
        })),
        receivers: receivers.map((r) => ({
          name: r.costCentreName,
          sharePercent: r.sharePercent,
          amount: r.estimatedAmount,
        })),
        driver: driverLabel,
      };
      const completion = await Promise.race([
        router.complete(
          [
            {
              role: "system",
              content:
                "You are an Indian CMA advisor powered by Gemini 4 Hydrogen. Write ONE concise sentence recommending this DRAFT overhead allocation cycle, citing ONLY numbers present in the JSON context. Return plain text only.",
            },
            { role: "user", content: JSON.stringify(ctx) },
          ],
          undefined,
          { role: "fast", temperature: 0, maxTokens: 120 },
        ),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      if (completion?.text?.trim()) {
        rationale = completion.text.trim().slice(0, 320);
        aiUsed = true;
      }
    }
  } catch {
    // Graceful deterministic fallback
  }

  return {
    hasUnallocatedOverhead: true,
    recommendedDriver: driver,
    suggestedCycleName: `${senderCentres[0]?.name ?? "Shared"} Overhead Absorption (${periodMonth})`,
    periodMonth,
    senderCentres,
    receivers,
    rationale,
    aiUsed,
    isDraftOnly: true,
  };
}

export async function generateGroundedCfoInsights(
  scope: ReportScope,
  opts?: { fromDate?: IsoDate; toDate?: IsoDate },
  customClient?: Sql,
): Promise<GroundedCfoInsight> {
  const client = customClient ?? pgClient;
  const [pcPnl, ccSummary, recon, unitEcon] = await Promise.all([
    getProfitCentrePnlReport(scope, opts, client),
    getCostCentreSummaryReport(scope, opts, client),
    verifyCpcGlReconciliation(scope, opts, client),
    getProfitCentreUnitEconomics(scope, opts, client),
  ]);

  const invReclassRow = (recon.excludedSchedule ?? []).find(
    (e) => e.category === "INVENTORY_RECLASSIFICATION",
  );

  const fallbackInsights: GroundedCfoInsight["insights"] = [
    {
      title: "GL Reconciliation Status",
      detail: recon.reconciled
        ? `Books are 100% reconciled to General Ledger (₹0.00 variance across ${recon.checks.length} checks).`
        : `Detected GL reconciliation variance of ₹${recon.variance}. Review unallocated or mismatched postings.`,
      severity: recon.reconciled ? "positive" : "warning",
    },
    ...(invReclassRow
      ? [
          {
            title: "Perpetual Inventory Safely Isolated",
            detail: `₹${invReclassRow.grossDebit} of stock purchase reclassification across ${invReclassRow.voucherCount} voucher(s) is cleanly excluded from departmental P&L.`,
            severity: "info" as const,
          },
        ]
      : []),
    ...(recon.diagnostics ?? []).slice(0, 1).map((d) => ({
      title: d.title,
      detail: d.detail,
      severity: "warning" as const,
    })),
    ...pcPnl.rows.slice(0, 2).map((r) => ({
      title: `Profit Centre: ${r.cells.profitCentre?.text ?? "Vertical"}`,
      detail: `Revenue ${r.cells.revenue?.text ?? "₹0.00"} | Net Profit ${r.cells.netProfit?.text ?? "₹0.00"} (${r.cells.margin?.text ?? "0.0%"})`,
      severity: "info" as const,
    })),
  ];

  try {
    const router = getAiProviderRouter();
    if (router.getActiveModelMeta().isCloud) {
      const groundedContext = {
        reconciled: recon.reconciled,
        glVariance: recon.variance,
        excludedInventoryReclass: invReclassRow?.grossDebit ?? "0.00",
        closingStockValue: unitEcon.totals.closingStockValue,
        diagnostics: (recon.diagnostics ?? []).map((d) => d.detail),
        profitCentres: pcPnl.rows.slice(0, 10).map((r) => ({
          name: r.cells.profitCentre?.text,
          revenue: r.cells.revenue?.text,
          grossProfit: r.cells.grossProfit?.text,
          netProfit: r.cells.netProfit?.text,
          margin: r.cells.margin?.text,
        })),
        unitEconomicsTop: unitEcon.rows.slice(0, 6).map((u) => ({
          item: u.itemName,
          qtySold: u.netQtySold,
          asp: u.avgSellingPrice,
          avgCost: u.avgCostPerUnit,
          gpPerUnit: u.grossProfitPerUnit,
          closingValue: u.closingStockValue,
        })),
        costCentres: ccSummary.rows.slice(0, 10).map((r) => ({
          name: r.cells.name?.text,
          nodeType: r.nodeType,
          netCost: r.cells.rolledNetCost?.text,
          budget: r.cells.budget?.text,
          variance: r.cells.variance?.text,
        })),
      };

      const completion = await Promise.race([
        router.complete(
          [
            {
              role: "system",
              content:
                'You are an Indian CFO/CMA advisor powered by Gemini 4 Hydrogen. Strictly cite ONLY numbers present in the JSON context. Never invent figures. Output strict JSON: {"headline": string, "insights": [{"title": string, "detail": string, "severity": "info"|"positive"|"warning"}]}',
            },
            { role: "user", content: JSON.stringify(groundedContext) },
          ],
          undefined,
          { role: "fast", temperature: 0, maxTokens: 400 },
        ),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);

      if (completion?.text) {
        const m = completion.text.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]) as {
            headline?: string;
            insights?: Array<{
              title: string;
              detail: string;
              severity: "info" | "positive" | "warning";
            }>;
          };
          if (parsed.headline && Array.isArray(parsed.insights)) {
            return {
              headline: parsed.headline,
              insights: parsed.insights.slice(0, 4),
              reconciledToGl: recon.reconciled,
              glVariance: recon.variance,
              aiUsed: true,
            };
          }
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return {
    headline: recon.reconciled
      ? "Reconciled Controlling Summary"
      : "Reconciliation Attention Needed",
    insights: fallbackInsights,
    reconciledToGl: recon.reconciled,
    glVariance: recon.variance,
    aiUsed: false,
  };
}
