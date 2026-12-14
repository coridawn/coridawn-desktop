import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  ASSISTANT_MODELS_CONFIG,
  getLocalAssistHint,
  isFieldDenylisted,
  redactPiiForAssist,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "@coridawn/ai";
import {
  HSN_DIRECTORY,
  type AssistLevel,
  type AssistOutcome,
  type PalOutcomeRequest,
  type PalSuggestRequest,
  type PalSuggestResponse,
  type PalSuggestionDto,
  type ReportScope,
  type UpdateUserAssistPrefInput,
  type UserAssistPrefDto,
} from "@coridawn/contracts";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { checkDuplicatesInTx } from "../duplicates/guard";
import { createAiConfigStore, indiaCalendarDate } from "./config";
import { recordMonthlyAiUsage } from "./usage";

const { aiAssistLog, userAssistPref } = schema;

type DbClient = ReturnType<typeof createSql>;

export type HostedAssistCaller = (params: {
  model: string;
  fieldKey: string;
  redactedValue: string;
  context: Record<string, string>;
  timeoutMs: number;
}) => Promise<{
  suggestedValue: string | null;
  hintTitle: string;
  hintDetail: string;
  tokensUsed: number;
} | null>;

type CacheEntry = {
  expiresAt: number;
  suggestion: PalSuggestionDto | null;
};

const PAL_CACHE = new Map<string, CacheEntry>();
const PAL_CACHE_TTL_MS = 5 * 60 * 1000;
const HOSTED_TIMEOUT_MS = 2_500;

function computeInputHash(
  companyId: string,
  fieldKey: string,
  normalizedValue: string,
): string {
  return createHash("sha256")
    .update(`${companyId}:${fieldKey}:${normalizedValue}`)
    .digest("hex")
    .slice(0, 32);
}

function redactContext(
  context?: Record<string, string>,
): Record<string, string> {
  if (!context) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(context)) {
    if (isFieldDenylisted(k, undefined, k)) continue;
    out[k] = redactPiiForAssist(v, 120);
  }
  return out;
}

async function defaultHostedCaller(params: {
  model: string;
  fieldKey: string;
  redactedValue: string;
  context: Record<string, string>;
  timeoutMs: number;
}): Promise<{
  suggestedValue: string | null;
  hintTitle: string;
  hintDetail: string;
  tokensUsed: number;
} | null> {
  const apiKeyRes = sanitizeApiKey(
    process.env.NVIDIA_API_KEY,
    "NVIDIA_API_KEY",
  );
  const apiKey = apiKeyRes.value;
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const res = await fetch(
      `${ASSISTANT_MODELS_CONFIG.nvidia.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: sanitizeHttpHeaderValue(`Bearer ${apiKey}`),
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: params.model,
          temperature: 0.1,
          max_tokens: 140,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                'Return JSON only: {"suggestedValue": string|null, "hintTitle": string, "hintDetail": string}. Never invent tax rates.',
            },
            {
              role: "user",
              content: JSON.stringify({
                fieldKey: params.fieldKey,
                value: params.redactedValue,
                context: params.context,
              }),
            },
          ],
        }),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };
    const rawContent = json.choices?.[0]?.message?.content;
    if (!rawContent) return null;
    const parsed = JSON.parse(rawContent) as {
      suggestedValue?: unknown;
      hintTitle?: unknown;
      hintDetail?: unknown;
    };
    if (typeof parsed.hintTitle !== "string" || !parsed.hintTitle.trim()) {
      return null;
    }
    return {
      suggestedValue:
        typeof parsed.suggestedValue === "string"
          ? parsed.suggestedValue
          : null,
      hintTitle: parsed.hintTitle.trim().slice(0, 80),
      hintDetail:
        typeof parsed.hintDetail === "string"
          ? parsed.hintDetail.trim().slice(0, 200)
          : "",
      tokensUsed: Number(json.usage?.total_tokens ?? 0),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getUserAssistPref(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<UserAssistPrefDto> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(userAssistPref)
      .where(
        and(
          eq(userAssistPref.companyId, scope.companyId),
          eq(userAssistPref.userId, scope.userId),
        ),
      );
    if (!row) {
      return {
        assistLevel: "quiet",
        mutedKeys: [],
        updatedAt: null,
      };
    }
    return {
      assistLevel: row.assistLevel as AssistLevel,
      mutedKeys: Array.isArray(row.mutedKeys) ? row.mutedKeys : [],
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function updateUserAssistPref(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: UpdateUserAssistPrefInput,
): Promise<UserAssistPrefDto> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(userAssistPref)
      .where(
        and(
          eq(userAssistPref.companyId, scope.companyId),
          eq(userAssistPref.userId, scope.userId),
        ),
      );

    let muted = new Set<string>(
      Array.isArray(existing?.mutedKeys) ? existing.mutedKeys : [],
    );
    if (input.resetMuted) {
      muted = new Set<string>();
    }
    if (input.muteKey) {
      muted.add(input.muteKey);
    }
    if (input.unmuteKey) {
      muted.delete(input.unmuteKey);
    }

    const nextLevel: AssistLevel =
      input.assistLevel ??
      (existing?.assistLevel as AssistLevel | undefined) ??
      "quiet";
    const mutedArr = [...muted].sort();

    if (!existing) {
      const [inserted] = await tx
        .insert(userAssistPref)
        .values({
          companyId: scope.companyId,
          userId: scope.userId,
          assistLevel: nextLevel,
          mutedKeys: mutedArr,
        })
        .returning();
      return {
        assistLevel: inserted!.assistLevel as AssistLevel,
        mutedKeys: inserted!.mutedKeys,
        updatedAt: inserted!.updatedAt.toISOString(),
      };
    }

    const [updated] = await tx
      .update(userAssistPref)
      .set({
        assistLevel: nextLevel,
        mutedKeys: mutedArr,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(userAssistPref.companyId, scope.companyId),
          eq(userAssistPref.userId, scope.userId),
        ),
      )
      .returning();

    return {
      assistLevel: updated!.assistLevel as AssistLevel,
      mutedKeys: updated!.mutedKeys,
      updatedAt: updated!.updatedAt.toISOString(),
    };
  });
}

async function insertAssistLog(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  entry: {
    fieldKey: string;
    inputHash: string;
    mode: "local" | "hosted";
    tokensUsed: number;
    latencyMs: number;
    outcome: AssistOutcome;
  },
): Promise<void> {
  await withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    await tx.insert(aiAssistLog).values({
      companyId: scope.companyId,
      userId: scope.userId,
      fieldKey: entry.fieldKey,
      inputHash: entry.inputHash,
      mode: entry.mode,
      tokensUsed: entry.tokensUsed,
      latencyMs: entry.latencyMs,
      outcome: entry.outcome,
    });
  });
}

export async function recordPalOutcome(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: PalOutcomeRequest,
): Promise<void> {
  if (isFieldDenylisted(input.fieldKey)) return;
  await insertAssistLog(db, scope, {
    fieldKey: input.fieldKey,
    inputHash: input.inputHash,
    mode: input.mode,
    tokensUsed: input.tokensUsed,
    latencyMs: input.latencyMs,
    outcome: input.outcome,
  });
}

export async function getPalSuggestion(
  db: DbClient,
  scope: ReportScope,
  input: PalSuggestRequest,
  opts?: {
    hostedCaller?: HostedAssistCaller;
    aiConfigStore?: ReturnType<typeof createAiConfigStore>;
  },
): Promise<PalSuggestResponse> {
  const started = Date.now();

  // 1. Security denylist check FIRST: never evaluate, cache, call LLM, or log content
  if (isFieldDenylisted(input.fieldKey, input.inputType, input.fieldName)) {
    return {
      blocked: true,
      muted: false,
      assistLevel: "off",
      suggestion: null,
    };
  }

  const pref = await getUserAssistPref(db, scope);
  const muted = pref.mutedKeys.includes(input.fieldKey);
  if (pref.assistLevel === "off" || muted) {
    return {
      blocked: false,
      muted,
      assistLevel: pref.assistLevel,
      suggestion: null,
    };
  }

  const redactedValue = redactPiiForAssist(input.value, 300);
  const cleanContext = redactContext(input.context);
  const inputHash = computeInputHash(
    scope.companyId,
    input.fieldKey,
    redactedValue.toLowerCase(),
  );

  // 2. Tier 1 local deterministic checks (0 tokens)
  if (input.fieldKey === "item.name" && input.value.trim().length >= 3) {
    const dup = await withTenantTx(db, scope.companyId, scope.userId, (tx) =>
      checkDuplicatesInTx(
        tx as Parameters<typeof checkDuplicatesInTx>[0],
        scope.companyId,
        "stock_item",
        {
          name: input.value.trim(),
        },
      ),
    ).catch(() => null);
    const topMatch = dup?.hard[0] ?? dup?.soft[0] ?? null;
    if (topMatch) {
      const latencyMs = Date.now() - started;
      const suggestion: PalSuggestionDto = {
        fieldKey: input.fieldKey,
        suggestedValue: null,
        hintTitle: `Similar item exists: ${topMatch.label}`,
        hintDetail:
          topMatch.severity === "hard"
            ? "Exact or near-exact duplicate in stock masters."
            : `Similar existing stock item (${Math.round(topMatch.score * 100)}% match).`,
        mode: "local",
        confidence: "deterministic",
        inputHash,
        tokensUsed: 0,
        latencyMs,
      };
      await insertAssistLog(db, scope, {
        fieldKey: input.fieldKey,
        inputHash,
        mode: "local",
        tokensUsed: 0,
        latencyMs,
        outcome: "shown",
      });
      return {
        blocked: false,
        muted: false,
        assistLevel: pref.assistLevel,
        suggestion,
      };
    }
  }

  if (
    (input.fieldKey === "party.name" || input.fieldKey === "party.gstin") &&
    input.value.trim().length >= 3
  ) {
    const dup = await withTenantTx(db, scope.companyId, scope.userId, (tx) =>
      checkDuplicatesInTx(
        tx as Parameters<typeof checkDuplicatesInTx>[0],
        scope.companyId,
        "party",
        input.fieldKey === "party.gstin"
          ? { name: cleanContext.partyName || "", gstin: input.value.trim() }
          : { name: input.value.trim() },
      ),
    ).catch(() => null);
    const topMatch = dup?.hard[0] ?? dup?.soft[0] ?? null;
    if (topMatch) {
      const latencyMs = Date.now() - started;
      const suggestion: PalSuggestionDto = {
        fieldKey: input.fieldKey,
        suggestedValue: null,
        hintTitle: `Existing party: ${topMatch.label}`,
        hintDetail: "Review before creating a duplicate ledger.",
        mode: "local",
        confidence: "deterministic",
        inputHash,
        tokensUsed: 0,
        latencyMs,
      };
      await insertAssistLog(db, scope, {
        fieldKey: input.fieldKey,
        inputHash,
        mode: "local",
        tokensUsed: 0,
        latencyMs,
        outcome: "shown",
      });
      return {
        blocked: false,
        muted: false,
        assistLevel: pref.assistLevel,
        suggestion,
      };
    }
  }

  const localHint = getLocalAssistHint({
    fieldKey: input.fieldKey,
    value: input.value,
    context: cleanContext,
    hsnDirectory: HSN_DIRECTORY,
  });
  if (localHint) {
    const latencyMs = Date.now() - started;
    const suggestion: PalSuggestionDto = {
      fieldKey: input.fieldKey,
      suggestedValue: localHint.suggestedValue,
      hintTitle: localHint.hintTitle,
      hintDetail: localHint.hintDetail,
      mode: "local",
      confidence: localHint.confidence,
      inputHash,
      tokensUsed: 0,
      latencyMs,
    };
    await insertAssistLog(db, scope, {
      fieldKey: input.fieldKey,
      inputHash,
      mode: "local",
      tokensUsed: 0,
      latencyMs,
      outcome: "shown",
    });
    return {
      blocked: false,
      muted: false,
      assistLevel: pref.assistLevel,
      suggestion,
    };
  }

  // 3. Tier 2 hosted fallback ONLY when explicitly requested or in 'helpful' mode with context/value
  const shouldConsiderHosted = input.explicit || pref.assistLevel === "helpful";
  const hasPayload =
    redactedValue.length >= 2 || Object.keys(cleanContext).length > 0;
  if (!shouldConsiderHosted || !hasPayload) {
    return {
      blocked: false,
      muted: false,
      assistLevel: pref.assistLevel,
      suggestion: null,
    };
  }

  const cacheKey = `${inputHash}:${JSON.stringify(cleanContext)}`;
  const cached = PAL_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      blocked: false,
      muted: false,
      assistLevel: pref.assistLevel,
      suggestion: cached.suggestion,
    };
  }

  const configStore = opts?.aiConfigStore ?? createAiConfigStore();
  const reservation = await configStore
    .reserveHostedCall(scope, indiaCalendarDate())
    .catch(() => "disabled" as const);
  if (reservation !== "allowed") {
    return {
      blocked: false,
      muted: false,
      assistLevel: pref.assistLevel,
      suggestion: null,
    };
  }

  const caller = opts?.hostedCaller ?? defaultHostedCaller;
  const hostedResult = await caller({
    model: ASSISTANT_MODELS_CONFIG.nvidia.roles.fast,
    fieldKey: input.fieldKey,
    redactedValue,
    context: cleanContext,
    timeoutMs: HOSTED_TIMEOUT_MS,
  }).catch(() => null);

  const latencyMs = Date.now() - started;
  if (!hostedResult) {
    await insertAssistLog(db, scope, {
      fieldKey: input.fieldKey,
      inputHash,
      mode: "hosted",
      tokensUsed: 0,
      latencyMs,
      outcome: "skipped",
    });
    return {
      blocked: false,
      muted: false,
      assistLevel: pref.assistLevel,
      suggestion: null,
    };
  }

  const suggestion: PalSuggestionDto = {
    fieldKey: input.fieldKey,
    suggestedValue: hostedResult.suggestedValue,
    hintTitle: hostedResult.hintTitle,
    hintDetail: hostedResult.hintDetail,
    mode: "hosted",
    confidence: "medium",
    inputHash,
    tokensUsed: hostedResult.tokensUsed,
    latencyMs,
  };
  PAL_CACHE.set(cacheKey, {
    expiresAt: Date.now() + PAL_CACHE_TTL_MS,
    suggestion,
  });

  if (hostedResult.tokensUsed > 0) {
    await recordMonthlyAiUsage(scope, {
      tokens: hostedResult.tokensUsed,
      requests: 1,
    }).catch(() => {});
  }
  await insertAssistLog(db, scope, {
    fieldKey: input.fieldKey,
    inputHash,
    mode: "hosted",
    tokensUsed: hostedResult.tokensUsed,
    latencyMs,
    outcome: "shown",
  });

  return {
    blocked: false,
    muted: false,
    assistLevel: pref.assistLevel,
    suggestion,
  };
}
