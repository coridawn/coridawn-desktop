import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { embed, embedMany } from "ai";
import { resolveScoutEmbeddingModel } from "./provider";
import { neutralizeUntrustedText } from "./redaction";

export interface HelpDocChunk {
  chunkId: string;
  docId: string;
  title: string;
  heading: string;
  route: string;
  actionLabel: string;
  relatedRoutes: string[];
  keywords: string[];
  content: string;
  tokens: string[];
}

export interface HelpHit {
  chunk: HelpDocChunk;
  score: number;
  snippet: string;
}

interface StoredEmbeddingsFile {
  model: string;
  createdAt: string;
  vectors: Record<string, number[]>;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "you",
  "your",
  "how",
  "what",
  "where",
  "when",
  "can",
  "use",
  "are",
  "into",
  "any",
  "all",
  "under",
  "click",
  "open",
  "page",
  "screen",
  "new",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function findHelpDir(): string | null {
  const candidates = [
    resolve(process.cwd(), "content", "help"),
    resolve(process.cwd(), "..", "content", "help"),
    resolve(process.cwd(), "..", "..", "content", "help"),
  ];
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    candidates.push(resolve(here, "../../../../content/help"));
  } catch {
    // ignore in bundled runtimes
  }
  for (const dir of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ dir)) return dir;
  }
  return null;
}

function parseFrontmatter(raw: string): {
  meta: Record<string, string | string[]>;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) return { meta: {}, body: raw };
  const fmRaw = match[1] ?? "";
  const body = match[2] ?? "";
  const meta: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;

  for (const line of fmRaw.split(/\r?\n/)) {
    const listItem = /^\s*-\s+(.+)$/.exec(line);
    if (listItem && currentListKey) {
      const prev = meta[currentListKey];
      const arr = Array.isArray(prev) ? prev : [];
      arr.push(listItem[1]!.trim());
      meta[currentListKey] = arr;
      continue;
    }
    const kv = /^([a-zA-Z0-9_]+):\s*(.*)$/.exec(line);
    if (kv) {
      const k = kv[1]!.trim();
      const v = kv[2]!.trim();
      if (!v) {
        meta[k] = [];
        currentListKey = k;
      } else {
        meta[k] = v;
        currentListKey = null;
      }
    }
  }
  return { meta, body };
}

let cachedChunks: HelpDocChunk[] | null = null;
let cachedDocVectors: Record<string, number[]> | null = null;
let idfMap: Map<string, number> | null = null;
let avgDocLen = 60;
const queryEmbeddingCache = new Map<
  string,
  { vec: number[]; expiresAt: number }
>();

function loadDocVectors(): Record<string, number[]> {
  if (cachedDocVectors) return cachedDocVectors;
  const helpDir = findHelpDir();
  if (!helpDir) {
    cachedDocVectors = {};
    return cachedDocVectors;
  }
  const vecPath = resolve(helpDir, ".help-embeddings.json");
  if (existsSync(/*turbopackIgnore: true*/ vecPath)) {
    try {
      const parsed = JSON.parse(
        readFileSync(/*turbopackIgnore: true*/ vecPath, "utf8"),
      ) as StoredEmbeddingsFile;
      cachedDocVectors =
        parsed && typeof parsed.vectors === "object" ? parsed.vectors : {};
      return cachedDocVectors;
    } catch {
      cachedDocVectors = {};
      return cachedDocVectors;
    }
  }
  cachedDocVectors = {};
  return cachedDocVectors;
}

function loadHelpIndex(): {
  chunks: HelpDocChunk[];
  idf: Map<string, number>;
  avgLen: number;
} {
  if (cachedChunks && idfMap) {
    return {
      chunks: cachedChunks,
      idf: idfMap,
      avgLen: avgDocLen,
    };
  }

  const helpDir = findHelpDir();
  if (!helpDir) {
    cachedChunks = [];
    idfMap = new Map();
    return { chunks: [], idf: idfMap, avgLen: 60 };
  }

  const files = readdirSync(/*turbopackIgnore: true*/ helpDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  const chunks: HelpDocChunk[] = [];
  for (const file of files) {
    const raw = readFileSync(
      /*turbopackIgnore: true*/ resolve(helpDir, file),
      "utf8",
    );
    const { meta, body } = parseFrontmatter(raw);
    const docId = String(meta.id ?? file.replace(/\.md$/, ""));
    const title = String(meta.title ?? docId);
    const route = String(meta.route ?? "/");
    const actionLabel = String(meta.actionLabel ?? `Open ${title}`);
    const relatedRoutes = Array.isArray(meta.relatedRoutes)
      ? meta.relatedRoutes
      : [route];
    const keywords = Array.isArray(meta.keywords) ? meta.keywords : [];

    // Split Markdown body on ## headings so each section becomes a crisp retrievable chunk
    const sections = body.split(/\r?\n(?=##\s+)/);
    sections.forEach((sec, idx) => {
      const clean = neutralizeUntrustedText(sec.trim(), 4000);
      if (!clean) return;
      const firstLine = clean.split(/\r?\n/)[0] ?? "";
      const heading = firstLine.startsWith("#")
        ? firstLine.replace(/^#+\s*/, "").trim()
        : title;
      const searchable = `${title} ${heading} ${keywords.join(" ")} ${clean}`;
      chunks.push({
        chunkId: `${docId}#${idx}`,
        docId,
        title,
        heading,
        route,
        actionLabel,
        relatedRoutes,
        keywords,
        content: clean,
        tokens: tokenize(searchable),
      });
    });
  }

  // Precompute BM25 IDF
  const df = new Map<string, number>();
  let totalLen = 0;
  for (const ch of chunks) {
    totalLen += ch.tokens.length;
    const seen = new Set(ch.tokens);
    for (const tok of seen) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }
  const N = Math.max(1, chunks.length);
  const idf = new Map<string, number>();
  for (const [tok, freq] of df.entries()) {
    idf.set(tok, Math.log(1 + (N - freq + 0.5) / (freq + 0.5)));
  }

  cachedChunks = chunks;
  idfMap = idf;
  avgDocLen = chunks.length > 0 ? totalLen / chunks.length : 60;
  return { chunks, idf, avgLen: avgDocLen };
}

export function clearHelpIndexCache(): void {
  cachedChunks = null;
  cachedDocVectors = null;
  idfMap = null;
}

export function getAllHelpChunks(): HelpDocChunk[] {
  return loadHelpIndex().chunks;
}

/** Batch-embeds help text values via the configured Vertex AI embedding model. */
export async function embedHelpTexts(values: string[]): Promise<number[][]> {
  const model = await resolveScoutEmbeddingModel();
  if (!model) {
    throw new Error("Vertex embedding model is not configured.");
  }
  const { embeddings } = await embedMany({ model, values });
  return embeddings;
}

function scoreBm25(
  queryTokens: string[],
  rawQuery: string,
  chunk: HelpDocChunk,
  idf: Map<string, number>,
  avgLen: number,
): number {
  const k1 = 1.4;
  const b = 0.75;
  const tf = new Map<string, number>();
  for (const t of chunk.tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  const dl = Math.max(1, chunk.tokens.length);
  let score = 0;
  for (const q of queryTokens) {
    const f = tf.get(q) ?? 0;
    if (f === 0) continue;
    const termIdf = idf.get(q) ?? 0.5;
    score +=
      termIdf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * dl) / avgLen)));
  }

  // Exact keyword / heading phrase boosts
  const qLower = rawQuery.toLowerCase();
  for (const kw of chunk.keywords) {
    if (qLower.includes(kw.toLowerCase())) {
      score += 3.5;
    }
  }
  if (
    chunk.heading.toLowerCase().includes(qLower) ||
    qLower.includes(chunk.heading.toLowerCase())
  ) {
    score += 2.5;
  }
  return score;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function getQueryVectorFast(
  query: string,
  budgetMs = 45,
): Promise<number[] | null> {
  const key = query.trim().toLowerCase();
  const cached = queryEmbeddingCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.vec;
  }
  const model = await resolveScoutEmbeddingModel();
  if (!model) return null;

  try {
    const res = await Promise.race([
      embed({ model, value: query }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), budgetMs)),
    ]);
    if (res && res.embedding?.length) {
      queryEmbeddingCache.set(key, {
        vec: res.embedding,
        expiresAt: Date.now() + 600_000,
      });
      return res.embedding;
    }
  } catch {
    // non-fatal; BM25 still answers accurately
  }
  return null;
}

/**
 * Retrieves top-K grounded help chunks using hybrid BM25 + Vertex embedding cosine fusion
 * inside a strict latency budget (< 50ms).
 */
export async function searchHelpDocsHybrid(
  query: string,
  options?: {
    limit?: number;
    useEmbeddings?: boolean;
    embeddingBudgetMs?: number;
  },
): Promise<{ hits: HelpHit[]; elapsedMs: number; usedVector: boolean }> {
  const t0 = performance.now();
  const { chunks, idf, avgLen } = loadHelpIndex();
  if (chunks.length === 0) {
    return { hits: [], elapsedMs: 0, usedVector: false };
  }

  const limit = options?.limit ?? 3;
  const queryTokens = tokenize(query);
  const vectors = options?.useEmbeddings !== false ? loadDocVectors() : {};
  const hasPrecomputedVectors = Object.keys(vectors).length > 0;
  const queryVec =
    options?.useEmbeddings !== false && hasPrecomputedVectors
      ? await getQueryVectorFast(query, options?.embeddingBudgetMs ?? 45)
      : null;

  const scored = chunks
    .map((chunk) => {
      const bm25 = scoreBm25(queryTokens, query, chunk, idf, avgLen);
      const docVec = vectors[chunk.chunkId];
      const vecSim =
        queryVec && docVec
          ? Math.max(0, cosineSimilarity(queryVec, docVec))
          : 0;
      const combined = bm25 + vecSim * 4.0;
      return {
        chunk,
        score: combined,
        snippet: chunk.content.slice(0, 420),
      };
    })
    .filter((h) => h.score > 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    hits: scored,
    elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    usedVector: Boolean(queryVec),
  };
}
