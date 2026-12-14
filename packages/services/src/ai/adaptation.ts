import { and, desc, eq, sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import type {
  RecommendedEntityType,
  RecommendedFieldContext,
} from "@coridawn/validation";

const pgClient = createSql();

export type AdaptationSignalKind =
  "party_default" | "item_pattern" | "workflow_habit" | "suggestion_feedback";

export type AdaptationOutcome =
  "observed" | "accepted" | "edited" | "dismissed";

export interface RecordAdaptationSignalInput {
  signalKind: AdaptationSignalKind;
  subjectKey: string;
  featureKey: string;
  candidateValue: string;
  candidateLabel?: string;
  outcome: AdaptationOutcome;
  now?: Date;
}

export interface AdaptationPatternDto {
  id: string;
  signalKind: AdaptationSignalKind;
  subjectKey: string;
  featureKey: string;
  candidateValue: string;
  candidateLabel: string;
  acceptCount: number;
  editCount: number;
  dismissCount: number;
  observeCount: number;
  score: number;
  confidence: number;
  suppressed: boolean;
  lastSeenAt: string;
}

export interface AdaptationProfileSummaryDto {
  learningEnabled: boolean;
  totalPatterns: number;
  suppressedCount: number;
  patterns: AdaptationPatternDto[];
  promptLines: string[];
}

const OUTCOME_WEIGHT: Record<AdaptationOutcome, number> = {
  observed: 1.0,
  accepted: 2.0,
  edited: 0.5,
  dismissed: -2.5,
};

const HALF_LIFE_DAYS = 30;
const MAX_PROMPT_CHARS = 550;
const MIN_SUGGEST_CONFIDENCE = 0.55;

export function sanitizeAdaptationText(raw: string, maxLen = 120): string {
  return raw
    .replace(
      /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b/gi,
      "[GSTIN]",
    )
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/gi, "[PAN]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]")
    .replace(/\b[6-9]\d{9}\b/g, "[PHONE]")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "[ID]",
    )
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function extractPrimaryItemToken(itemName: string): string {
  const words = itemName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
  return (
    words.slice(0, 2).join("_") || itemName.trim().toLowerCase().slice(0, 24)
  );
}

/**
 * Pure deterministic recency-decayed acceptance-rate scorer.
 * Repeatedly dismissed patterns quickly drop to suppressed (`confidence = 0`)
 * so the Copilot and Auto-Fill stop repeating unwanted suggestions.
 */
export function computeAdaptationScore(params: {
  acceptCount: number;
  editCount: number;
  dismissCount: number;
  observeCount: number;
  lastSeenAt: Date | string;
  now?: Date;
}): { score: number; confidence: number; suppressed: boolean } {
  const now = params.now ?? new Date();
  const lastSeen =
    params.lastSeenAt instanceof Date
      ? params.lastSeenAt
      : new Date(params.lastSeenAt);
  const ageMs = Math.max(0, now.getTime() - lastSeen.getTime());
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  const decay = Math.exp(-ageDays / HALF_LIFE_DAYS);

  const raw =
    params.acceptCount * OUTCOME_WEIGHT.accepted +
    params.observeCount * OUTCOME_WEIGHT.observed +
    params.editCount * OUTCOME_WEIGHT.edited +
    params.dismissCount * OUTCOME_WEIGHT.dismissed;

  const score = Number((raw * decay).toFixed(4));
  const totalPositive =
    params.acceptCount + params.observeCount + params.editCount * 0.5;
  const totalEvents = Math.max(
    1,
    params.acceptCount +
      params.observeCount +
      params.editCount +
      params.dismissCount,
  );
  const acceptanceRate = totalPositive / totalEvents;

  const suppressed =
    score <= 0 ||
    params.dismissCount >= params.acceptCount + params.observeCount + 1;

  if (suppressed) {
    return { score, confidence: 0, suppressed: true };
  }

  const confidence = Number(
    Math.min(
      0.98,
      0.45 + Math.min(0.38, score * 0.08) + acceptanceRate * 0.15,
    ).toFixed(2),
  );

  return { score, confidence, suppressed: false };
}

/**
 * Formats high-confidence non-suppressed learned patterns into a compact
 * prompt block (strictly capped at <= 550 chars so LLM context stays fast/cheap).
 */
export function formatAdaptationProfilePromptLines(
  patterns: AdaptationPatternDto[],
  maxChars = MAX_PROMPT_CHARS,
): string[] {
  const active = patterns
    .filter(
      (p) =>
        !p.suppressed && p.score > 0 && p.confidence >= MIN_SUGGEST_CONFIDENCE,
    )
    .sort((a, b) => b.score - a.score);

  const lines: string[] = [];
  let used = 0;

  for (const p of active) {
    const cleanSubject = sanitizeAdaptationText(p.subjectKey, 40)
      .replace(/^party:/, "Party ")
      .replace(/^item_token:/, "Item ")
      .replace(/^flow:/, "Flow ")
      .replace(/^suggestion:/, "");
    const cleanLabel = sanitizeAdaptationText(p.candidateLabel, 70);
    if (!cleanLabel) continue;

    const line = `${cleanSubject} -> ${p.featureKey}: ${cleanLabel} (${Math.round(p.confidence * 100)}% confident)`;
    if (used + line.length > maxChars) break;
    lines.push(line);
    used += line.length;
    if (lines.length >= 10) break;
  }

  return lines;
}

export async function isAdaptationLearningEnabled(
  scope: ReportScope,
): Promise<boolean> {
  const rows = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx
        .select({ learningEnabled: schema.aiAdaptationSetting.learningEnabled })
        .from(schema.aiAdaptationSetting)
        .where(
          and(
            eq(schema.aiAdaptationSetting.companyId, scope.companyId),
            eq(schema.aiAdaptationSetting.userId, scope.userId),
          ),
        )
        .limit(1),
  );
  return rows[0]?.learningEnabled ?? true;
}

export async function setAdaptationLearningEnabled(
  scope: ReportScope,
  enabled: boolean,
): Promise<{ learningEnabled: boolean }> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx
      .insert(schema.aiAdaptationSetting)
      .values({
        companyId: scope.companyId,
        userId: scope.userId,
        learningEnabled: enabled,
      })
      .onConflictDoUpdate({
        target: [
          schema.aiAdaptationSetting.companyId,
          schema.aiAdaptationSetting.userId,
        ],
        set: {
          learningEnabled: enabled,
          updatedAt: sql`now()`,
        },
      });
  });
  return { learningEnabled: enabled };
}

/**
 * Records a structured background learning signal and updates the compacted
 * `ai_adaptation_profile` aggregate row for this company & user.
 * Immediately no-ops when learning is disabled.
 */
export async function recordAdaptationSignal(
  scope: ReportScope,
  input: RecordAdaptationSignalInput,
): Promise<{ recorded: boolean; reason?: "disabled" }> {
  const enabled = await isAdaptationLearningEnabled(scope);
  if (!enabled) {
    return { recorded: false, reason: "disabled" };
  }

  const now = input.now ?? new Date();
  const subjectKey = sanitizeAdaptationText(input.subjectKey, 120);
  const featureKey = sanitizeAdaptationText(input.featureKey, 80);
  const candidateValue = sanitizeAdaptationText(input.candidateValue, 120);
  const candidateLabel = sanitizeAdaptationText(
    input.candidateLabel ?? input.candidateValue,
    120,
  );
  if (!subjectKey || !featureKey || !candidateValue) {
    return { recorded: false };
  }

  const weight = OUTCOME_WEIGHT[input.outcome];

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.insert(schema.aiAdaptationSignal).values({
      companyId: scope.companyId,
      userId: scope.userId,
      signalKind: input.signalKind,
      subjectKey,
      featureKey,
      candidateValue,
      candidateLabel,
      outcome: input.outcome,
      weight,
      createdAt: now,
    });

    const existing = await tx
      .select({
        id: schema.aiAdaptationProfile.id,
        acceptCount: schema.aiAdaptationProfile.acceptCount,
        editCount: schema.aiAdaptationProfile.editCount,
        dismissCount: schema.aiAdaptationProfile.dismissCount,
        observeCount: schema.aiAdaptationProfile.observeCount,
      })
      .from(schema.aiAdaptationProfile)
      .where(
        and(
          eq(schema.aiAdaptationProfile.companyId, scope.companyId),
          eq(schema.aiAdaptationProfile.userId, scope.userId),
          eq(schema.aiAdaptationProfile.signalKind, input.signalKind),
          eq(schema.aiAdaptationProfile.subjectKey, subjectKey),
          eq(schema.aiAdaptationProfile.featureKey, featureKey),
          eq(schema.aiAdaptationProfile.candidateValue, candidateValue),
        ),
      )
      .limit(1);

    const prev = existing[0] ?? {
      acceptCount: 0,
      editCount: 0,
      dismissCount: 0,
      observeCount: 0,
    };
    const nextAccept =
      prev.acceptCount + (input.outcome === "accepted" ? 1 : 0);
    const nextEdit = prev.editCount + (input.outcome === "edited" ? 1 : 0);
    const nextDismiss =
      prev.dismissCount + (input.outcome === "dismissed" ? 1 : 0);
    const nextObserve =
      prev.observeCount + (input.outcome === "observed" ? 1 : 0);

    const ranked = computeAdaptationScore({
      acceptCount: nextAccept,
      editCount: nextEdit,
      dismissCount: nextDismiss,
      observeCount: nextObserve,
      lastSeenAt: now,
      now,
    });

    await tx
      .insert(schema.aiAdaptationProfile)
      .values({
        companyId: scope.companyId,
        userId: scope.userId,
        signalKind: input.signalKind,
        subjectKey,
        featureKey,
        candidateValue,
        candidateLabel,
        acceptCount: nextAccept,
        editCount: nextEdit,
        dismissCount: nextDismiss,
        observeCount: nextObserve,
        score: ranked.score,
        confidence: ranked.confidence,
        lastSeenAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.aiAdaptationProfile.companyId,
          schema.aiAdaptationProfile.userId,
          schema.aiAdaptationProfile.signalKind,
          schema.aiAdaptationProfile.subjectKey,
          schema.aiAdaptationProfile.featureKey,
          schema.aiAdaptationProfile.candidateValue,
        ],
        set: {
          candidateLabel,
          acceptCount: nextAccept,
          editCount: nextEdit,
          dismissCount: nextDismiss,
          observeCount: nextObserve,
          score: ranked.score,
          confidence: ranked.confidence,
          lastSeenAt: now,
          updatedAt: now,
        },
      });
  });

  return { recorded: true };
}

/**
 * Strictly non-blocking background dispatch (zero added latency on save/post paths).
 */
export function recordAdaptationSignalBackground(
  scope: ReportScope,
  input: RecordAdaptationSignalInput,
): void {
  const dispatch = () => {
    void recordAdaptationSignal(scope, input).catch(() => {});
  };
  if (typeof queueMicrotask === "function") {
    queueMicrotask(dispatch);
  } else {
    void Promise.resolve().then(dispatch);
  }
}

export async function getAdaptationProfileSummary(
  scope: ReportScope,
  opts?: { limit?: number; now?: Date },
): Promise<AdaptationProfileSummaryDto> {
  const learningEnabled = await isAdaptationLearningEnabled(scope);
  if (!learningEnabled) {
    return {
      learningEnabled: false,
      totalPatterns: 0,
      suppressedCount: 0,
      patterns: [],
      promptLines: [],
    };
  }

  const limit = Math.min(Math.max(opts?.limit ?? 20, 1), 50);
  const now = opts?.now ?? new Date();

  const rows = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx
        .select()
        .from(schema.aiAdaptationProfile)
        .where(
          and(
            eq(schema.aiAdaptationProfile.companyId, scope.companyId),
            eq(schema.aiAdaptationProfile.userId, scope.userId),
          ),
        )
        .orderBy(
          desc(schema.aiAdaptationProfile.score),
          desc(schema.aiAdaptationProfile.lastSeenAt),
        )
        .limit(limit),
  );

  const patterns: AdaptationPatternDto[] = rows.map((r) => {
    const decayed = computeAdaptationScore({
      acceptCount: r.acceptCount,
      editCount: r.editCount,
      dismissCount: r.dismissCount,
      observeCount: r.observeCount,
      lastSeenAt: r.lastSeenAt,
      now,
    });
    return {
      id: r.id,
      signalKind: r.signalKind as AdaptationSignalKind,
      subjectKey: r.subjectKey,
      featureKey: r.featureKey,
      candidateValue: r.candidateValue,
      candidateLabel: r.candidateLabel,
      acceptCount: r.acceptCount,
      editCount: r.editCount,
      dismissCount: r.dismissCount,
      observeCount: r.observeCount,
      score: decayed.score,
      confidence: decayed.confidence,
      suppressed: decayed.suppressed,
      lastSeenAt: r.lastSeenAt.toISOString(),
    };
  });

  patterns.sort((a, b) => b.score - a.score);

  const active = patterns.filter((p) => !p.suppressed);
  const suppressedCount = patterns.length - active.length;
  const promptLines = formatAdaptationProfilePromptLines(active);

  return {
    learningEnabled: true,
    totalPatterns: active.length,
    suppressedCount,
    patterns,
    promptLines,
  };
}

/**
 * Feeds high-confidence learned patterns into Track 2 Quick-Fix & Form Autofill.
 * Respects `learningEnabled` and suppressed patterns immediately.
 */
export async function getLearnedQuickFixOverrides(
  scope: ReportScope,
  entityType: RecommendedEntityType,
  record: Record<string, unknown>,
): Promise<RecommendedFieldContext["learnedOverrides"]> {
  const summary = await getAdaptationProfileSummary(scope, { limit: 40 });
  if (!summary.learningEnabled || summary.patterns.length === 0) {
    return [];
  }

  const targetKeys: string[] = [];
  if (entityType === "party" && typeof record.id === "string" && record.id) {
    targetKeys.push(`party:${record.id}`);
  }
  if (entityType === "item" && typeof record.name === "string" && record.name) {
    targetKeys.push(`item_token:${extractPrimaryItemToken(record.name)}`);
  }
  if (entityType === "voucher") {
    if (typeof record.partyAccountId === "string" && record.partyAccountId) {
      targetKeys.push(`party:${record.partyAccountId}`);
    }
    if (typeof record.flowId === "string" && record.flowId) {
      targetKeys.push(`flow:${record.flowId}`);
    }
  }

  if (targetKeys.length === 0) return [];

  const pickedByField = new Map<
    string,
    NonNullable<RecommendedFieldContext["learnedOverrides"]>[number]
  >();

  for (const p of summary.patterns) {
    if (p.suppressed || p.score <= 0 || p.confidence < MIN_SUGGEST_CONFIDENCE) {
      continue;
    }
    if (!targetKeys.includes(p.subjectKey)) continue;
    if (pickedByField.has(p.featureKey)) continue;

    const parsedValue =
      p.featureKey === "creditPeriodDays" && /^\d+$/.test(p.candidateValue)
        ? Number(p.candidateValue)
        : p.candidateValue;

    pickedByField.set(p.featureKey, {
      field: p.featureKey,
      value: parsedValue,
      displayValue: p.candidateLabel,
      confidence: p.confidence,
      reason: "Learned from your repeated workflow & Quick-Fix choices.",
    });
  }

  return Array.from(pickedByField.values());
}

export async function resetAdaptationProfile(
  scope: ReportScope,
  patternId?: string | null,
): Promise<{ deletedCount: number }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    if (patternId) {
      const deleted = await tx
        .delete(schema.aiAdaptationProfile)
        .where(
          and(
            eq(schema.aiAdaptationProfile.companyId, scope.companyId),
            eq(schema.aiAdaptationProfile.userId, scope.userId),
            eq(schema.aiAdaptationProfile.id, patternId),
          ),
        )
        .returning({ id: schema.aiAdaptationProfile.id });
      return { deletedCount: deleted.length };
    }

    const [delProf] = await Promise.all([
      tx
        .delete(schema.aiAdaptationProfile)
        .where(
          and(
            eq(schema.aiAdaptationProfile.companyId, scope.companyId),
            eq(schema.aiAdaptationProfile.userId, scope.userId),
          ),
        )
        .returning({ id: schema.aiAdaptationProfile.id }),
      tx
        .delete(schema.aiAdaptationSignal)
        .where(
          and(
            eq(schema.aiAdaptationSignal.companyId, scope.companyId),
            eq(schema.aiAdaptationSignal.userId, scope.userId),
          ),
        ),
    ]);
    return { deletedCount: delProf.length };
  });
}
