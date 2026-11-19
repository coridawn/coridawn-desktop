/**
 * Fuzzy & Trigram Entity Name Resolution for Parties, Items, and Ledgers.
 * Detects ambiguities and formats clarification questions with quick-pick chips.
 */

export interface ResolvedEntity {
  id: string;
  name: string;
  kind: "party" | "item" | "account";
  score: number;
}

export interface EntityResolutionResult {
  match: ResolvedEntity | null;
  isAmbiguous: boolean;
  candidates: ResolvedEntity[];
  clarificationMessage?: string;
  clarificationChips?: string[];
}

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Trigram generator for text
 */
function getTrigrams(text: string): Set<string> {
  const norm = `  ${normalize(text)} `;
  const trigrams = new Set<string>();
  for (let i = 0; i < norm.length - 2; i++) {
    trigrams.add(norm.substring(i, i + 3));
  }
  return trigrams;
}

/**
 * Dice coefficient / trigram similarity (0.0 to 1.0)
 */
export function trigramSimilarity(a: string, b: string): number {
  const normA = normalize(a);
  const normB = normalize(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normB.includes(normA) || normA.includes(normB)) {
    const lenRatio =
      Math.min(normA.length, normB.length) /
      Math.max(normA.length, normB.length);
    return 0.8 + 0.2 * lenRatio;
  }

  const triA = getTrigrams(normA);
  const triB = getTrigrams(normB);

  let matches = 0;
  for (const tri of triA) {
    if (triB.has(tri)) matches++;
  }

  return (2 * matches) / (triA.size + triB.size);
}

export function resolveEntity(
  query: string,
  candidates: Array<{
    id: string;
    name: string;
    kind: "party" | "item" | "account";
  }>,
  threshold = 0.45,
): EntityResolutionResult {
  const cleanQ = normalize(query);
  if (!cleanQ || candidates.length === 0) {
    return { match: null, isAmbiguous: false, candidates: [] };
  }

  const scored: ResolvedEntity[] = candidates
    .map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      score: trigramSimilarity(cleanQ, c.name),
    }))
    .filter((c) => c.score >= threshold)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { match: null, isAmbiguous: false, candidates: [] };
  }

  const top = scored[0]!;
  const second = scored[1];

  // If exact match (score 1.0) or only 1 match
  if (top.score === 1.0 || !second) {
    return { match: top, isAmbiguous: false, candidates: scored.slice(0, 5) };
  }

  // Ambiguity check: if top and second are very close (difference < 0.15)
  if (second && top.score - second.score < 0.15 && top.score < 0.95) {
    const ambigCandidates = scored.slice(0, 4);
    const kindLabel =
      top.kind === "party"
        ? "party / contact"
        : top.kind === "item"
          ? "item"
          : "account";
    return {
      match: null,
      isAmbiguous: true,
      candidates: ambigCandidates,
      clarificationMessage: `I found multiple ${kindLabel} matches for "${query}". Which one did you mean?`,
      clarificationChips: ambigCandidates.map((c) => c.name),
    };
  }

  return { match: top, isAmbiguous: false, candidates: scored.slice(0, 5) };
}

const entityCache = new Map<
  string,
  { result: EntityResolutionResult; expiresAt: number }
>();

export function resolveEntityCached(
  companyId: string,
  query: string,
  candidates: Array<{
    id: string;
    name: string;
    kind: "party" | "item" | "account";
  }>,
  threshold = 0.45,
  ttlMs = 5 * 60 * 1000,
): EntityResolutionResult {
  const cacheKey = `${companyId}:${normalize(query)}`;
  const now = Date.now();
  const cached = entityCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.result;
  }
  const result = resolveEntity(query, candidates, threshold);
  entityCache.set(cacheKey, { result, expiresAt: now + ttlMs });
  return result;
}
