import crypto from "node:crypto";
import { createSql } from "@indisoftpro/db";
import { HSN_DIRECTORY, type HsnDirectoryEntry, type ReportScope } from "@indisoftpro/contracts";
import { AiProviderRouter } from "@indisoftpro/ai";

export { HSN_DIRECTORY, type HsnDirectoryEntry };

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

const SYNONYM_MAP: Record<string, string[]> = {
  saria: ["7214", "steel", "bars"],
  tmt: ["7214", "steel", "bars"],
  kapda: ["6109", "apparel", "textile", "cotton"],
  tshirt: ["6109", "apparel", "clothing"],
  shirt: ["6203", "apparel", "clothing"],
  jeans: ["6203", "trousers", "apparel"],
  chawal: ["1006", "rice", "cereal"],
  dawa: ["3004", "medicaments", "pharma"],
  medicine: ["3004", "medicaments", "pharma"],
  tablet: ["3004", "medicaments", "pharma"],
  wire: ["8544", "cables", "insulated"],
  cable: ["8544", "electric", "conductors"],
  taar: ["8544", "copper", "wire"],
  phone: ["8517", "smartphones", "telephone"],
  mobile: ["8517", "smartphones"],
  "mobile cover": ["3926", "plastic", "phone case"],
  "phone case": ["3926", "plastic", "articles"],
  laptop: ["8471", "computers", "data processing"],
  pc: ["8471", "computers"],
  dabba: ["4819", "cartons", "boxes", "packaging"],
  box: ["4819", "cartons", "packaging"],
  software: ["998313", "it design", "software development"],
  saas: ["998313", "it software services"],
  app: ["998313", "software development"],
  consulting: ["998311", "management consulting"],
  advisory: ["998311", "management consulting"],
  audit: ["998222", "accounting", "bookkeeping"],
  accounting: ["998222", "auditing"],
  switch: ["8536", "switching", "fuses", "mcb"],
  pump: ["8413", "pumps", "liquids"],
  motor: ["8413", "electric motor", "pump"],
  compressor: ["8413", "8414", "air pump"],
  ac: ["8415", "air conditioning"],
  chair: ["9403", "furniture"],
  table: ["9403", "furniture"],
  sofa: ["9403", "furniture"],
  transport: ["996511", "goods transport", "gta"],
  transporter: ["996511", "road transport"],
  construction: ["9954", "civil engineering", "construction"],
  contractor: ["9954", "construction works"],
  food: ["996331", "restaurant services"],
  cafe: ["996331", "restaurant eating facilities"],
};

// In-memory cache for normalized suggestions
const cache = new Map<string, { timestamp: number; suggestions: HsnSuggestion[] }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCacheKey(companyId: string, title: string, description: string = ""): string {
  const norm = normalizeText(`${companyId}:${title}:${description}`);
  return crypto.createHash("sha256").update(norm).digest("hex");
}

function categoryFromChapter(code: string, isService: boolean): string {
  if (isService) {
    if (code.startsWith("998313")) return "Electronics & Computers";
    if (code.startsWith("9963")) return "Food, Beverages & FMCG";
    if (code.startsWith("9954") || code.startsWith("9987")) return "Electricals & Hardware";
    return "Business & Industrial";
  }
  const prefix = code.slice(0, 2);
  if (["84", "85"].includes(prefix)) {
    if (code.startsWith("8471") || code.startsWith("8517") || code.startsWith("8528")) {
      return "Electronics & Computers";
    }
    return "Electricals & Hardware";
  }
  if (["72", "73", "74", "76"].includes(prefix)) return "Electricals & Hardware";
  if (["61", "62", "64", "65"].includes(prefix)) return "Apparel & Accessories";
  if (["10", "11", "17", "19", "21", "22", "33", "34"].includes(prefix)) return "Food, Beverages & FMCG";
  if (["30"].includes(prefix)) return "Health & Pharma";
  if (["94"].includes(prefix)) return "Furniture & Decor";
  if (["48", "49"].includes(prefix)) return "Office Supplies";
  return "Business & Industrial";
}

/**
 * Retrieve candidates from PostgreSQL using:
 * 1. Company's own stock_item history (strongest signal)
 * 2. Exact/prefix match on code
 * 3. Trigram similarity + full-text search on hsn_sac_master
 * 4. Indian trade synonym expansion
 */
export async function getHsnCandidates(
  scope: ReportScope,
  title: string,
  description?: string,
): Promise<HsnCandidate[]> {
  const sql = createSql();
  const normalizedTitle = normalizeText(title);
  const normalizedDesc = normalizeText(description || "");
  const fullQuery = `${normalizedTitle} ${normalizedDesc}`.trim();

  if (!fullQuery) return [];

  // Check synonym hints
  const synonymCodes = new Set<string>();
  const words = fullQuery.split(" ");
  for (const word of words) {
    if (SYNONYM_MAP[word]) {
      const hint = SYNONYM_MAP[word][0];
      if (hint && /^\d+$/.test(hint)) synonymCodes.add(hint);
    }
  }

  // 1. Check company's own history
  let historyCandidateCode: string | null = null;
  try {
    const historyRows = await sql`
      SELECT hsn_sac
      FROM stock_item
      WHERE company_id = ${scope.companyId}
        AND hsn_sac IS NOT NULL
        AND (name ILIKE ${'%' + normalizedTitle + '%'} OR similarity(name, ${title}) > 0.3)
      ORDER BY similarity(name, ${title}) DESC
      LIMIT 1
    `;
    if (historyRows.length > 0 && historyRows[0]?.hsn_sac) {
      historyCandidateCode = historyRows[0].hsn_sac;
    }
  } catch {
    // If similarity extension or column error occurs, continue
  }

  // 2. Query hsn_sac_master
  const candidates: HsnCandidate[] = [];

  try {
    const rows = await sql`
      SELECT
        code, description, unit, is_service,
        cgst_rate, sgst_rate, igst_rate, cess_rate,
        effective_from, notification_ref,
        similarity(description, ${fullQuery}) as trgm_score
      FROM hsn_sac_master
      WHERE is_active = true
      ORDER BY
        CASE WHEN code = ${historyCandidateCode} THEN 100 ELSE 0 END DESC,
        CASE WHEN code = ANY(${Array.from(synonymCodes)}) THEN 50 ELSE 0 END DESC,
        similarity(description, ${fullQuery}) DESC,
        code ASC
      LIMIT 15
    `;

    for (const r of rows) {
      let score = Number(r.trgm_score || 0);
      if (r.code === historyCandidateCode) score += 2.0;
      if (synonymCodes.has(r.code)) score += 1.0;

      // Bonus if keyword appears in description
      for (const w of words) {
        if (w.length > 2 && r.description.toLowerCase().includes(w)) {
          score += 0.2;
        }
      }

      candidates.push({
        code: r.code,
        description: r.description,
        unit: r.unit || (r.is_service ? null : "PCS"),
        isService: Boolean(r.is_service),
        cgstRate: String(r.cgst_rate ?? "9.00"),
        sgstRate: String(r.sgst_rate ?? "9.00"),
        igstRate: String(r.igst_rate ?? "18.00"),
        cessRate: String(r.cess_rate ?? "0.00"),
        effectiveFrom: String(r.effective_from ?? "2017-07-01"),
        notificationRef: r.notificationRef ? String(r.notification_ref) : null,
        category: categoryFromChapter(r.code, Boolean(r.is_service)),
        score,
      });
    }
  } catch (err) {
    console.warn("hsn_sac_master candidate query warning:", err);
  }

  candidates.sort((a, b) => b.score - a.score);

  // Fill with curated local HSN_DIRECTORY matches if DB results are sparse
  if (candidates.length < 5) {
    const existingCodes = new Set(candidates.map((c) => c.code));
    for (const entry of HSN_DIRECTORY) {
      if (existingCodes.has(entry.code)) continue;
      const haystack = `${entry.code} ${entry.description} ${entry.category}`.toLowerCase();
      let score = 0;
      if (synonymCodes.has(entry.code)) score += 1.0;
      for (const w of words) {
        if (w.length >= 2 && haystack.includes(w)) {
          score += entry.code.startsWith(w) ? 1.5 : 0.25;
        }
      }
      if (score > 0) {
        const halfRate = (Number(entry.gstRate) / 2).toFixed(2);
        candidates.push({
          code: entry.code,
          description: entry.description,
          unit: entry.unit,
          isService: entry.isService,
          cgstRate: halfRate,
          sgstRate: halfRate,
          igstRate: Number(entry.gstRate).toFixed(2),
          cessRate: "0.00",
          effectiveFrom: "2017-07-01",
          notificationRef: entry.notificationRef,
          category: entry.category,
          score,
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
  }

  return candidates.slice(0, 15);
}

/**
 * AI Re-ranker (Pluggable):
 * Sends only the title, description, and candidates list to the router.
 * Times out in 4s with 1 retry. Fallbacks to pure retrieval on any failure.
 * STRICT: validates every returned code against candidate codes.
 */
export async function reRankCandidates(
  title: string,
  description: string,
  candidates: HsnCandidate[],
): Promise<HsnSuggestion[]> {
  if (candidates.length === 0) return [];

  // Default suggestions from candidates
  const fallbackSuggestions: HsnSuggestion[] = candidates.slice(0, 3).map((c, idx) => ({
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
    reason: `Matches '${title}' under Chapter ${c.code.slice(0, 2)} (${c.isService ? "Services" : "Goods"})`,
    confidence: idx === 0 ? 0.92 : idx === 1 ? 0.82 : 0.72,
    source: "retrieval",
  }));

  // Check if router is available
  try {
    const router = new AiProviderRouter({ env: process.env });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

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

    // Try completion with timeout
    const response = await Promise.race([
      router.complete(
        [{ role: "user", content: prompt }],
        undefined,
        { temperature: 0.1, maxTokens: 500 },
      ),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error("AI timeout")), 4000),
      ),
    ]);

    clearTimeout(timeout);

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
              reason: p.reason || `Matches '${title}' under Chapter ${match.code.slice(0, 2)}`,
              confidence: Math.max(0.1, Math.min(1.0, Number(p.confidence) || 0.85)),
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
    // Graceful fallback to pure retrieval
  }

  return fallbackSuggestions;
}

/**
 * Main suggestion service with caching
 */
export async function suggestHsnAndTax(
  scope: ReportScope,
  title: string,
  description?: string,
): Promise<{
  ok: boolean;
  suggestions: HsnSuggestion[];
  cached: boolean;
}> {
  if (!title || !title.trim()) {
    return { ok: true, suggestions: [], cached: false };
  }

  const cacheKey = getCacheKey(scope.companyId, title, description);
  const now = Date.now();
  const cachedEntry = cache.get(cacheKey);

  if (cachedEntry && now - cachedEntry.timestamp < CACHE_TTL_MS) {
    return { ok: true, suggestions: cachedEntry.suggestions, cached: true };
  }

  const candidates = await getHsnCandidates(scope, title, description);
  const suggestions = await reRankCandidates(title, description || "", candidates);

  cache.set(cacheKey, { timestamp: now, suggestions });
  return { ok: true, suggestions, cached: false };
}

/**
 * Validate that an HSN/SAC code exists in official master
 */
export async function validateHsnCode(code: string): Promise<boolean> {
  if (!code || !code.trim()) return false;
  const trimmed = code.trim();
  const sql = createSql();
  try {
    const rows = await sql`
      SELECT 1 FROM hsn_sac_master WHERE code = ${trimmed} AND is_active = true LIMIT 1
    `;
    if (rows.length > 0) return true;
  } catch {
    // Fall through to curated directory check
  }
  return HSN_DIRECTORY.some((entry) => entry.code === trimmed);
}
