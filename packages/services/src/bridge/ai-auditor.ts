import { z } from "zod";
import { AiProviderRouter } from "@indisoftpro/ai";
import type { BatchReconciliationReport } from "./integrity-guard";

export const aiAuditFindingSchema = z.object({
  severity: z.enum(["info", "warning", "critical"]),
  entityType: z.string(),
  code: z.string(),
  message: z.string().max(240),
  suggestedFix: z.string().max(240).optional(),
});

export const aiBatchAuditSchema = z.object({
  status: z.enum([
    "solid",
    "warnings",
    "critical_anomalies",
    "skipped_unconfigured",
  ]),
  confidence: z.number().min(0).max(1),
  summary: z.string().max(400),
  findings: z.array(aiAuditFindingSchema).max(20),
});

export type AiBatchAuditResult = z.infer<typeof aiBatchAuditSchema>;

const AI_PROVIDER_ENV_KEYS = [
  "GEMINI_API_KEY",
  "NVIDIA_API_KEY",
  "OPENROUTER_API_KEY",
  "GROQ_API_KEY",
  "CEREBRAS_API_KEY",
  "MISTRAL_API_KEY",
  "GOOGLE_VERTEX_PROJECT",
] as const;

export function isAiAuditorConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return AI_PROVIDER_ENV_KEYS.some((k) => Boolean(env[k]?.trim()));
}

function magnitudeBucket(raw: unknown): string {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num) || num === 0) return "zero";
  const abs = Math.abs(num);
  if (abs < 1) return "<1";
  if (abs < 10) return "1..10";
  if (abs < 100) return "10..100";
  if (abs < 1000) return "100..1k";
  if (abs < 100000) return "1k..100k";
  return ">100k";
}

/**
 * Builds an anonymized, PII-free statistical digest of a staged bridge batch
 * (no company names, party names, item names, GSTINs, or voucher numbers).
 */
export function buildRedactedAuditDigest(
  report: BatchReconciliationReport,
  items: ReadonlyArray<{
    entityType: string;
    stagedPayload: Record<string, unknown>;
  }>,
): Record<string, unknown> {
  const itemShapes = items
    .filter((i) => i.entityType === "stock_item")
    .slice(0, 25)
    .map((i) => {
      const p = i.stagedPayload;
      return {
        itemType: p.itemType ?? "unknown",
        hasBaseUnit: Boolean(p.baseUnit),
        hasAltUnit: Boolean(p.altUnit),
        hasHsn: Boolean(p.hsnSac ?? p.hsnCode),
        gstRate: p.gstRate ?? null,
        qtyBucket: magnitudeBucket(p.openingQuantity ?? p.openingQty),
        rateBucket: magnitudeBucket(p.openingRate),
        valBucket: magnitudeBucket(p.openingValue),
        altMathValid: p.altUnitMathValid ?? null,
      };
    });

  return {
    entityCounts: report.entityCounts,
    stockSummary: report.stockSummary,
    ledgerSummary: {
      totalLedgers: report.ledgerSummary.totalLedgers,
      ledgersWithParentGroup: report.ledgerSummary.ledgersWithParentGroup,
      openingDifference: report.ledgerSummary.openingDifference,
    },
    voucherSummary: report.voucherSummary,
    tier1Status: report.guardrailStatus,
    tier1CriticalCount: report.criticalFailures,
    tier1WarningCount: report.warningCount,
    tier1AnomalyCodes: Array.from(
      new Set(report.anomalies.map((a) => `${a.severity}:${a.code}`)),
    ),
    anonymizedStockShapes: itemShapes,
  };
}

/**
 * Tier 2 AI Sanity & Anomaly Auditor.
 * Non-blocking on API outages or missing API keys: Tier 1 deterministic
 * guardrails remain authoritative independently.
 */
export async function runAiBatchSanityAudit(input: {
  report: BatchReconciliationReport;
  items: ReadonlyArray<{
    entityType: string;
    stagedPayload: Record<string, unknown>;
  }>;
  completeFn?: (prompt: string) => Promise<string>;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
}): Promise<AiBatchAuditResult> {
  if (!input.completeFn && !isAiAuditorConfigured(input.env)) {
    return {
      status: "skipped_unconfigured",
      confidence: 0,
      summary:
        "AI sanity auditor skipped (no AI provider key configured); Tier 1 deterministic guardrails enforced.",
      findings: [],
    };
  }

  const digest = buildRedactedAuditDigest(input.report, input.items);
  const prompt = [
    "You are an Indian GST & TallyPrime accounting data-integrity auditor reviewing an anonymized statistical summary of a synced batch.",
    "Check for statistical anomalies such as:",
    "- Digit concatenation bugs across primary/alternate units (e.g., abnormally huge quantities with low values)",
    "- Misclassified goods vs services (e.g., service count unexpectedly high for inventory company or physical items marked service)",
    "- Missing HSN/SAC coverage, invalid GST rate distributions, or opening Trial Balance mismatches",
    "- Unbalanced voucher totals or inventory-to-ledger value drift",
    "",
    "ANONYMIZED BATCH DIGEST:",
    JSON.stringify(digest),
    "",
    "Respond strictly as compact JSON matching:",
    '{ "status": "solid" | "warnings" | "critical_anomalies", "confidence": 0.0-1.0, "summary": "concise 1-2 sentence assessment", "findings": [{ "severity": "info"|"warning"|"critical", "entityType": "...", "code": "...", "message": "...", "suggestedFix": "..." }] }',
  ].join("\n");

  const timeoutMs = input.timeoutMs ?? 5000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const callPromise = input.completeFn
      ? input.completeFn(prompt)
      : new AiProviderRouter({ env: process.env })
          .complete([{ role: "user", content: prompt }], undefined, {
            temperature: 0.1,
            maxTokens: 600,
          })
          .then((r) => r.text);

    const rawText = await Promise.race([
      callPromise,
      new Promise<string>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("AI sanity audit timed out")),
          timeoutMs,
        );
      }),
    ]);

    if (timer) clearTimeout(timer);

    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) {
      return {
        status: "skipped_unconfigured",
        confidence: 0,
        summary: "AI auditor returned non-JSON output; Tier 1 controls active.",
        findings: [],
      };
    }

    const parsedJson = JSON.parse(match[0]);
    return aiBatchAuditSchema.parse(parsedJson);
  } catch {
    if (timer) clearTimeout(timer);
    return {
      status: "skipped_unconfigured",
      confidence: 0,
      summary:
        "AI sanity auditor unavailable or timed out; Tier 1 deterministic guardrails remain active.",
      findings: [],
    };
  }
}
