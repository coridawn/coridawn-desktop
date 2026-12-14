import crypto from "node:crypto";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { createSql } from "@coridawn/db";

ensureMoneyDecimalConfig();
import {
  HSN_DIRECTORY,
  findHsnEntry,
  suggestHsnMatches,
  type HsnContextHints,
  type HsnDirectoryEntry,
  type ReportScope,
} from "@coridawn/contracts";
import { AiProviderRouter } from "@coridawn/ai";

export { HSN_DIRECTORY, type HsnContextHints, type HsnDirectoryEntry };

export interface HsnCandidate {
  code: string;
  description: string;
  unit: string | null;
  isService: boolean;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cessRate: string;
  effectiveFrom: string;
  notificationRef: string | null;
  category: string;
  score: number;
}

export interface HsnSuggestion {
  code: string;
  description: string;
  unit: string | null;
  isService: boolean;
  gstRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cessRate: string;
  category: string;
  reason: string;
  confidence: number; // 0.0 to 1.0
  source: "history" | "ai" | "retrieval";
}

let sharedSql: ReturnType<typeof createSql> | null = null;
function getSql(): ReturnType<typeof createSql> {
  if (!sharedSql) {
    sharedSql = createSql();
  }
  return sharedSql;
}

// In-memory cache for normalized suggestions
const cache = new Map<
  string,
  { timestamp: number; suggestions: HsnSuggestion[] }
>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCacheKey(
  companyId: string,
  title: string,
  description: string = "",
  hints?: HsnContextHints,
): string {
  const hintKey = hints
    ? `${hints.categoryHint ?? ""}:${hints.groupHint ?? ""}:${hints.unitHint ?? ""}:${hints.supplyTypeHint ?? ""}`
    : "";
  const norm = normalizeText(`${companyId}:${title}:${description}:${hintKey}`);
  return crypto.createHash("sha256").update(norm).digest("hex");
}

function categoryFromChapter(code: string, isService: boolean): string {
  if (isService) {
    if (code.startsWith("998313")) return "Electronics & Computers";
    if (code.startsWith("9963")) return "Food, Beverages & FMCG";
    if (code.startsWith("9954") || code.startsWith("9987"))
      return "Electricals & Hardware";
    return "Business & Industrial";
  }
  const prefix = code.slice(0, 2);
  if (["84", "85"].includes(prefix)) {
    if (
      code.startsWith("8471") ||
      code.startsWith("8517") ||
      code.startsWith("8528")
    ) {
      return "Electronics & Computers";
    }
    return "Electricals & Hardware";
  }
  if (["72", "73", "74", "76"].includes(prefix))
    return "Electricals & Hardware";
  if (["61", "62", "64", "65"].includes(prefix)) return "Apparel & Accessories";
  if (["10", "11", "17", "19", "21", "22", "33", "34"].includes(prefix))
    return "Food, Beverages & FMCG";
  if (["30"].includes(prefix)) return "Health & Pharma";
  if (["94"].includes(prefix)) return "Furniture & Decor";
  if (["48", "49"].includes(prefix)) return "Office Supplies";
  return "Business & Industrial";
}

/**
 * Retrieve candidates in milliseconds using:
 * 1. Curated instant multi-token & Indian synonym classifier (`suggestHsnMatches`)
 * 2. Company's own stock_item history (fast ILIKE query on indexed/small table)
 * 3. Active codes from hsn_sac_master matching top tokens or synonym codes
 */
export async function getHsnCandidates(
  scope: ReportScope,
  title: string,
  description?: string,
  hints?: HsnContextHints,
): Promise<HsnCandidate[]> {
  const normalizedTitle = normalizeText(title);
  const normalizedDesc = normalizeText(description || "");
  const fullQuery = `${normalizedTitle} ${normalizedDesc}`.trim();

  if (!fullQuery) return [];

  // 1. Instant local classifier (< 1 ms)
  const localMatches = suggestHsnMatches({
    title,
    description,
    categoryHint: hints?.categoryHint,
    groupHint: hints?.groupHint,
    unitHint: hints?.unitHint,
    supplyTypeHint: hints?.supplyTypeHint,
    limit: 12,
  });

  const candidateByCode = new Map<
    string,
    HsnCandidate & { historyMatch?: boolean; reasonHint?: string }
  >();
  for (const m of localMatches) {
    const halfRate = formatMoney(D(m.gstRate).dividedBy(2));
    candidateByCode.set(m.code, {
      code: m.code,
      description: m.description,
      unit: m.unit,
      isService: m.isService,
      cgstRate: halfRate,
      sgstRate: halfRate,
      igstRate: formatMoney(D(m.gstRate)),
      cessRate: "0.00",
      effectiveFrom: "2017-07-01",
      notificationRef: m.notificationRef,
      category: m.category,
      score: m.confidence,
      reasonHint: m.reason,
    });
  }

  // Build compact search tokens (avoid calling DB if already trivial or offline, but check fast)
  const searchTokens = normalizedTitle
    .split(" ")
    .filter((w) => w.length >= 3)
    .slice(0, 4);
  const synonymCodes = localMatches.slice(0, 6).map((m) => m.code);

  const sql = getSql();

  // 2. Check company's own stock_item history with safe parameterized ILIKE (no pg_trgm failure)
  let historyCandidateCode: string | null = null;
  try {
    const firstToken = searchTokens[0] ?? normalizedTitle;
    const historyRows = await sql`
      SELECT hsn_sac
      FROM stock_item
      WHERE company_id = ${scope.companyId}
        AND hsn_sac IS NOT NULL
        AND trim(hsn_sac) <> ''
        AND (
          name ILIKE ${"%" + title.trim() + "%"}
          OR name ILIKE ${"%" + firstToken + "%"}
        )
      ORDER BY
        CASE WHEN name ILIKE ${title.trim()} THEN 0 WHEN name ILIKE ${title.trim() + "%"} THEN 1 ELSE 2 END,
        updated_at DESC NULLS LAST
      LIMIT 1
    `;
    if (historyRows.length > 0 && historyRows[0]?.hsn_sac) {
      historyCandidateCode = String(historyRows[0].hsn_sac).trim();
    }
  } catch {
    // Graceful skip if DB unreachable in isolated unit test
  }

  // 3. Query hsn_sac_master only for matching synonym codes, history code, or primary token (bounded index scan)
  const targetCodes = Array.from(
    new Set([
      ...(historyCandidateCode ? [historyCandidateCode] : []),
      ...synonymCodes,
    ]),
  );

  try {
    const tokenPattern =
      searchTokens.length > 0 ? `%${searchTokens[0]}%` : `%${normalizedTitle}%`;
    const rows = await sql`
      SELECT
        code, description, unit, is_service,
        cgst_rate, sgst_rate, igst_rate, cess_rate,
        effective_from, notification_ref
      FROM hsn_sac_master
      WHERE is_active = true
        AND (
          ${targetCodes.length > 0 ? sql`code = ANY(${targetCodes})` : sql`false`}
          OR description ILIKE ${tokenPattern}
        )
      ORDER BY
        CASE WHEN code = ${historyCandidateCode} THEN 0 ELSE 1 END,
        code ASC
      LIMIT 15
    `;

    for (const r of rows) {
      const code = String(r.code);
      const existing = candidateByCode.get(code);
      const isHistory = historyCandidateCode === code;
      const baseScore = existing?.score ?? 0.45;
      const boostedScore = Math.min(
        0.99,
        baseScore + (isHistory ? 0.25 : 0.04),
      );

      candidateByCode.set(code, {
        code,
        description: String(r.description),
        unit: r.unit ? String(r.unit) : r.is_service ? null : "PCS",
        isService: Boolean(r.is_service),
        cgstRate: String(r.cgst_rate ?? "9.00"),
        sgstRate: String(r.sgst_rate ?? "9.00"),
        igstRate: String(r.igst_rate ?? "18.00"),
        cessRate: String(r.cess_rate ?? "0.00"),
        effectiveFrom: String(r.effective_from ?? "2017-07-01"),
        notificationRef: r.notification_ref
          ? String(r.notification_ref)
          : (existing?.notificationRef ?? null),
        category:
          existing?.category ??
          categoryFromChapter(code, Boolean(r.is_service)),
        score: boostedScore,
        historyMatch: isHistory,
        reasonHint: existing?.reasonHint,
      });
    }
  } catch {
    // Graceful skip if DB unreachable; local curated candidates already populated
  }

  return Array.from(candidateByCode.values())
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code))
    .slice(0, 15);
}

/**
 * Deterministic candidate ranker (< 2 ms) with strictly opt-in AI tie-breaker.
 * Never blocks interactive typing with a 4s LLM call unless explicitly requested
 * (`allowAiFallback: true`) AND confidence is genuinely low (< 0.55).
 */
export async function reRankCandidates(
  title: string,
  description: string,
  candidates: HsnCandidate[],
  options?: { allowAiFallback?: boolean; hints?: HsnContextHints },
): Promise<HsnSuggestion[]> {
  if (candidates.length === 0) return [];

  // Re-score provided candidates deterministically using unified matcher so caller-supplied candidates are ranked accurately
  const directMatches = suggestHsnMatches({
    title,
    description,
    categoryHint: options?.hints?.categoryHint,
    groupHint: options?.hints?.groupHint,
    unitHint: options?.hints?.unitHint,
    supplyTypeHint: options?.hints?.supplyTypeHint,
    limit: 20,
  });
  const directMap = new Map(directMatches.map((m) => [m.code, m]));

  const scored = candidates.map((c) => {
    const ext = c as HsnCandidate & {
      historyMatch?: boolean;
      reasonHint?: string;
    };
    const matched = directMap.get(c.code);
    const titleWords = normalizeText(`${title} ${description}`)
      .split(" ")
      .filter((w) => w.length >= 3);
    const haystack = `${c.code} ${c.description} ${c.category}`.toLowerCase();
    const wordHits = titleWords.filter((w) => haystack.includes(w)).length;

    const rawScore = Math.max(
      c.score > 1 ? Math.min(0.95, 0.55 + c.score * 0.2) : c.score,
      matched?.confidence ?? 0,
      Math.min(0.9, 0.35 + wordHits * 0.18),
    );
    const confidence =
      parseInt(
        String(Math.min(98, Math.max(15, Math.trunc(rawScore * 100)))),
        10,
      ) / 100;
    const source: HsnSuggestion["source"] = ext.historyMatch
      ? "history"
      : "retrieval";
    const reason = ext.historyMatch
      ? `Matched from your item history (${c.code})`
      : (ext.reasonHint ??
        matched?.reason ??
        `Matches '${title}' under Chapter ${c.code.slice(0, 2)} (${c.isService ? "Services" : "Goods"})`);

    return {
      candidate: c,
      suggestion: {
        code: c.code,
        description: c.description,
        unit: c.unit,
        isService: c.isService,
        gstRate: c.igstRate,
        cgstRate: c.cgstRate,
        sgstRate: c.sgstRate,
        igstRate: c.igstRate,
        cessRate: c.cessRate,
        category: c.category,
        reason,
        confidence,
        source,
      } satisfies HsnSuggestion,
    };
  });

  scored.sort((a, b) => b.suggestion.confidence - a.suggestion.confidence);
  const topSuggestions = scored.slice(0, 5).map((s) => s.suggestion);

  // Only invoke LLM if explicitly opted in AND deterministic confidence is weak (< 0.55)
  const bestConfidence = topSuggestions[0]?.confidence ?? 0;
  if (!options?.allowAiFallback || bestConfidence >= 0.55) {
    return topSuggestions.slice(0, 3);
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const router = new AiProviderRouter({ env: process.env });
    const prompt = `You are a GST HSN/SAC classifier for an Indian business accounting system.
Item Title: "${title}"
Item Description: "${description || "None"}"

CANDIDATES:
${candidates.map((c) => `- CODE: ${c.code} | DESC: ${c.description} | RATE: ${c.igstRate}%`).join("\n")}

Task: Select the top 1 to 3 most relevant codes from the CANDIDATE LIST above. Do NOT invent new codes.
Return a valid JSON array of objects with fields:
- "code": string (must be one of the candidate codes)
- "reason": string (short 1-sentence English explanation)
- "confidence": number (between 0.1 and 1.0)
`;

    const response = await Promise.race([
      router.complete([{ role: "user", content: prompt }], undefined, {
        temperature: 0.1,
        maxTokens: 350,
      }),
      new Promise<null>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("AI timeout")), 1500);
      }),
    ]);

    if (timeoutId) clearTimeout(timeoutId);

    if (response && response.text) {
      const jsonMatch = response.text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Array<{
          code: string;
          reason: string;
          confidence: number;
        }>;

        const candidateMap = new Map(candidates.map((c) => [c.code, c]));
        const aiRanked: HsnSuggestion[] = [];

        for (const p of parsed) {
          const match = candidateMap.get(p.code);
          if (match) {
            aiRanked.push({
              code: match.code,
              description: match.description,
              unit: match.unit,
              isService: match.isService,
              gstRate: match.igstRate,
              cgstRate: match.cgstRate,
              sgstRate: match.sgstRate,
              igstRate: match.igstRate,
              cessRate: match.cessRate,
              category: match.category,
              reason:
                p.reason ||
                `Matches '${title}' under Chapter ${match.code.slice(0, 2)}`,
              confidence: Math.max(
                0.1,
                Math.min(
                  1.0,
                  typeof p.confidence === "number" ? p.confidence : 0.85,
                ),
              ),
              source: "ai",
            });
          }
        }

        if (aiRanked.length > 0) {
          return aiRanked;
        }
      }
    }
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
  }

  return topSuggestions.slice(0, 3);
}

/**
 * Main suggestion service with sub-20ms retrieval + caching.
 */
export async function suggestHsnAndTax(
  scope: ReportScope,
  title: string,
  description?: string,
  hints?: HsnContextHints,
): Promise<{
  ok: boolean;
  suggestions: HsnSuggestion[];
  cached: boolean;
}> {
  if (!title || !title.trim()) {
    return { ok: true, suggestions: [], cached: false };
  }

  const cacheKey = getCacheKey(scope.companyId, title, description, hints);
  const now = Date.now();
  const cachedEntry = cache.get(cacheKey);

  if (cachedEntry && now - cachedEntry.timestamp < CACHE_TTL_MS) {
    return { ok: true, suggestions: cachedEntry.suggestions, cached: true };
  }

  const candidates = await getHsnCandidates(scope, title, description, hints);
  const suggestions = await reRankCandidates(
    title,
    description || "",
    candidates,
    { hints },
  );

  cache.set(cacheKey, { timestamp: now, suggestions });
  return { ok: true, suggestions, cached: false };
}

/**
 * Validate that an HSN/SAC code exists in official master or curated directory.
 */
export async function validateHsnCode(code: string): Promise<boolean> {
  if (!code || !code.trim()) return false;
  const trimmed = code.trim();
  if (findHsnEntry(trimmed)) return true;

  const sql = getSql();
  try {
    const rows = await sql`
      SELECT 1 FROM hsn_sac_master WHERE code = ${trimmed} AND is_active = true LIMIT 1
    `;
    if (rows.length > 0) return true;
  } catch {
    // Fall through to curated directory check
  }
  return false;
}
