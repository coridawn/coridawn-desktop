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
  type SelectableCentreRef,
} from "./derivation";
import {
  ensureUnassignedPcInTx,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
} from "./masters";
import { paiseToMoney } from "./split-rounding";
import { verifyCpcGlReconciliation } from "./reports";
import type { AnalysisMode } from "./types";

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
  description: z.string().max(300).optional().nullable(),
  selectedCostCentreId: z.string().uuid().optional().nullable(),
  selectedProfitCentreId: z.string().uuid().optional().nullable(),
  documentDefaultCostCentreId: z.string().uuid().optional().nullable(),
  documentDefaultProfitCentreId: z.string().uuid().optional().nullable(),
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

function redactForAiPrompt(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\b[0-9A-Z]{15}\b/g, "[ID]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]")
    .replace(/\b\d{5,}\b/g, "[NUM]")
    .trim()
    .slice(0, 180);
}

function formatConfidenceLabel(
  source: "rule" | "history" | "ai",
  confidence: number,
  matchCount?: number,
  totalCount?: number,
): string {
  if (source === "history" && matchCount && totalCount) {
    const pct = parseInt(
      formatFixed(D(matchCount).div(totalCount).times(100), 0),
      10,
    );
    return `${pct}% of ${totalCount} prior bills`;
  }
  if (source === "ai") return "AI suggested";
  return `${parseInt(formatFixed(D(confidence).times(100), 0), 10)}% rule match`;
}

/**
 * Deterministic master-default + historical consensus + mistake/anomaly detector,
 * with optional zero-PII AI fallback via @coridawn/ai when configured.
 */
export async function inferLineCpcIntelligence(
  scope: ReportScope,
  rawInput: InferCpcIntelligenceInput,
  customClient?: Sql,
): Promise<CpcIntelligenceResult> {
  const input = inferCpcIntelligenceInputSchema.parse(rawInput);
  const client = customClient ?? pgClient;

  const deterministic = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const settings = await getCpcSettingsInTx(tx, scope.companyId);
      if (!settings.effectiveEnabled) {
        return {
          enabled: false,
          settings,
          costCentres: [] as SelectableCentreRef[],
          profitCentres: [] as SelectableCentreRef[],
          suggestedCc: null as CpcDimensionSuggestion | null,
          suggestedPc: null as CpcDimensionSuggestion | null,
          warnings: [] as CpcMistakeWarning[],
          ledgerName: null as string | null,
          itemName: null as string | null,
        };
      }

      const [ccRows, pcRows, ccAccess, pcAccess] = await Promise.all([
        tx.execute<{
          id: string;
          name: string;
          code: string | null;
          type: string;
          status: string;
          valid_from: string | null;
          valid_to: string | null;
          default_profit_centre_id: string | null;
        }>(sql`
          SELECT id::text, name, code, type, status, valid_from::text, valid_to::text,
            default_profit_centre_id::text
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
        }>(sql`
          SELECT id::text, name, code, status, valid_from::text, valid_to::text, is_system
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
      ]);

      const selectableCcs = ccRows
        .filter(
          (c) =>
            (!ccAccess.restricted || ccAccess.allowedIds.has(c.id)) &&
            isCentreSelectableOnDate(
              {
                status: c.status,
                validFrom: c.valid_from,
                validTo: c.valid_to,
              },
              input.postingDate,
            ).selectable,
        )
        .map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          status: c.status,
          validFrom: c.valid_from,
          validTo: c.valid_to,
          defaultProfitCentreId: c.default_profit_centre_id,
          type: c.type,
        }));
      const selectablePcs = pcRows
        .filter(
          (p) =>
            (!pcAccess.restricted || pcAccess.allowedIds.has(p.id)) &&
            isCentreSelectableOnDate(
              {
                status: p.status,
                validFrom: p.valid_from,
                validTo: p.valid_to,
                isSystem: p.is_system,
              },
              input.postingDate,
            ).selectable,
        )
        .map((p) => ({
          id: p.id,
          name: p.name,
          code: p.code,
          status: p.status,
          validFrom: p.valid_from,
          validTo: p.valid_to,
          isSystem: p.is_system,
        }));

      const ccById = new Map(selectableCcs.map((c) => [c.id, c]));
      const pcById = new Map(selectablePcs.map((p) => [p.id, p]));

      // Load master defaults for item, party, and account
      let itemDefCc: string | null = null;
      let itemDefPc: string | null = null;
      let stockGroupDefCc: string | null = null;
      let stockGroupDefPc: string | null = null;
      let itemName: string | null = null;

      if (input.stockItemId) {
        const rows = await tx.execute<{
          name: string;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
          sg_cc: string | null;
          sg_pc: string | null;
        }>(sql`
          SELECT i.name, i.default_cost_centre_id::text, i.default_profit_centre_id::text,
            sg.default_cost_centre_id::text AS sg_cc, sg.default_profit_centre_id::text AS sg_pc
          FROM stock_item i
          LEFT JOIN stock_group sg ON sg.id = i.stock_group_id AND sg.company_id = i.company_id
          WHERE i.company_id = ${scope.companyId}::uuid AND i.id = ${input.stockItemId}::uuid
          LIMIT 1
        `);
        if (rows[0]) {
          itemName = rows[0].name;
          itemDefCc = rows[0].default_cost_centre_id;
          itemDefPc = rows[0].default_profit_centre_id;
          stockGroupDefCc = rows[0].sg_cc;
          stockGroupDefPc = rows[0].sg_pc;
        }
      }

      const acctIds = [input.accountId, input.partyAccountId].filter(
        (x): x is string => Boolean(x),
      );
      const acctDefaults = new Map<
        string,
        {
          name: string;
          ccId: string | null;
          pcId: string | null;
          grpCcId: string | null;
          grpPcId: string | null;
        }
      >();
      if (acctIds.length > 0) {
        const rows = await tx.execute<{
          id: string;
          name: string;
          default_cost_centre_id: string | null;
          default_profit_centre_id: string | null;
          grp_cc: string | null;
          grp_pc: string | null;
        }>(sql`
          SELECT a.id::text, a.name,
            a.default_cost_centre_id::text, a.default_profit_centre_id::text,
            g.default_cost_centre_id::text AS grp_cc, g.default_profit_centre_id::text AS grp_pc
          FROM account a
          JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
          WHERE a.company_id = ${scope.companyId}::uuid
            AND a.id IN (${sql.join(acctIds.map((id) => sql`${id}::uuid`), sql`, `)})
        `);
        for (const r of rows) {
          acctDefaults.set(r.id, {
            name: r.name,
            ccId: r.default_cost_centre_id,
            pcId: r.default_profit_centre_id,
            grpCcId: r.grp_cc,
            grpPcId: r.grp_pc,
          });
        }
      }

      const ledgerMeta = input.accountId
        ? acctDefaults.get(input.accountId)
        : undefined;
      const partyMeta = input.partyAccountId
        ? acctDefaults.get(input.partyAccountId)
        : undefined;

      type HistStat = {
        id: string;
        cnt: number;
        total: number;
        ratio: number;
        basis: string;
      };
      let histCc: HistStat | null = null;
      let histPc: HistStat | null = null;

      if (input.partyAccountId || input.accountId) {
        const histRows = await tx.execute<{
          cc_id: string | null;
          pc_id: string | null;
          matches_party: boolean;
          matches_account: boolean;
        }>(sql`
          SELECT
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
            } AS matches_party,
            ${
              input.accountId
                ? sql`(vl.account_id = ${input.accountId}::uuid)`
                : sql`false`
            } AS matches_account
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
            AND (
              ${
                input.accountId && input.partyAccountId
                  ? sql`vl.account_id = ${input.accountId}::uuid OR EXISTS (
                      SELECT 1 FROM voucher_line pl
                      WHERE pl.company_id = v.company_id
                        AND pl.voucher_id = v.id
                        AND pl.account_id = ${input.partyAccountId}::uuid
                    )`
                  : input.accountId
                    ? sql`vl.account_id = ${input.accountId}::uuid`
                    : sql`EXISTS (
                        SELECT 1 FROM voucher_line pl
                        WHERE pl.company_id = v.company_id
                          AND pl.voucher_id = v.id
                          AND pl.account_id = ${input.partyAccountId!}::uuid
                      )`
              }
            )
          ORDER BY v.date DESC
          LIMIT 200
        `);

        const pickTop = (
          subset: ReadonlyArray<{
            cc_id: string | null;
            pc_id: string | null;
            matches_party: boolean;
            matches_account: boolean;
          }>,
          field: "cc_id" | "pc_id",
          validMap: Map<string, unknown>,
          basis: string,
        ): HistStat | null => {
          const counts = new Map<string, number>();
          let total = 0;
          for (const row of subset) {
            const val = row[field];
            if (!val || !validMap.has(val)) continue;
            total++;
            counts.set(val, (counts.get(val) ?? 0) + 1);
          }
          if (total === 0) return null;
          let bestId = "";
          let bestCnt = 0;
          for (const [id, cnt] of counts.entries()) {
            if (cnt > bestCnt) {
              bestId = id;
              bestCnt = cnt;
            }
          }
          return {
            id: bestId,
            cnt: bestCnt,
            total,
            ratio: bestCnt / total,
            basis,
          };
        };

        const bothRows = histRows.filter(
          (r) => r.matches_party && r.matches_account,
        );
        const partyRows = histRows.filter((r) => r.matches_party);
        const accountRows = histRows.filter((r) => r.matches_account);

        histCc =
          (bothRows.length >= 2
            ? pickTop(bothRows, "cc_id", ccById, "party + ledger history")
            : null) ??
          (partyRows.length >= 2
            ? pickTop(partyRows, "cc_id", ccById, "party history")
            : null) ??
          pickTop(accountRows, "cc_id", ccById, "ledger history") ??
          pickTop(histRows, "cc_id", ccById, "recent postings");

        histPc =
          (bothRows.length >= 2
            ? pickTop(bothRows, "pc_id", pcById, "party + ledger history")
            : null) ??
          (partyRows.length >= 2
            ? pickTop(partyRows, "pc_id", pcById, "party history")
            : null) ??
          pickTop(accountRows, "pc_id", pcById, "ledger history") ??
          pickTop(histRows, "pc_id", pcById, "recent postings");
      }

      let suggestedCc: CpcDimensionSuggestion | null = null;
      const tryCc = (
        id: string | null | undefined,
        confidence: number,
        reason: string,
        source: "rule" | "history",
        cnt?: number,
        total?: number,
      ) => {
        if (suggestedCc || !id || !settings.trackCostCentres) return;
        const cc = ccById.get(id);
        if (!cc) return;
        suggestedCc = {
          id: cc.id,
          name: cc.name,
          code: cc.code ?? null,
          confidence,
          confidenceLabel: formatConfidenceLabel(source, confidence, cnt, total),
          reason,
          source,
        };
      };

      tryCc(itemDefCc, 0.96, "Default cost centre on item", "rule");
      tryCc(stockGroupDefCc, 0.92, "Default cost centre on stock group", "rule");
      if (histCc && histCc.cnt >= 2 && histCc.ratio >= 0.65) {
        tryCc(
          histCc.id,
          Math.min(0.95, 0.55 + histCc.ratio * 0.4),
          `Used in ${histCc.cnt} of ${histCc.total} prior transactions (${histCc.basis})`,
          "history",
          histCc.cnt,
          histCc.total,
        );
      }
      tryCc(partyMeta?.ccId, 0.88, "Default cost centre on party", "rule");
      tryCc(ledgerMeta?.ccId, 0.86, "Default cost centre on ledger", "rule");
      tryCc(
        ledgerMeta?.grpCcId,
        0.82,
        "Default cost centre on account group",
        "rule",
      );
      tryCc(
        input.documentDefaultCostCentreId,
        0.8,
        "Inherited from document default",
        "rule",
      );

      let suggestedPc: CpcDimensionSuggestion | null = null;
      const tryPc = (
        id: string | null | undefined,
        confidence: number,
        reason: string,
        source: "rule" | "history",
        cnt?: number,
        total?: number,
      ) => {
        if (suggestedPc || !id || !settings.trackProfitCentres) return;
        const pc = pcById.get(id);
        if (!pc) return;
        suggestedPc = {
          id: pc.id,
          name: pc.name,
          code: pc.code ?? null,
          confidence,
          confidenceLabel: formatConfidenceLabel(source, confidence, cnt, total),
          reason,
          source,
        };
      };

      const activeCcId =
        input.selectedCostCentreId ??
        (suggestedCc as CpcDimensionSuggestion | null)?.id ??
        null;
      const activeCcLinkedPc = activeCcId
        ? ccById.get(activeCcId)?.defaultProfitCentreId
        : null;

      tryPc(itemDefPc, 0.96, "Default profit centre on item", "rule");
      tryPc(
        stockGroupDefPc,
        0.92,
        "Default profit centre on stock group",
        "rule",
      );
      tryPc(
        activeCcLinkedPc,
        0.91,
        "Linked default profit centre for cost centre",
        "rule",
      );
      if (histPc && histPc.cnt >= 2 && histPc.ratio >= 0.65) {
        tryPc(
          histPc.id,
          Math.min(0.95, 0.55 + histPc.ratio * 0.4),
          `Used in ${histPc.cnt} of ${histPc.total} prior transactions (${histPc.basis})`,
          "history",
          histPc.cnt,
          histPc.total,
        );
      }
      tryPc(partyMeta?.pcId, 0.88, "Default profit centre on party", "rule");
      tryPc(ledgerMeta?.pcId, 0.86, "Default profit centre on ledger", "rule");
      tryPc(
        ledgerMeta?.grpPcId,
        0.82,
        "Default profit centre on account group",
        "rule",
      );
      tryPc(
        input.documentDefaultProfitCentreId,
        0.8,
        "Inherited from document default",
        "rule",
      );
      tryPc(
        settings.defaultProfitCentreId,
        0.72,
        "Company default profit centre",
        "rule",
      );

      // Mistake / Anomaly Detection
      const warnings: CpcMistakeWarning[] = [];
      if (
        settings.trackCostCentres &&
        input.selectedCostCentreId &&
        histCc &&
        histCc.total >= 3 &&
        histCc.ratio >= 0.75 &&
        histCc.id !== input.selectedCostCentreId
      ) {
        const expected = ccById.get(histCc.id);
        if (expected) {
          warnings.push({
            dimension: "cost_centre",
            code: "historical_mismatch",
            message: `Usually allocated to ${expected.name} — switch?`,
            suggestedId: expected.id,
            suggestedName: expected.name,
            confidence: histCc.ratio,
            basisCount: histCc.cnt,
            totalCount: histCc.total,
          });
        }
      }

      if (settings.trackProfitCentres && input.selectedProfitCentreId) {
        if (
          histPc &&
          histPc.total >= 3 &&
          histPc.ratio >= 0.75 &&
          histPc.id !== input.selectedProfitCentreId
        ) {
          const expected = pcById.get(histPc.id);
          if (expected) {
            warnings.push({
              dimension: "profit_centre",
              code: "historical_mismatch",
              message: `Usually allocated to ${expected.name} — switch?`,
              suggestedId: expected.id,
              suggestedName: expected.name,
              confidence: histPc.ratio,
              basisCount: histPc.cnt,
              totalCount: histPc.total,
            });
          }
        } else if (
          input.selectedCostCentreId &&
          activeCcLinkedPc &&
          activeCcLinkedPc !== input.selectedProfitCentreId
        ) {
          const expected = pcById.get(activeCcLinkedPc);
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

      return {
        enabled: true,
        settings,
        costCentres: selectableCcs,
        profitCentres: selectablePcs,
        suggestedCc: suggestedCc as CpcDimensionSuggestion | null,
        suggestedPc: suggestedPc as CpcDimensionSuggestion | null,
        warnings,
        ledgerName: ledgerMeta?.name ?? null,
        itemName,
      };
    },
  );

  if (!deterministic.enabled) {
    return {
      enabled: false,
      suggestion: { costCentre: null, profitCentre: null },
      warnings: [],
      aiUsed: false,
    };
  }

  let finalCc = deterministic.suggestedCc;
  let finalPc = deterministic.suggestedPc;
  let aiUsed = false;

  const needsAiCc =
    deterministic.settings.trackCostCentres &&
    !input.selectedCostCentreId &&
    (!finalCc || finalCc.confidence < 0.7) &&
    deterministic.costCentres.length > 0;
  const needsAiPc =
    deterministic.settings.trackProfitCentres &&
    !input.selectedProfitCentreId &&
    (!finalPc || finalPc.confidence < 0.7) &&
    deterministic.profitCentres.length > 0;

  if (input.allowAiFallback && (needsAiCc || needsAiPc)) {
    try {
      const router = getAiProviderRouter();
      if (router.getActiveModelMeta().isCloud) {
        const redactedDesc = redactForAiPrompt(input.description);
        const redactedItem = redactForAiPrompt(deterministic.itemName);
        const redactedLedger = redactForAiPrompt(deterministic.ledgerName);
        if (redactedDesc || redactedItem || redactedLedger) {
          const ccCatalog = deterministic.costCentres
            .slice(0, 40)
            .map((c) => ({ id: c.id, name: c.name, code: c.code ?? "" }));
          const pcCatalog = deterministic.profitCentres
            .slice(0, 40)
            .map((p) => ({ id: p.id, name: p.name, code: p.code ?? "" }));

          const prompt = [
            "Pick the best Cost Centre ID and Profit Centre ID for this accounting line.",
            "Return STRICT JSON ONLY: {\"costCentreId\": string|null, \"profitCentreId\": string|null, \"reason\": string}",
            "Only choose IDs from the provided lists; return null if unsure.",
            `Flow: ${input.flowId}`,
            redactedLedger ? `Ledger: ${redactedLedger}` : "",
            redactedItem ? `Item: ${redactedItem}` : "",
            redactedDesc ? `Description: ${redactedDesc}` : "",
            `CostCentres: ${JSON.stringify(ccCatalog)}`,
            `ProfitCentres: ${JSON.stringify(pcCatalog)}`,
          ]
            .filter(Boolean)
            .join("\n");

          const completion = await Promise.race([
            router.complete(
              [
                {
                  role: "system",
                  content:
                    "You classify Indian business accounting lines into Cost and Profit Centres. Output valid JSON only.",
                },
                { role: "user", content: prompt },
              ],
              undefined,
              { role: "fast", temperature: 0, maxTokens: 160 },
            ),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);

          if (completion?.text) {
            const jsonMatch = completion.text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]) as {
                costCentreId?: string | null;
                profitCentreId?: string | null;
                reason?: string;
              };
              const reason =
                typeof parsed.reason === "string" && parsed.reason.trim()
                  ? parsed.reason.trim().slice(0, 120)
                  : "Matched line context via AI";

              if (needsAiCc && parsed.costCentreId) {
                const matchCc = deterministic.costCentres.find(
                  (c) => c.id === parsed.costCentreId,
                );
                if (matchCc) {
                  finalCc = {
                    id: matchCc.id,
                    name: matchCc.name,
                    code: matchCc.code ?? null,
                    confidence: 0.78,
                    confidenceLabel: "AI suggested",
                    reason,
                    source: "ai",
                  };
                  aiUsed = true;
                }
              }
              if (needsAiPc && parsed.profitCentreId) {
                const matchPc = deterministic.profitCentres.find(
                  (p) => p.id === parsed.profitCentreId,
                );
                if (matchPc) {
                  finalPc = {
                    id: matchPc.id,
                    name: matchPc.name,
                    code: matchPc.code ?? null,
                    confidence: 0.78,
                    confidenceLabel: "AI suggested",
                    reason,
                    source: "ai",
                  };
                  aiUsed = true;
                }
              }
            }
          }
        }
      }
    } catch {
      // Graceful fallback — never fail line entry when AI is unconfigured or times out
    }
  }

  return {
    enabled: true,
    suggestion: {
      costCentre: finalCc,
      profitCentre: finalPc,
    },
    warnings: deterministic.warnings,
    aiUsed,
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
          const sugCcId =
            eff.inheritedDefaultCostCentreId ?? domCc?.id ?? null;
          const sugPcId =
            (r.top_cc_id ? ccMap.get(r.top_cc_id)?.default_profit_centre_id : null) ??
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
