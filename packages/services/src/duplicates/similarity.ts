import {
  extractSizeVariantTokens,
  normalizeCompactKey,
  normalizeDuplicateText,
  normalizeMasterNameKey,
  tokenizeNormalized,
} from "./normalize";

export interface NameSimilarityResult {
  score: number;
  isVariantOnly: boolean;
  reasons: string[];
}

/**
 * Optimal String Alignment / restricted Damerau-Levenshtein distance (symmetric, linear memory).
 */
export function damerauLevenshteinRatio(a: string, b: string): number {
  if (a === b) return 1;
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return 0;

  let prev2 = new Array<number>(m + 1).fill(0);
  let prev1 = Array.from({ length: m + 1 }, (_, j) => j);
  let curr = new Array<number>(m + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    const chA = a[i - 1];
    for (let j = 1; j <= m; j++) {
      const chB = b[j - 1];
      const cost = chA === chB ? 0 : 1;
      let val = Math.min(
        prev1[j]! + 1,
        curr[j - 1]! + 1,
        prev1[j - 1]! + cost,
      );
      if (i > 1 && j > 1 && chA === b[j - 2] && a[i - 2] === chB) {
        val = Math.min(val, prev2[j - 2]! + cost);
      }
      curr[j] = val;
    }
    const tmp = prev2;
    prev2 = prev1;
    prev1 = curr;
    curr = tmp;
  }

  const dist = prev1[m]!;
  return Math.max(0, Math.min(1, 1 - dist / Math.max(n, m)));
}

/**
 * Symmetric token-set Jaccard similarity.
 */
export function tokenSetJaccard(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Computes symmetric abbreviation/initialism heuristic (e.g. `Tata Consultancy` <-> `TCS`).
 */
export function abbreviationHeuristicScore(
  tokensA: string[],
  tokensB: string[],
): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const checkOneWay = (singleTokens: string[], multiTokens: string[]) => {
    if (singleTokens.length !== 1 || multiTokens.length < 2) return 0;
    const word = singleTokens[0]!;
    if (word.length < 2 || word.length > 6) return 0;
    const initials = multiTokens.map((t) => t[0] ?? "").join("");
    if (initials === word) return 0.78;
    if (initials.startsWith(word) && word.length >= 2) return 0.68;
    return 0;
  };
  return Math.max(
    checkOneWay(tokensA, tokensB),
    checkOneWay(tokensB, tokensA),
  );
}

/**
 * Symmetric prefix bonus when multi-character words share a substantial leading stem.
 */
export function commonPrefixScore(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  const maxLen = Math.max(normA.length, normB.length);
  const minLen = Math.min(normA.length, normB.length);
  if (minLen < 4) return 0;
  let common = 0;
  while (common < minLen && normA[common] === normB[common]) {
    common++;
  }
  if (common < 4) return 0;
  return common / maxLen;
}

/**
 * Pure deterministic, symmetric duplicate similarity evaluator.
 * Handles exact normalized matches, punctuation/space-insensitive compact matches,
 * typos (Damerau-Levenshtein), token reorderings (Jaccard), and numeric/size variants
 * (`PVC Pipe 20mm` vs `PVC Pipe 25mm` sorted into a lower distinct-variant tier).
 */
export function scoreNameSimilarity(
  rawA: string,
  rawB: string,
): NameSimilarityResult {
  const masterA = normalizeMasterNameKey(rawA);
  const masterB = normalizeMasterNameKey(rawB);
  if (!masterA || !masterB) {
    return { score: 0, isVariantOnly: false, reasons: [] };
  }

  if (masterA === masterB) {
    const identicalRaw = rawA.trim().toLowerCase() === rawB.trim().toLowerCase();
    return {
      score: 1,
      isVariantOnly: false,
      reasons: [
        identicalRaw
          ? "exact name match"
          : "same name ignoring case, punctuation, or spacing",
      ],
    };
  }

  const compactA = normalizeCompactKey(rawA);
  const compactB = normalizeCompactKey(rawB);
  if (compactA && compactA === compactB) {
    return {
      score: 0.98,
      isVariantOnly: false,
      reasons: ["same name ignoring spaces and formatting"],
    };
  }

  const normA = normalizeDuplicateText(rawA);
  const normB = normalizeDuplicateText(rawB);
  if (normA === normB) {
    return {
      score: 0.96,
      isVariantOnly: false,
      reasons: ["same name using equivalent unit labels"],
    };
  }

  const tokensA = tokenizeNormalized(rawA);
  const tokensB = tokenizeNormalized(rawB);
  const splitA = extractSizeVariantTokens(tokensA);
  const splitB = extractSizeVariantTokens(tokensB);

  // Size / dimension / variant difference check:
  // If both sides have numeric/size tokens, non-numeric base words are essentially identical,
  // and their numeric/size tokens differ (e.g. `PVC Pipe 20mm` vs `PVC Pipe 25mm`),
  // avoid false high-confidence duplicate alert; cap score into lower "variant_similar" tier.
  const baseJaccard = tokenSetJaccard(splitA.baseTokens, splitB.baseTokens);
  const numA = [...splitA.numericTokens].sort();
  const numB = [...splitB.numericTokens].sort();
  const numbersDiffer =
    numA.length > 0 &&
    numB.length > 0 &&
    (numA.length !== numB.length || numA.some((v, idx) => v !== numB[idx]));

  if (splitA.baseTokens.length > 0 && baseJaccard >= 0.85 && numbersDiffer) {
    // Symmetric deterministic ordering in message so scoreSimilarity(a,b).score === scoreSimilarity(b,a).score
    const firstSpec = numA.join(" ");
    const secondSpec = numB.join(" ");
    const [lo, hi] =
      firstSpec.localeCompare(secondSpec) <= 0
        ? [firstSpec, secondSpec]
        : [secondSpec, firstSpec];
    return {
      score: 0.64,
      isVariantOnly: true,
      reasons: [`differs only by size ${lo} vs ${hi} — likely a different item`],
    };
  }

  // Symmetric composite similarity
  const jaccard = tokenSetJaccard(tokensA, tokensB);
  const edit = damerauLevenshteinRatio(normA, normB);
  const prefix = commonPrefixScore(normA, normB);
  const abbrev = abbreviationHeuristicScore(tokensA, tokensB);

  const weighted = Math.max(
    abbrev,
    0.45 * jaccard + 0.42 * edit + 0.13 * prefix,
  );
  const score = Number(Math.max(0, Math.min(0.95, weighted)).toFixed(4));

  const reasons: string[] = [];
  if (abbrev >= 0.68) reasons.push("possible abbreviation match");
  if (jaccard >= 0.7) reasons.push("same words in a different order");
  if (edit >= 0.78) reasons.push("very close spelling");
  if (prefix >= 0.72 && edit < 0.78) reasons.push("matching name prefix");
  if (reasons.length === 0 && score >= 0.55) {
    reasons.push("similar name");
  }

  return {
    score,
    isVariantOnly: false,
    reasons,
  };
}
