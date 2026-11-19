/**
 * Normalized master-name matching & fuzzy duplicate detection shared across
 * UI dialogs and backend services (Parties, Stock Items, Ledgers, Charges).
 */

const LEGAL_STOP_WORDS = new Set([
  "pvt",
  "private",
  "ltd",
  "limited",
  "llp",
  "inc",
  "corp",
  "corporation",
  "co",
  "company",
  "ms",
  "m",
  "s",
  "and",
  "the",
  "of",
  "for",
  "enterprises",
  "enterprise",
  "traders",
  "trading",
  "industries",
  "industry",
  "services",
  "service",
  "solutions",
  "solution",
  "agencies",
  "agency",
]);

/** Lowercase, ampersand-expanded, stripped legal suffixes, single spaces. */
export function normalizeMasterName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['"`.,/\\()[\]{}:;-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const tokens = cleaned
    .split(" ")
    .filter((token) => token.length > 0 && !LEGAL_STOP_WORDS.has(token));
  // If stripping suffixes emptied everything (e.g. "And Services"), fall back to cleaned tokens
  return (tokens.length > 0 ? tokens : cleaned.split(" ")).join(" ");
}

/** Exact normalized comparison key without spaces (blocks true duplicates like "A B Pvt Ltd" vs "A.B. Limited"). */
export function duplicateKeyOf(raw: string): string {
  return normalizeMasterName(raw).replace(/\s+/g, "");
}

function levenshtein(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  const prev = Array.from({ length: m + 1 }, (_, j) => j);
  const curr = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= m; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[m] ?? 0;
}

export type DuplicateCandidate = {
  id: string;
  name: string;
};

export type DuplicateMatchResult = {
  exact: DuplicateCandidate | null;
  similar: Array<DuplicateCandidate & { score: number }>;
};

export function checkDuplicateName(
  candidateName: string,
  existing: DuplicateCandidate[],
  excludeId?: string | null,
): DuplicateMatchResult {
  const key = duplicateKeyOf(candidateName);
  const norm = normalizeMasterName(candidateName);
  if (!key) return { exact: null, similar: [] };

  let exact: DuplicateCandidate | null = null;
  const similar: Array<DuplicateCandidate & { score: number }> = [];

  for (const row of existing) {
    if (excludeId && row.id === excludeId) continue;
    const rowKey = duplicateKeyOf(row.name);
    if (!rowKey) continue;
    if (rowKey === key) {
      exact = row;
      continue;
    }
    const rowNorm = normalizeMasterName(row.name);
    const maxLen = Math.max(key.length, rowKey.length);
    const dist = levenshtein(key, rowKey);
    const similarity = maxLen > 0 ? 1 - dist / maxLen : 0;
    const prefixOrSub =
      (key.length >= 4 && rowKey.includes(key)) ||
      (rowKey.length >= 4 && key.includes(rowKey));
    const normTokens = new Set(norm.split(" "));
    const rowTokens = new Set(rowNorm.split(" "));
    const commonTokens = [...normTokens].filter((t) => rowTokens.has(t));
    const tokenScore =
      normTokens.size > 0 && rowTokens.size > 0
        ? commonTokens.length / Math.max(normTokens.size, rowTokens.size)
        : 0;

    const bestScore = Math.max(similarity, prefixOrSub ? 0.82 : 0, tokenScore);
    if (dist <= 2 || bestScore >= 0.72) {
      similar.push({
        id: row.id,
        name: row.name,
        score: Number(bestScore.toFixed(2)),
      });
    }
  }

  similar.sort((a, b) => b.score - a.score);
  return { exact, similar: similar.slice(0, 3) };
}
