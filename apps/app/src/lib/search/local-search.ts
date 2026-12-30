import {
  NAV_BY_ID,
  NAV_MANIFEST,
  type NavEntry,
} from "../../config/nav-manifest";

export interface LocalSearchResult {
  entry: NavEntry;
  score: number;
}

const ACTION_VERBS = new Set([
  "add",
  "new",
  "create",
  "record",
  "import",
  "export",
  "issue",
  "make",
  "post",
]);

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s/&-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(str: string): string[] {
  return normalize(str).split(" ").filter(Boolean);
}

function isInternalAlias(entry: NavEntry): boolean {
  return /\balias\)\s*\.?$/i.test(entry.description);
}

function scoreEntry(
  entry: NavEntry,
  rawQuery: string,
  tokens: string[],
  startsWithActionVerb: boolean,
): number {
  const title = normalize(entry.title);
  const titleWords = title.split(" ").filter(Boolean);
  const aliases = (entry.aliases ?? []).map(normalize).filter(Boolean);
  const keywords = (entry.keywords ?? []).map(normalize).filter(Boolean);
  const parentTitle = entry.parentId
    ? normalize(NAV_BY_ID.get(entry.parentId)?.title ?? "")
    : "";
  const description = normalize(entry.description);

  let base = 0;

  if (title === rawQuery) {
    base = 1000;
  } else if (title.startsWith(rawQuery)) {
    base = 900;
  } else if (
    tokens.length > 0 &&
    tokens.every((t) => titleWords.some((w) => w.startsWith(t)))
  ) {
    base = 750;
  } else if (aliases.some((a) => a === rawQuery || a.startsWith(rawQuery))) {
    base = 650;
  } else if (
    tokens.length > 0 &&
    tokens.every(
      (t) =>
        aliases.some((a) => a.split(" ").some((w) => w.startsWith(t))) ||
        keywords.some((k) => k.split(" ").some((w) => w.startsWith(t))) ||
        titleWords.some((w) => w.startsWith(t)),
    )
  ) {
    base = 600;
  } else if (title.includes(rawQuery)) {
    base = 400;
  } else if (
    aliases.some((a) => a.includes(rawQuery)) ||
    keywords.some((k) => k.includes(rawQuery))
  ) {
    base = 300;
  } else if (
    parentTitle &&
    tokens.every((t) => `${parentTitle} ${title}`.includes(t))
  ) {
    base = 220;
  } else if (rawQuery.length >= 3 && description.includes(rawQuery)) {
    base = 150;
  }

  if (base === 0) return 0;

  // Strongly prioritize actionable commands when user types an action verb ("add p" -> "Add party" #1)
  if (startsWithActionVerb && entry.kind === "action") {
    base += 150;
  }
  // Prefer shorter, more exact titles on ties
  base += Math.max(0, 30 - title.length) * 0.5;

  return base;
}

export function searchLocalManifest(
  query: string,
  options?: {
    hideAdvanced?: boolean;
    cpcEnabled?: boolean;
    recentIds?: readonly string[];
    limit?: number;
  },
): LocalSearchResult[] {
  const normQuery = normalize(query);
  if (!normQuery) return [];

  const tokens = tokenize(normQuery);
  const startsWithActionVerb =
    tokens.length > 0 && ACTION_VERBS.has(tokens[0]!);
  const hideAdvanced = options?.hideAdvanced ?? false;
  const cpcEnabled = options?.cpcEnabled ?? false;
  const recentIndex = new Map<string, number>();
  (options?.recentIds ?? []).forEach((id, idx) => recentIndex.set(id, idx));

  const seenKeys = new Set<string>();
  const results: LocalSearchResult[] = [];

  for (const entry of NAV_MANIFEST) {
    if (isInternalAlias(entry)) continue;
    if (hideAdvanced && entry.advanced) continue;
    if (entry.cpcOnly && !cpcEnabled) continue;

    const score = scoreEntry(entry, normQuery, tokens, startsWithActionVerb);
    if (score <= 0) continue;

    const dedupeKey = `${entry.kind}:${entry.href ?? entry.id}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const recencyBoost = recentIndex.has(entry.id)
      ? 2 / (1 + (recentIndex.get(entry.id) ?? 0))
      : 0;

    results.push({ entry, score: score + recencyBoost });
  }

  results.sort((a, b) => b.score - a.score);
  return options?.limit ? results.slice(0, options.limit) : results;
}
