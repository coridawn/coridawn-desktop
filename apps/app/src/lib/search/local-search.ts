import MiniSearch from "minisearch";
import {
  NAV_BY_ID,
  NAV_MANIFEST,
  type NavEntry,
} from "../../config/nav-manifest";

interface IndexedNavDoc {
  id: string;
  title: string;
  description: string;
  keywords: string;
  aliases: string;
  parentTitle: string;
  kind: NavEntry["kind"];
  advanced: boolean;
}

const docs: IndexedNavDoc[] = NAV_MANIFEST.map((entry) => {
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;
  return {
    id: entry.id,
    title: entry.title,
    description: entry.description,
    keywords: (entry.keywords ?? []).join(" "),
    aliases: (entry.aliases ?? []).join(" "),
    parentTitle: parent?.title ?? "",
    kind: entry.kind,
    advanced: Boolean(entry.advanced),
  };
});

const miniSearch = new MiniSearch<IndexedNavDoc>({
  fields: ["title", "aliases", "keywords", "parentTitle", "description"],
  storeFields: ["id"],
  searchOptions: {
    boost: {
      title: 3,
      aliases: 3,
      keywords: 2.5,
      parentTitle: 1.5,
      description: 1,
    },
    prefix: true,
    fuzzy: 0.2,
  },
});

miniSearch.addAll(docs);

export interface LocalSearchResult {
  entry: NavEntry;
  score: number;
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
  const trimmed = query.trim();
  if (!trimmed) return [];

  const hideAdvanced = options?.hideAdvanced ?? false;
  const cpcEnabled = options?.cpcEnabled ?? false;
  const recentIndex = new Map<string, number>();
  (options?.recentIds ?? []).forEach((id, idx) => recentIndex.set(id, idx));

  const hits = miniSearch.search(trimmed);
  const results: LocalSearchResult[] = [];

  for (const hit of hits) {
    const entry = NAV_BY_ID.get(String(hit.id));
    if (!entry) continue;
    // Skip internal alias entries (e.g. "(books alias)", "(money alias)") from user-facing results
    if (/\balias\)\s*\.?$/i.test(entry.description)) continue;
    if (hideAdvanced && entry.advanced) continue;
    if (entry.cpcOnly && !cpcEnabled) continue;
    const recencyBoost = recentIndex.has(entry.id)
      ? 2 / (1 + (recentIndex.get(entry.id) ?? 0))
      : 0;
    results.push({
      entry,
      score: hit.score + recencyBoost,
    });
  }

  results.sort((a, b) => b.score - a.score);
  return options?.limit ? results.slice(0, options.limit) : results;
}
