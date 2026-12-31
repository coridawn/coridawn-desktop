import {
  normalizeCompactKey,
  normalizeDuplicateText,
  normalizeMasterNameKey,
  normalizePartyComparisonKey,
  parseItemSignature,
  phoneticSkeleton,
  tokenizeNormalized,
  type ItemSignature,
} from "./normalize";
import type { DuplicateEntityType } from "./types";

export interface NameSimilarityResult {
  score: number;
  isVariantOnly: boolean;
  hasAttributeConflict: boolean;
  reasons: string[];
  differingFields: string[];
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
      let val = Math.min(prev1[j]! + 1, curr[j - 1]! + 1, prev1[j - 1]! + cost);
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
 * Symmetric Dice coefficient over token sets (handles token reordering gently).
 */
export function tokenSetDice(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  return (2 * intersection) / (setA.size + setB.size);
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
  return Math.max(checkOneWay(tokensA, tokensB), checkOneWay(tokensB, tokensA));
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

function listsDiffer(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  if (a.length !== b.length) return true;
  return a.some((val, i) => val !== b[i]);
}

function pairDiffLabel(a: string[], b: string[]): [string, string] {
  const sA = a.join(" ");
  const sB = b.join(" ");
  return sA.localeCompare(sB) <= 0 ? [sA, sB] : [sB, sA];
}

function stripCanonPrefix(val: string): string {
  const idx = val.indexOf(":");
  return idx >= 0 ? val.slice(idx + 1) : val;
}

/**
 * Hard guardrail detecting legitimate SKU variants that differ by capacity, weight,
 * dimension, apparel size, grade, color, pack multiplier, or model number.
 */
export function detectVariantAttributeConflict(
  sigA: ItemSignature,
  sigB: ItemSignature,
): { conflict: boolean; differingFields: string[] } {
  const differingFields: string[] = [];

  if (listsDiffer(sigA.numericCanonicalKeys, sigB.numericCanonicalKeys)) {
    const [lo, hi] = pairDiffLabel(
      sigA.numericCanonicalKeys.map(stripCanonPrefix),
      sigB.numericCanonicalKeys.map(stripCanonPrefix),
    );
    differingFields.push(`Spec: ${lo} vs ${hi}`);
  }
  if (listsDiffer(sigA.apparelSizes, sigB.apparelSizes)) {
    const [lo, hi] = pairDiffLabel(
      sigA.apparelSizes.map((s) => s.toUpperCase()),
      sigB.apparelSizes.map((s) => s.toUpperCase()),
    );
    differingFields.push(`Size: ${lo} vs ${hi}`);
  }
  if (listsDiffer(sigA.grades, sigB.grades)) {
    const [lo, hi] = pairDiffLabel(sigA.grades, sigB.grades);
    differingFields.push(`Grade/tier: ${lo} vs ${hi}`);
  }
  if (listsDiffer(sigA.colors, sigB.colors)) {
    const [lo, hi] = pairDiffLabel(sigA.colors, sigB.colors);
    differingFields.push(`Color: ${lo} vs ${hi}`);
  }
  if (listsDiffer(sigA.modelNumbers, sigB.modelNumbers)) {
    const [lo, hi] = pairDiffLabel(sigA.modelNumbers, sigB.modelNumbers);
    differingFields.push(`Model: ${lo} vs ${hi}`);
  }
  if (listsDiffer(sigA.packMultipliers, sigB.packMultipliers)) {
    const [lo, hi] = pairDiffLabel(
      sigA.packMultipliers.map(stripCanonPrefix),
      sigB.packMultipliers.map(stripCanonPrefix),
    );
    differingFields.push(`Pack: ${lo} vs ${hi}`);
  }

  return {
    conflict: differingFields.length > 0,
    differingFields,
  };
}

/**
 * Pure deterministic, symmetric duplicate similarity evaluator.
 * - Short-string guardrail (`< 4` alphanumeric chars never fuzzy-match, e.g. `"Pen"` vs `"Pan"`).
 * - Attribute-conflict guardrail suppresses item variants (`256GB` vs `512GB`, `M` vs `L`, `20mm` vs `25mm`)
 *   with a `-0.45` penalty so legitimate SKU variants pass silently with zero false alerts.
 * - Hybrid token-order-invariant + typo-resilient + Indian phonetic similarity.
 */
export function scoreNameSimilarity(
  rawA: string,
  rawB: string,
  opts?: { entity?: DuplicateEntityType },
): NameSimilarityResult {
  const isParty = opts?.entity === "party" || opts?.entity === "ledger";
  const masterA = isParty
    ? normalizePartyComparisonKey(rawA)
    : normalizeMasterNameKey(rawA);
  const masterB = isParty
    ? normalizePartyComparisonKey(rawB)
    : normalizeMasterNameKey(rawB);

  if (!masterA || !masterB) {
    return {
      score: 0,
      isVariantOnly: false,
      hasAttributeConflict: false,
      reasons: [],
      differingFields: [],
    };
  }

  if (masterA === masterB) {
    const identicalRaw =
      rawA.trim().toLowerCase() === rawB.trim().toLowerCase();
    return {
      score: 1,
      isVariantOnly: false,
      hasAttributeConflict: false,
      reasons: [
        identicalRaw
          ? "exact name match"
          : isParty
            ? "same business name ignoring honorifics, transliteration, or legal suffix"
            : "same name ignoring case, punctuation, or spacing",
      ],
      differingFields: [],
    };
  }

  const compactA = normalizeCompactKey(isParty ? masterA : rawA);
  const compactB = normalizeCompactKey(isParty ? masterB : rawB);

  // Short-string guardrail: strings shorter than 4 alphanumeric chars only match on exact identity
  if (compactA.length < 4 || compactB.length < 4) {
    if (compactA && compactA === compactB) {
      return {
        score: 0.98,
        isVariantOnly: false,
        hasAttributeConflict: false,
        reasons: ["exact compact match"],
        differingFields: [],
      };
    }
    return {
      score: 0,
      isVariantOnly: false,
      hasAttributeConflict: false,
      reasons: [],
      differingFields: [],
    };
  }

  if (compactA && compactA === compactB) {
    return {
      score: 0.98,
      isVariantOnly: false,
      hasAttributeConflict: false,
      reasons: ["same name ignoring spaces and formatting"],
      differingFields: [],
    };
  }

  const normA = normalizeDuplicateText(isParty ? masterA : rawA);
  const normB = normalizeDuplicateText(isParty ? masterB : rawB);
  if (normA === normB) {
    return {
      score: 0.96,
      isVariantOnly: false,
      hasAttributeConflict: false,
      reasons: ["same name using equivalent unit labels"],
      differingFields: [],
    };
  }

  const isItemLike =
    !opts?.entity ||
    opts.entity === "stock_item" ||
    opts.entity === "unit" ||
    opts.entity === "godown";

  if (isItemLike) {
    const sigA = parseItemSignature(rawA);
    const sigB = parseItemSignature(rawB);
    const attrCheck = detectVariantAttributeConflict(sigA, sigB);

    // Canonical spec equivalence with identical base words (e.g. `Sugar 1kg` vs `Sugar 1000g`)
    const baseDice = tokenSetDice(sigA.baseTokens, sigB.baseTokens);
    const sameCanonicalSpecs =
      sigA.numericCanonicalKeys.length > 0 &&
      sigA.numericCanonicalKeys.length === sigB.numericCanonicalKeys.length &&
      sigA.numericCanonicalKeys.every(
        (k, i) => k === sigB.numericCanonicalKeys[i],
      );

    if (!attrCheck.conflict && baseDice >= 0.9 && sameCanonicalSpecs) {
      return {
        score: 0.94,
        isVariantOnly: false,
        hasAttributeConflict: false,
        reasons: ["equivalent item name and unit measurement"],
        differingFields: [],
      };
    }

    if (attrCheck.conflict) {
      const tokensA = tokenizeNormalized(rawA);
      const tokensB = tokenizeNormalized(rawB);
      const rawWeighted =
        0.45 * tokenSetJaccard(tokensA, tokensB) +
        0.42 * damerauLevenshteinRatio(normA, normB) +
        0.13 * commonPrefixScore(normA, normB);
      // Hard -0.45 attribute conflict suppression so variants NEVER trigger false duplicate alerts
      const suppressedScore = Number(
        Math.max(0, Math.min(0.48, rawWeighted - 0.45)).toFixed(4),
      );
      return {
        score: suppressedScore,
        isVariantOnly: true,
        hasAttributeConflict: true,
        reasons: [
          `Distinct SKU variant (${attrCheck.differingFields.join(", ")})`,
        ],
        differingFields: attrCheck.differingFields,
      };
    }
  }

  const tokensA = tokenizeNormalized(isParty ? masterA : rawA);
  const tokensB = tokenizeNormalized(isParty ? masterB : rawB);

  const jaccard = tokenSetJaccard(tokensA, tokensB);
  const dice = tokenSetDice(tokensA, tokensB);
  const edit = damerauLevenshteinRatio(normA, normB);
  const sortedA = [...tokensA].sort().join(" ");
  const sortedB = [...tokensB].sort().join(" ");
  const sortedEdit = damerauLevenshteinRatio(sortedA, sortedB);
  const prefix = commonPrefixScore(normA, normB);
  const abbrev = abbreviationHeuristicScore(tokensA, tokensB);

  const skelA = isParty ? phoneticSkeleton(rawA) : "";
  const skelB = isParty ? phoneticSkeleton(rawB) : "";
  const phoneticEdit =
    isParty && skelA && skelB ? damerauLevenshteinRatio(skelA, skelB) : 0;

  // Token-order invariant + typo-resilient hybrid
  const orderInvariantScore =
    tokensA.length >= 2 && tokensB.length >= 2
      ? 0.52 * Math.max(jaccard, dice * 0.96) + 0.48 * sortedEdit
      : 0;
  const sequentialScore = 0.45 * jaccard + 0.42 * edit + 0.13 * prefix;
  const highEditBonus =
    edit >= 0.88 && tokensA.length === tokensB.length
      ? Math.min(0.95, edit * 0.96)
      : 0;
  const phoneticWeighted =
    isParty && phoneticEdit >= 0.88 ? 0.5 * dice + 0.5 * phoneticEdit : 0;

  const weighted = Math.max(
    abbrev,
    orderInvariantScore,
    sequentialScore,
    highEditBonus,
    phoneticWeighted,
  );
  const score = Number(Math.max(0, Math.min(0.95, weighted)).toFixed(4));

  const reasons: string[] = [];
  if (abbrev >= 0.68) reasons.push("possible abbreviation match");
  if (jaccard >= 0.7 || (dice >= 0.85 && sortedEdit >= 0.9)) {
    reasons.push("same words in a different order");
  }
  if (edit >= 0.78 || sortedEdit >= 0.82) reasons.push("very close spelling");
  if (phoneticWeighted >= 0.82) reasons.push("phonetic transliteration match");
  if (prefix >= 0.72 && edit < 0.78) reasons.push("matching name prefix");
  if (reasons.length === 0 && score >= 0.55) {
    reasons.push("similar name");
  }

  return {
    score,
    isVariantOnly: false,
    hasAttributeConflict: false,
    reasons,
    differingFields: [],
  };
}
