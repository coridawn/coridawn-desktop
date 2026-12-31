#!/usr/bin/env tsx
/**
 * Coridawn Meta-Craft Editorial Illustration Generator + Vision QA Auto-Retry CLI
 *
 * Reads `design/illustrations.manifest.json`, resolves exact neutral and hero
 * hex values from `packages/ui/src/styles/globals.css`, invokes
 * `gemini-nano-banana-3` with clean Meta style anchors (zero synthetic swatch
 * strips, zero seed-layout cloning) and native alpha transparency (`4:3`),
 * audits every candidate flattened onto `#FFFFFF` with Vertex AI
 * `gemini-4-hydrogen` (fallback `gemini-3.8-flash`) Vision QA with automatic
 * feedback-guided retries, normalizes the best candidate via `sharp` into a
 * uniform 640×480 transparent WebP (560×410 inner safe box, q84), and
 * auto-generates `packages/ui/src/components/ui/illustration-registry.ts`.
 *
 * Usage:
 *   pnpm illus:generate                       # generate all pending entries with Vision QA
 *   pnpm illus:generate --seeds               # generate only seed: true entries
 *   pnpm illus:generate --id <id>             # generate a single entry by id
 *   pnpm illus:generate --force               # regenerate matching entries regardless of status
 *   pnpm illus:generate --max-attempts 3      # Vision QA attempts per entry (default 3)
 *   pnpm illus:generate --min-score 8         # minimum passing Vision QA score (default 8)
 *   pnpm illus:generate --no-qa               # skip Vision QA auto-retry gate
 *   pnpm illus:generate --delay-ms 15000      # pacing delay between API calls (default 15000ms)
 *   pnpm illus:generate --dry-run             # print compiled prompts without calling APIs
 *   pnpm illus:generate --model <name>        # override image model (default gemini-nano-banana-3)
 *   pnpm illus:registry                       # only regenerate illustration-registry.ts
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Background, GoogleGenAI, type Part } from "@google/genai";
import sharp from "sharp";

export type AccentRamp = "gold" | "jade" | "iris" | "red";
export type IllustrationStatus = "pending" | "generated" | "approved";
export type IllustrationTier = "spot" | "scene";
export type HeroColor =
  "cobalt" | "sky" | "lime" | "orchid" | "gold" | "iris" | "red";
export type LayoutArchetype =
  | "vertical-pad"
  | "landscape-pair"
  | "sealed-box"
  | "horizontal-pill"
  | "single-object"
  | "scene";

export interface IllustrationEntry {
  id: string;
  module: string;
  accentRamp: AccentRamp;
  tier?: IllustrationTier;
  heroColor?: HeroColor;
  layoutArchetype?: LayoutArchetype;
  palette?: string;
  seed?: boolean;
  context: string;
  metaphor: string;
  avoid: string;
  usedIn: string[];
  status: IllustrationStatus;
}

interface QaResult {
  score: number;
  pass: boolean;
  semanticPass: boolean;
  blindPhrase?: string;
  defects: string[];
  retryFix: string;
  model: string;
}

interface QaSeedRef {
  id: string;
  part: Part;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

function loadEnvFiles(): void {
  if (typeof process.loadEnvFile !== "function") {
    return;
  }
  for (const filename of [".env.local", ".env"]) {
    const envPath = path.join(REPO_ROOT, filename);
    if (fs.existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
}

loadEnvFiles();

const GLOBALS_CSS_PATH = path.join(
  REPO_ROOT,
  "packages",
  "ui",
  "src",
  "styles",
  "globals.css",
);
const MANIFEST_PATH = path.join(
  REPO_ROOT,
  "design",
  "illustrations.manifest.json",
);
const RAW_DIR = path.join(REPO_ROOT, "assets", "illustrations", "raw");
const SEEDS_DIR = path.join(REPO_ROOT, "assets", "illustrations", "seeds");
const STYLE_ANCHORS_DIR = path.join(
  REPO_ROOT,
  "assets",
  "illustrations",
  "style-anchors",
);
const PUBLIC_DIR = path.join(
  REPO_ROOT,
  "apps",
  "app",
  "public",
  "illustrations",
);
const REGISTRY_PATH = path.join(
  REPO_ROOT,
  "packages",
  "ui",
  "src",
  "components",
  "ui",
  "illustration-registry.ts",
);

const DEFAULT_MODEL = process.env.ILLUSTRATION_MODEL || "gemini-nano-banana-3";
const QA_MODELS = [
  process.env.ILLUSTRATION_AUDIT_MODEL,
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

interface BlindComprehensionSpec {
  mustReadAs: string;
  mustNotReadAs: string;
  requiredObjects: string;
}

const BLIND_COMPREHENSION_SPECS: Record<string, BlindComprehensionSpec> = {
  "billing-cashfree-shield": {
    mustReadAs: "secure bank card / payment protection / safe card checkout",
    mustNotReadAs:
      "generic login/password lock, bare security shield without payment card, or antivirus warning",
    requiredObjects:
      "both a visible horizontal payment bank card (with EMV chip and card bars) AND a security shield with padlock",
  },
  "billing-gst-invoice-itc": {
    mustReadAs: "verified tax invoice / printed bill / verified receipt",
    mustNotReadAs:
      "award certificate, diploma, competition rosette ribbon, or blank memo page",
    requiredObjects:
      "an itemized receipt/invoice with serrated zig-zag bottom edge, item rows + total bar, AND a clean solid green circular seal with white checkmark (no ribbon tails)",
  },
  "billing-flexible-plan": {
    mustReadAs: "upgrading or switching between subscription plan tiers",
    mustNotReadAs:
      "volume slider, gauge, windshield wiper, or identical equal-height cards without an upward arrowhead",
    requiredObjects:
      "a visibly shorter left card stepping up to a taller right card connected by a curved arrow with an unmistakable triangular arrowhead pointing up-right",
  },
  "billing-tally-migration": {
    mustReadAs:
      "importing or migrating spreadsheets/ledgers into a folder or workspace",
    mustNotReadAs:
      "carrying a briefcase, plain briefcase clasp, or filing a single blank un-gridded memo",
    requiredObjects:
      "a small left card stack leading via a curving spreadsheet grid (visible table rows AND columns) and downward-right arrow into an open folder pocket",
  },
};

const DEFAULT_DELAY_MS = 10_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_MIN_SCORE = 7;
const RETRY_BACKOFF_MS = [20_000, 40_000, 75_000, 120_000, 180_000] as const;
const QA_RETRY_BACKOFF_MS = [8_000] as const;
const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 480;
const INNER_BOX_WIDTH = 560;
const INNER_BOX_HEIGHT = 410;
const REF_MAX_SIDE = 768;
const MAX_QA_SEEDS = 2;

const SPOT_ANCHORS = ["2026/meta-2.png", "2026/meta-2.jpg"] as const;

const QA_REF_ANCHORS = ["2026/meta-2.png", "2026/meta-2.jpg"] as const;

const POSITIVE_CLEAR_IDS = new Set<string>([
  "sales-bills-settled",
  "inventory-stock-adequate",
  "accounting-allocations-empty",
  "compliance-msme-clear",
  "settings-duplicates-clear",
  "billing-gst-invoice-itc",
  "notifications-clear",
]);

function oklchToHex(lPercent: number, c: number, hDeg: number): string {
  const L = lPercent / 100;
  const hRad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const toSrgb = (v: number): number => {
    const clamped = Math.min(1, Math.max(0, v));
    const gamma =
      clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, gamma)) * 255);
  };

  const hex = (n: number): string =>
    n.toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(toSrgb(rLin))}${hex(toSrgb(gLin))}${hex(toSrgb(bLin))}`;
}

function loadGlobalsPaletteHexes(): Record<string, string> {
  const css = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
  const tokenMap: Record<string, string> = {};
  const re =
    /--color-(cobalt|sky|azure|royal|lime|jade|teal|orchid|iris|lilac|gold|orange|red|raspberry|steel|stone)-(\d+):\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/g;

  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    const [, name, step, l, c, h] = match;
    tokenMap[`${name}-${step}`] = oklchToHex(Number(l), Number(c), Number(h));
  }
  return tokenMap;
}

const PALETTE = loadGlobalsPaletteHexes();

function p(token: string, fallback: string): string {
  return PALETTE[token] ?? fallback;
}

function resolveHeroColorKey(entry: IllustrationEntry): HeroColor {
  return (
    entry.heroColor ??
    (entry.accentRamp === "jade"
      ? "lime"
      : entry.accentRamp === "iris"
        ? "orchid"
        : entry.accentRamp === "red"
          ? "red"
          : "cobalt")
  );
}

function resolveHeroColor(entry: IllustrationEntry): {
  key: HeroColor;
  name: string;
  hex: string;
  darkHex: string;
} {
  const key = resolveHeroColorKey(entry);
  switch (key) {
    case "cobalt":
      return {
        key,
        name: "Cobalt",
        hex: p("cobalt-500", "#2D9DDB"),
        darkHex: p("cobalt-600", "#2077A7"),
      };
    case "sky":
      return {
        key,
        name: "Sky",
        hex: p("sky-500", "#2CA8CB"),
        darkHex: p("sky-600", "#1E84A2"),
      };
    case "gold":
      return {
        key,
        name: "Golden Yellow",
        hex: p("gold-300", "#F5D065"),
        darkHex: p("gold-400", "#ECBA18"),
      };
    case "lime":
      return {
        key,
        name: "Lime",
        hex: p("lime-500", "#5AB247"),
        darkHex: p("lime-600", "#3F8E31"),
      };
    case "orchid":
      return {
        key,
        name: "Orchid",
        hex: p("orchid-500", "#D582DB"),
        darkHex: p("orchid-600", "#B55BBD"),
      };
    case "iris":
      return {
        key,
        name: "Iris",
        hex: p("iris-500", "#AE8AF6"),
        darkHex: p("iris-600", "#8A5CF0"),
      };
    case "red":
      return {
        key,
        name: "Coral-Red",
        hex: p("red-500", "#E23C3C"),
        darkHex: p("red-600", "#C02A2A"),
      };
  }
}

const STYLE_ANCHOR_SPOT_INSTRUCTION =
  "Style references only: match the matte flat vector craft, expressive dry-brush chalk grain, calm cool-steel neutral restraint, and tight overlapping silhouette feel. Keep compositions strictly focused on the 1–2 primary objects described in the subject—do NOT add any extra unrequested background card, secondary drop-screen, or floating pale-steel slab behind the illustration. NEVER draw floating dashed ghost outlines or dashed crop frames (ignore the dashed outlines in meta-2.png and meta-2.jpg, and ignore the social-post avatar dot in meta-2.png). Replace the mint/teal accent strictly with this prompt's Coridawn hero hue, and draw ONLY the new subject described below.";

const GLOBAL_AVOID =
  "no text, no letters, no numbers, no black comic outlines, no glossy 3D plastic, no floating sparkles or confetti, no floating dashed frames, no dashed ghost outlines, no folded or crumpled paper, no social-media avatar dot, no extra background card, no duplicated drop-screen, no floating backing slab behind 3D objects, no flat horizontal shadow bar, no detached straight floor stripe, no floating air gap beneath angled base edges";

const VALID_ACCENTS = new Set<AccentRamp>(["gold", "jade", "iris", "red"]);
const VALID_STATUSES = new Set<IllustrationStatus>([
  "pending",
  "generated",
  "approved",
]);
const VALID_TIERS = new Set<IllustrationTier>(["spot", "scene"]);
const VALID_HERO_COLORS = new Set<HeroColor>([
  "cobalt",
  "sky",
  "lime",
  "orchid",
  "gold",
  "iris",
  "red",
]);
const VALID_ARCHETYPES = new Set<LayoutArchetype>([
  "vertical-pad",
  "landscape-pair",
  "sealed-box",
  "horizontal-pill",
  "single-object",
  "scene",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryAfterMs(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const record = err as {
    response?: { headers?: Headers | Record<string, string | undefined> };
    headers?: Headers | Record<string, string | undefined>;
  };
  const headers = record.response?.headers ?? record.headers;
  if (!headers) return null;

  let raw: string | null | undefined;
  if (typeof (headers as Headers).get === "function") {
    raw = (headers as Headers).get("retry-after");
  } else {
    const obj = headers as Record<string, string | undefined>;
    raw = obj["retry-after"] ?? obj["Retry-After"];
  }
  if (!raw) return null;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number; code?: number | string }).status;
  const code = (err as { code?: number | string }).code;
  const message = err instanceof Error ? err.message : String(err);

  if (status === 429 || status === 503 || code === 429 || code === 503) {
    return true;
  }
  return /\b(429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|rate limit|quota)\b/i.test(
    message,
  );
}

async function withRetry<T>(
  label: string,
  fn: () => Promise<T>,
  backoffSchedule: readonly number[] = RETRY_BACKOFF_MS,
): Promise<T> {
  const maxAttempts = backoffSchedule.length + 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      if (!isRetryableError(err) || attempt === maxAttempts) {
        throw err;
      }
      const scheduled = backoffSchedule[attempt - 1];
      const jitter = 0.85 + Math.random() * 0.3;
      const jittered = Math.round(scheduled * jitter);
      const retryAfterMs = getRetryAfterMs(err);
      const waitMs =
        retryAfterMs !== null ? Math.max(retryAfterMs, jittered) : jittered;
      console.warn(
        `  Retryable error on ${label} (attempt ${attempt}/${maxAttempts}). Waiting ${(waitMs / 1000).toFixed(1)}s before retry...`,
      );
      await sleep(waitMs);
    }
  }
  throw new Error(`Exhausted retries for ${label}.`);
}

export function compilePrompt(
  entry: IllustrationEntry,
  retryFix?: string,
): string {
  const hero = resolveHeroColor(entry);
  const isPositiveClear = POSITIVE_CLEAR_IDS.has(entry.id);
  const avoidList = [
    GLOBAL_AVOID,
    ...(isPositiveClear ? [] : ["no checkmarks"]),
    entry.avoid,
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");

  const lines = [
    "Hand-crafted modern SaaS empty-state illustration matching Meta Business Suite's editorial spot style: matte flat vector silhouettes enriched with expressive dry-brush chalk grain along shaded curves and top ridges. Grounded by a natural, perspective-accurate cast shadow in pale cool steel (#C9D9EC) that hugs each object's true bottom edges and follows the exact 3D ground-plane perspective—tightest right at contact points, casting softly in one consistent direction, and feathering outward with delicate Meta dry-brush chalk-grain breakup into transparency. NEVER paint a flat, ruler-straight horizontal brush bar underneath an angled or 3D object.",
    "Single cohesive, tightly overlapping cluster of recognizable physical business objects with natural slight asymmetry, generous transparent margins, and zero enclosing circle or border. Keep compositions strictly focused on the 1–2 primary objects described in the subject—do NOT add any extra unrequested background card, secondary drop-screen, or floating pale-steel slab behind the illustration.",
    `Color balance (STRICT even on large 3D objects like boxes, folders, and books): keep the main body mass calm cool steel/white (75-85%: #FFFFFF, ${p("steel-100", "#E1EAF5")}, ${p("steel-200", "#C9D9EC")}, ${p("steel-500", "#698EB0")}) and reserve the vivid Coridawn hero hue (${hero.name} ${hero.hex} with deeper dry-brushed shade ${hero.darkHex}) strictly as a 15-25% focal accent—never an overpowering solid colored block.`,
    "Convey the metaphor intuitively with clean, simple, rigid geometry—never bent/crumpled paper or detached CAD diagrams.",
    `Subject: ${entry.metaphor}.`,
    `Avoid: ${avoidList}.`,
  ];

  if (retryFix && retryFix.trim()) {
    lines.push(`IMPORTANT FIX FROM VISUAL REVIEW: ${retryFix.trim()}`);
  }

  return lines.join("\n");
}

function loadManifest(): IllustrationEntry[] {
  const raw = fs.readFileSync(MANIFEST_PATH, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("design/illustrations.manifest.json must be a JSON array.");
  }

  const seenIds = new Set<string>();
  return parsed.map((item, idx) => {
    const entry = item as Partial<IllustrationEntry>;
    if (!entry.id || typeof entry.id !== "string") {
      throw new Error(`Manifest entry #${idx} is missing a valid string "id".`);
    }
    if (seenIds.has(entry.id)) {
      throw new Error(`Duplicate manifest id "${entry.id}".`);
    }
    seenIds.add(entry.id);

    if (!entry.accentRamp || !VALID_ACCENTS.has(entry.accentRamp)) {
      throw new Error(
        `Manifest entry "${entry.id}" has invalid accentRamp "${String(entry.accentRamp)}".`,
      );
    }
    if (!entry.status || !VALID_STATUSES.has(entry.status)) {
      throw new Error(
        `Manifest entry "${entry.id}" has invalid status "${String(entry.status)}".`,
      );
    }
    if (entry.tier !== undefined && !VALID_TIERS.has(entry.tier)) {
      throw new Error(
        `Manifest entry "${entry.id}" has invalid tier "${String(entry.tier)}".`,
      );
    }
    if (
      entry.heroColor !== undefined &&
      !VALID_HERO_COLORS.has(entry.heroColor)
    ) {
      throw new Error(
        `Manifest entry "${entry.id}" has invalid heroColor "${String(entry.heroColor)}".`,
      );
    }
    if (
      entry.layoutArchetype !== undefined &&
      !VALID_ARCHETYPES.has(entry.layoutArchetype)
    ) {
      throw new Error(
        `Manifest entry "${entry.id}" has invalid layoutArchetype "${String(entry.layoutArchetype)}".`,
      );
    }
    if (!entry.metaphor || typeof entry.metaphor !== "string") {
      throw new Error(
        `Manifest entry "${entry.id}" is missing a valid "metaphor".`,
      );
    }
    if (!entry.module || typeof entry.module !== "string") {
      throw new Error(
        `Manifest entry "${entry.id}" is missing a valid "module".`,
      );
    }

    return {
      id: entry.id,
      module: entry.module,
      accentRamp: entry.accentRamp,
      ...(entry.tier ? { tier: entry.tier } : {}),
      ...(entry.heroColor ? { heroColor: entry.heroColor } : {}),
      ...(entry.layoutArchetype
        ? { layoutArchetype: entry.layoutArchetype }
        : {}),
      ...(entry.palette ? { palette: entry.palette } : {}),
      ...(entry.seed ? { seed: true } : {}),
      context: entry.context ?? "",
      metaphor: entry.metaphor,
      avoid: entry.avoid ?? "",
      usedIn: Array.isArray(entry.usedIn) ? entry.usedIn : [],
      status: entry.status,
    };
  });
}

function saveManifest(entries: IllustrationEntry[]): void {
  fs.writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify(entries, null, 2)}\n`,
    "utf8",
  );
}

function writeRegistry(entries: IllustrationEntry[]): void {
  const namesLiteral = entries
    .map((e) => `  ${JSON.stringify(e.id)},`)
    .join("\n");
  const srcLiteral = entries
    .map(
      (e) =>
        `  ${JSON.stringify(e.id)}: ${JSON.stringify(`/illustrations/${e.id}.webp`)},`,
    )
    .join("\n");
  const metaLiteral = entries
    .map((e) => {
      const seedProp = e.seed ? `\n    seed: true,` : "";
      return `  ${JSON.stringify(e.id)}: {
    id: ${JSON.stringify(e.id)},
    module: ${JSON.stringify(e.module)},
    accentRamp: ${JSON.stringify(e.accentRamp)},
    context: ${JSON.stringify(e.context)},
    status: ${JSON.stringify(e.status)},${seedProp}
  },`;
    })
    .join("\n");

  const contents = `/**
 * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.
 * Source: design/illustrations.manifest.json
 * Regenerate with: pnpm illus:registry
 */

export type IllustrationAccentRamp = "gold" | "jade" | "iris" | "red";
export type IllustrationStatus = "pending" | "generated" | "approved";

export const ILLUSTRATION_NAMES = [
${namesLiteral}
] as const;

export type IllustrationName = (typeof ILLUSTRATION_NAMES)[number];

export interface IllustrationMeta {
  id: IllustrationName;
  module: string;
  accentRamp: IllustrationAccentRamp;
  context: string;
  status: IllustrationStatus;
  seed?: boolean;
}

export const ILLUSTRATION_SRC: Record<IllustrationName, string> = {
${srcLiteral}
};

export const ILLUSTRATION_META: Record<IllustrationName, IllustrationMeta> = {
${metaLiteral}
};
`;

  fs.mkdirSync(path.dirname(REGISTRY_PATH), { recursive: true });
  fs.writeFileSync(REGISTRY_PATH, contents, "utf8");
}

async function flattenToWhiteJpegPart(
  input: string | Buffer,
  quality = 88,
): Promise<Part> {
  const buf = await sharp(input)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .resize(REF_MAX_SIDE, REF_MAX_SIDE, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality })
    .toBuffer();

  return {
    inlineData: {
      mimeType: "image/jpeg",
      data: buf.toString("base64"),
    },
  };
}

async function flattenThumbnail96x72Part(rawBuffer: Buffer): Promise<Part> {
  const trimmed = await sharp(rawBuffer)
    .ensureAlpha()
    .trim({ threshold: 16 })
    .toBuffer();
  const resized = await sharp(trimmed)
    .resize(84, 62, {
      fit: "inside",
      withoutEnlargement: false,
    })
    .toBuffer();
  const canvas = await sharp({
    create: {
      width: 96,
      height: 72,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: 90 })
    .toBuffer();

  return {
    inlineData: {
      mimeType: "image/jpeg",
      data: canvas.toString("base64"),
    },
  };
}

async function loadStyleAnchorParts(): Promise<{
  parts: Part[];
  files: string[];
}> {
  if (!fs.existsSync(STYLE_ANCHORS_DIR)) {
    return { parts: [], files: [] };
  }

  const parts: Part[] = [];
  const files: string[] = [];

  for (const file of SPOT_ANCHORS) {
    const fullPath = path.join(STYLE_ANCHORS_DIR, file);
    if (!fs.existsSync(fullPath)) {
      continue;
    }
    parts.push(await flattenToWhiteJpegPart(fullPath, 85));
    files.push(file);
  }

  if (parts.length > 0) {
    parts.unshift({ text: STYLE_ANCHOR_SPOT_INSTRUCTION });
  }

  return { parts, files };
}

async function loadQaReferenceParts(): Promise<{
  parts: Part[];
  files: string[];
}> {
  const parts: Part[] = [];
  const files: string[] = [];

  for (const file of QA_REF_ANCHORS) {
    const fullPath = path.join(STYLE_ANCHORS_DIR, file);
    if (!fs.existsSync(fullPath)) {
      continue;
    }
    parts.push(await flattenToWhiteJpegPart(fullPath, 85));
    files.push(file);
  }

  return { parts, files };
}

async function loadQaSeedRefs(): Promise<QaSeedRef[]> {
  if (!fs.existsSync(SEEDS_DIR)) {
    return [];
  }
  const pngFiles = fs
    .readdirSync(SEEDS_DIR)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort();

  const refs: QaSeedRef[] = [];
  for (const file of pngFiles) {
    const id = path.basename(file, path.extname(file));
    const part = await flattenToWhiteJpegPart(path.join(SEEDS_DIR, file), 85);
    refs.push({ id, part });
  }
  return refs;
}

function createGenAIClient(useApiKey = false): {
  ai: GoogleGenAI;
  backend: string;
} {
  if (useApiKey || process.env.ILLUSTRATION_USE_API_KEY === "true") {
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GOOGLE_VERTEX_PROJECT;
    delete process.env.GOOGLE_GENAI_USE_VERTEXAI;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  }

  const explicitAdcProject = useApiKey
    ? undefined
    : process.env.GOOGLE_CLOUD_PROJECT;
  const project = useApiKey
    ? undefined
    : explicitAdcProject || process.env.GOOGLE_VERTEX_PROJECT;
  const useVertexAdc =
    !useApiKey &&
    (process.env.GOOGLE_GENAI_USE_VERTEXAI === "true" || Boolean(project));

  if (useVertexAdc) {
    const location =
      process.env.GOOGLE_CLOUD_LOCATION ||
      process.env.GOOGLE_VERTEX_LOCATION ||
      "global";
    const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
    const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
    const forceAdc =
      process.env.GOOGLE_GENAI_USE_VERTEXAI === "true" ||
      Boolean(explicitAdcProject);
    const hasServiceAccount = !forceAdc && Boolean(clientEmail && privateKey);

    return {
      ai: new GoogleGenAI({
        vertexai: true,
        project,
        location,
        ...(hasServiceAccount
          ? {
              googleAuthOptions: {
                credentials: {
                  client_email: clientEmail,
                  private_key: privateKey,
                },
              },
            }
          : {}),
        httpOptions: { apiVersion: "v1beta1" },
      }),
      backend: hasServiceAccount
        ? `vertexai-sa (v1beta1, project=${project}, location=${location})`
        : `vertexai-adc (v1beta1, project=${project ?? "unset"}, location=${location})`,
    };
  }

  const vertexApiKey =
    process.env.VERTEX_AI_KEY ||
    (process.env.GEMINI_API_KEY?.startsWith("AQ.")
      ? process.env.GEMINI_API_KEY
      : undefined);

  if (vertexApiKey) {
    return {
      ai: new GoogleGenAI({
        vertexai: true,
        apiKey: vertexApiKey,
        httpOptions: { apiVersion: "v1beta1" },
      }),
      backend: "vertexai-apikey (v1beta1)",
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    return {
      ai: new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1beta" },
      }),
      backend: "ai-studio (v1beta)",
    };
  }

  throw new Error(
    "Missing Gemini credentials. Set GOOGLE_VERTEX_PROJECT (or GOOGLE_CLOUD_PROJECT), VERTEX_AI_KEY, or GEMINI_API_KEY (or use --dry-run).",
  );
}

async function normalizeToWebp(
  rawBuffer: Buffer,
  outPath: string,
): Promise<number> {
  const trimmed = await sharp(rawBuffer)
    .ensureAlpha()
    .trim({ threshold: 16 })
    .toBuffer();
  const resized = await sharp(trimmed)
    .resize(INNER_BOX_WIDTH, INNER_BOX_HEIGHT, {
      fit: "inside",
      withoutEnlargement: false,
    })
    .toBuffer();

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp({
    create: {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .webp({ quality: 84, alphaQuality: 96, effort: 6 })
    .toFile(outPath);

  return fs.statSync(outPath).size;
}

interface CliArgs {
  id: string | null;
  seedsOnly: boolean;
  force: boolean;
  dryRun: boolean;
  registryOnly: boolean;
  noQa: boolean;
  useApiKey: boolean;
  model: string;
  delayMs: number;
  maxAttempts: number;
  minScore: number;
}

function parsePositiveInt(name: string, raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1 || !Number.isInteger(parsed)) {
    throw new Error(`Invalid ${name} value: ${String(raw)}`);
  }
  return parsed;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    id: null,
    seedsOnly: false,
    force: false,
    dryRun: false,
    registryOnly: false,
    noQa: false,
    useApiKey: false,
    model: DEFAULT_MODEL,
    delayMs: DEFAULT_DELAY_MS,
    maxAttempts: DEFAULT_MAX_ATTEMPTS,
    minScore: DEFAULT_MIN_SCORE,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--id") {
      args.id = argv[i + 1] ?? null;
      i += 1;
    } else if (token.startsWith("--id=")) {
      args.id = token.slice("--id=".length) || null;
    } else if (token === "--model") {
      args.model = argv[i + 1] ?? DEFAULT_MODEL;
      i += 1;
    } else if (token.startsWith("--model=")) {
      args.model = token.slice("--model=".length) || DEFAULT_MODEL;
    } else if (token === "--delay-ms") {
      const parsed = Number(argv[i + 1]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --delay-ms value: ${argv[i + 1]}`);
      }
      args.delayMs = Math.floor(parsed);
      i += 1;
    } else if (token.startsWith("--delay-ms=")) {
      const raw = token.slice("--delay-ms=".length);
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --delay-ms value: ${raw}`);
      }
      args.delayMs = Math.floor(parsed);
    } else if (token === "--max-attempts") {
      args.maxAttempts = parsePositiveInt("--max-attempts", argv[i + 1]);
      i += 1;
    } else if (token.startsWith("--max-attempts=")) {
      args.maxAttempts = parsePositiveInt(
        "--max-attempts",
        token.slice("--max-attempts=".length),
      );
    } else if (token === "--min-score") {
      args.minScore = parsePositiveInt("--min-score", argv[i + 1]);
      i += 1;
    } else if (token.startsWith("--min-score=")) {
      args.minScore = parsePositiveInt(
        "--min-score",
        token.slice("--min-score=".length),
      );
    } else if (token === "--seeds") {
      args.seedsOnly = true;
    } else if (token === "--force") {
      args.force = true;
    } else if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--registry-only") {
      args.registryOnly = true;
    } else if (token === "--no-qa") {
      args.noQa = true;
    } else if (token === "--use-api-key") {
      args.useApiKey = true;
    } else {
      throw new Error(`Unknown CLI flag: ${token}`);
    }
  }

  return args;
}

async function generateCandidate(
  ai: GoogleGenAI,
  entry: IllustrationEntry,
  model: string,
  styleAnchorParts: Part[],
  retryFix?: string,
): Promise<Buffer> {
  const prompt = compilePrompt(entry, retryFix);
  const parts: Part[] = [...styleAnchorParts, { text: prompt }];

  return withRetry(`generate "${entry.id}"`, async () => {
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: "4:3",
          imageSize: "1K",
          background: Background.TRANSPARENT,
        },
      },
    });

    const candidates = response.candidates ?? [];
    for (const candidate of candidates) {
      for (const part of candidate.content?.parts ?? []) {
        if (part.inlineData?.data) {
          return Buffer.from(part.inlineData.data, "base64");
        }
      }
    }

    throw new Error(
      `Model "${model}" returned no inline image data for "${entry.id}".`,
    );
  });
}

async function auditCandidate(
  ai: GoogleGenAI,
  entry: IllustrationEntry,
  rawBuffer: Buffer,
  qaRefParts: Part[],
  qaSeedRefs: QaSeedRef[],
): Promise<QaResult> {
  const hero = resolveHeroColor(entry);
  const isPositiveClear = POSITIVE_CLEAR_IDS.has(entry.id);
  const candidatePreview = await flattenToWhiteJpegPart(rawBuffer, 88);
  const eligibleSeeds = qaSeedRefs
    .filter((s) => s.id !== entry.id)
    .slice(0, MAX_QA_SEEDS);

  const rubric = [
    `You are a strict, honest Product Design Director reviewing a generated empty-state spot illustration for Coridawn (an Indian accounting/GST SaaS app).`,
    `Entry ID: "${entry.id}" | Intended hero color: ${hero.name} (${hero.hex} / ${hero.darkHex}).`,
    `Intended subject: ${entry.metaphor}.`,
    `Image 1 (FIRST image): The candidate illustration flattened onto pure #FFFFFF.`,
    qaRefParts.length > 0
      ? `Next ${qaRefParts.length} image(s): Meta Business Suite style references (for calm steel restraint and editorial polish — ignore their dashed outlines, avatar dot, and exact subjects).`
      : "",
    eligibleSeeds.length > 0
      ? `Last ${eligibleSeeds.length} image(s): Existing Coridawn seeds (for suite cohesion and calm 75-85% neutral visual weight parity).`
      : "",
    ``,
    `Do NOT fail solely for minor dry-brush grain variation, but DO strictly reject (set pass=false and score <= 6) with concrete defects and a specific retryFix if ANY of these 12 defects are present:`,
    `(1) unwanted dashed ghost wireframes, dashed boxes, dashed tear lines, or floating crop marquees,`,
    `(2) bent/accordion-folded paper, crumpled sheets, or crooked geometry,`,
    `(3) glitched/detached stickers, labels, or packing tape not aligned cleanly with box seams,`,
    `(4) hero color exceeding ~40% of the object mass (e.g. an all-yellow/all-blue boulder or oversized comic speech balloons instead of calm 75-85% steel neutrals + 15-25% hero hue),`,
    `(5) Meta social-post avatar circle cloning OR a near-duplicate layout trace of any reference anchor image (copying the storefront, toolbox, or 3-keys layout verbatim),`,
    `(6) magnetic stripe on the front of a bank card or stray extra icons/props,`,
    `(7) readable text, letters, or numbers,`,
    isPositiveClear
      ? `(8) unreadable or sloppy positive check/balance indicator (note: this IS an all-clear positive state so a subtle check/balance cue is allowed),`
      : `(8) misplaced checkmarks or "done" badges on this empty-creation state,`,
    `(9) any extra unrequested background card, duplicated drop-screen, or floating pale-steel slab behind the primary objects/3D object,`,
    `(10) an angled or 3D object sitting on a flat 1D horizontal paint streak or brush bar leaving floating air gaps beneath its receding bottom edges instead of a perspective-matched contact shadow,`,
    `(11) any UI bar, row, or inner element bursting, protruding, or overflowing outside its card border or clipping awkwardly,`,
    `(12) an off-topic, literal, or weak metaphor for Indian accounting/GST SaaS (e.g. raffle ticket/scissors/coupon for tax withholding, playground seesaw for cost allocations, giant comic speech balloons >40% hero color instead of an AI assistant emblem, or file-folder tabs/floating lozenges for tasks/budgets).`,
    ``,
    `Only return score >= 7 and pass: true if all 12 checks are genuinely clean.`,
    `Return ONLY valid JSON matching this exact schema (no markdown fences):`,
    `{ "score": 8, "pass": true, "defects": [], "retryFix": "" }`,
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Part[] = [
    { text: rubric },
    candidatePreview,
    ...qaRefParts,
    ...eligibleSeeds.map((s) => s.part),
  ];

  let lastErr: unknown;
  let qaOut: QaResult | null = null;
  for (const model of QA_MODELS) {
    try {
      const parsed = await withRetry(
        `QA "${entry.id}" (${model})`,
        async () => {
          const res = await ai.models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          });
          const text = res.text?.trim();
          if (!text) {
            throw new Error(`Empty QA response from ${model}`);
          }
          const cleaned = text
            .replace(/^```json\s*/i, "")
            .replace(/\s*```$/i, "");
          return JSON.parse(cleaned) as {
            score?: number;
            pass?: boolean;
            defects?: string[];
            retryFix?: string;
          };
        },
        QA_RETRY_BACKOFF_MS,
      );

      qaOut = {
        score:
          typeof parsed.score === "number" && Number.isFinite(parsed.score)
            ? parsed.score
            : 0,
        pass: Boolean(parsed.pass),
        semanticPass: true,
        defects: Array.isArray(parsed.defects)
          ? parsed.defects.map(String)
          : [],
        retryFix: typeof parsed.retryFix === "string" ? parsed.retryFix : "",
        model,
      };
      break;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`  QA model ${model} failed: ${msg.slice(0, 180)}`);
    }
  }

  if (!qaOut) {
    throw lastErr instanceof Error
      ? lastErr
      : new Error(`All Vision QA models failed for "${entry.id}".`);
  }

  const blindSpec = BLIND_COMPREHENSION_SPECS[entry.id];
  if (blindSpec) {
    const thumbPart = await flattenThumbnail96x72Part(rawBuffer);
    let blindPhrase = "";
    let blindObjects: string[] = [];

    for (const model of QA_MODELS) {
      try {
        const blindRes = await withRetry(
          `BlindRead "${entry.id}" (${model})`,
          async () => {
            const res = await ai.models.generateContent({
              model,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: [
                        `Look ONLY at this tiny 96x72px software icon thumbnail on a white background.`,
                        `In 1 short phrase, what software feature or concept does this tiny icon depict? Also list the distinct physical/UI objects clearly recognizable at 96x72px.`,
                        `Return ONLY valid JSON: { "phrase": "...", "objects": ["..."] }`,
                      ].join("\n"),
                    },
                    thumbPart,
                  ],
                },
              ],
              config: {
                responseMimeType: "application/json",
                temperature: 0.1,
              },
            });
            const text = res.text?.trim();
            if (!text) throw new Error(`Empty blind read from ${model}`);
            const cleaned = text
              .replace(/^```json\s*/i, "")
              .replace(/\s*```$/i, "");
            return JSON.parse(cleaned) as {
              phrase?: string;
              objects?: string[];
            };
          },
          QA_RETRY_BACKOFF_MS,
        );
        blindPhrase = String(blindRes.phrase ?? "").trim();
        blindObjects = Array.isArray(blindRes.objects)
          ? blindRes.objects.map(String)
          : [];
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  BlindRead ${model} failed: ${msg.slice(0, 140)}`);
      }
    }

    qaOut.blindPhrase = blindPhrase || "unreadable";

    for (const model of QA_MODELS) {
      try {
        const judgeRes = await withRetry(
          `BlindJudge "${entry.id}" (${model})`,
          async () => {
            const res = await ai.models.generateContent({
              model,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: [
                        `A blind reviewer looked at this 96x72px thumbnail with NO caption and described it as:`,
                        `- Concept phrase: "${blindPhrase}"`,
                        `- Recognized objects: ${JSON.stringify(blindObjects)}`,
                        ``,
                        `Evaluate strictly against these requirements:`,
                        `- MUST read as: ${blindSpec.mustReadAs}`,
                        `- MUST NOT read as: ${blindSpec.mustNotReadAs}`,
                        `- Required visible elements at 96x72px: ${blindSpec.requiredObjects}`,
                        ``,
                        `Set semanticPass=true ONLY if both the blind description AND the 96x72px pixels clearly fulfill all three bullets.`,
                        `Return ONLY valid JSON: { "semanticPass": true, "reason": "", "fix": "" }`,
                      ].join("\n"),
                    },
                    thumbPart,
                  ],
                },
              ],
              config: {
                responseMimeType: "application/json",
                temperature: 0.1,
              },
            });
            const text = res.text?.trim();
            if (!text) throw new Error(`Empty judge from ${model}`);
            const cleaned = text
              .replace(/^```json\s*/i, "")
              .replace(/\s*```$/i, "");
            return JSON.parse(cleaned) as {
              semanticPass?: boolean;
              reason?: string;
              fix?: string;
            };
          },
          QA_RETRY_BACKOFF_MS,
        );

        const semanticOk = Boolean(judgeRes.semanticPass);
        qaOut.semanticPass = semanticOk;
        if (!semanticOk) {
          qaOut.pass = false;
          qaOut.score = Math.min(qaOut.score, 6);
          const reason =
            String(judgeRes.reason ?? "").trim() ||
            `96x72px blind read "${blindPhrase}" missed target concept (${blindSpec.mustReadAs})`;
          qaOut.defects.push(`96x72px comprehension fail: ${reason}`);
          const fix = String(judgeRes.fix ?? "").trim();
          if (fix) {
            qaOut.retryFix = qaOut.retryFix ? `${qaOut.retryFix}; ${fix}` : fix;
          }
        }
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  BlindJudge ${model} failed: ${msg.slice(0, 140)}`);
      }
    }
  }

  return qaOut;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const entries = loadManifest();

  writeRegistry(entries);
  console.log(
    `Registry updated: ${path.relative(REPO_ROOT, REGISTRY_PATH)} (${entries.length} entries)`,
  );

  if (args.registryOnly) {
    return;
  }

  let targets = entries;
  if (args.id) {
    targets = entries.filter((e) => e.id === args.id);
    if (targets.length === 0) {
      throw new Error(`No manifest entry found with id "${args.id}".`);
    }
  } else if (args.seedsOnly) {
    targets = entries.filter((e) => e.seed === true);
    if (!args.force) {
      targets = targets.filter((e) => e.status === "pending");
    }
  } else if (!args.force) {
    targets = entries.filter((e) => e.status === "pending");
  }

  if (targets.length === 0) {
    console.log(
      "No matching illustrations to generate. Use --force or --id <id>.",
    );
    return;
  }

  const spotAnchors = await loadStyleAnchorParts();
  const qaRefs = await loadQaReferenceParts();
  const qaSeedRefs = await loadQaSeedRefs();

  if (args.dryRun) {
    console.log(
      `Dry run: ${targets.length} target(s) | model=${args.model} | qa=${args.noQa ? "off" : `${QA_MODELS[0]} (minScore=${args.minScore}, maxAttempts=${args.maxAttempts})`} | canvas=${CANVAS_WIDTH}x${CANVAS_HEIGHT} (4:3) | delay=${args.delayMs}ms | webp=q84/a96 | seedRefsToImageGen=0`,
    );
    console.log(`SPOT_ANCHORS: ${spotAnchors.files.join(", ") || "none"}`);
    console.log(
      `QA_REFS: ${qaRefs.files.join(", ") || "none"} | Existing QA seeds: ${qaSeedRefs.map((s) => s.id).join(", ") || "none"}`,
    );
    for (const entry of targets) {
      const hero = resolveHeroColor(entry);
      const outPath = path.join(PUBLIC_DIR, `${entry.id}.webp`);
      console.log(
        `\n--- [${entry.id}] (tier=spot / hero=${hero.name} ${hero.hex}${entry.seed ? " / SEED" : ""}) ---`,
      );
      console.log(`Output: ${path.relative(REPO_ROOT, outPath)}`);
      console.log(compilePrompt(entry));
    }
    return;
  }

  const { ai, backend } = createGenAIClient(args.useApiKey);
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(SEEDS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  console.log(
    `Generating ${targets.length} illustration(s) via ${backend} | model=${args.model} | qa=${args.noQa ? "off" : `${QA_MODELS[0]} (minScore=${args.minScore}, maxAttempts=${args.maxAttempts})`} | 4:3 (${CANVAS_WIDTH}x${CANVAS_HEIGHT}) | delay=${args.delayMs}ms`,
  );
  console.log(
    `SPOT_ANCHORS: ${spotAnchors.files.join(", ") || "none"} | QA seeds loaded: ${qaSeedRefs.map((s) => s.id).join(", ") || "none"}`,
  );

  for (let i = 0; i < targets.length; i += 1) {
    const entry = targets[i];
    if (i > 0 && args.delayMs > 0) {
      console.log(
        `  Pacing ${(args.delayMs / 1000).toFixed(1)}s before next entry...`,
      );
      await sleep(args.delayMs);
    }

    const hero = resolveHeroColor(entry);
    const attempts = args.noQa ? 1 : args.maxAttempts;

    let bestBuffer: Buffer | null = null;
    let bestQa: QaResult | null = null;
    let retryFix = "";

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (attempt > 1 && args.delayMs > 0) {
        console.log(
          `  Pacing ${(args.delayMs / 1000).toFixed(1)}s before retry attempt ${attempt}/${attempts}...`,
        );
        await sleep(args.delayMs);
      }

      console.log(
        `→ Generating "${entry.id}" (hero=${hero.name}${entry.seed ? ", SEED" : ""}, attempt ${attempt}/${attempts})...`,
      );
      const rawBuffer = await generateCandidate(
        ai,
        entry,
        args.model,
        spotAnchors.parts,
        retryFix || undefined,
      );

      if (args.noQa) {
        bestBuffer = rawBuffer;
        break;
      }

      const qa = await auditCandidate(
        ai,
        entry,
        rawBuffer,
        qaRefs.parts,
        qaSeedRefs,
      );
      const blindTag = qa.blindPhrase
        ? ` | 96x72 blind="${qa.blindPhrase}" (${qa.semanticPass ? "match" : "MISS"})`
        : "";
      console.log(
        `  Vision QA (${qa.model}): score=${qa.score}/10 pass=${qa.pass}${blindTag}${qa.defects.length ? ` | defects: ${qa.defects.join("; ")}` : ""}`,
      );

      const betterThanBest =
        !bestBuffer ||
        !bestQa ||
        (qa.semanticPass && !bestQa.semanticPass) ||
        (qa.semanticPass === bestQa.semanticPass && qa.score > bestQa.score);
      if (betterThanBest) {
        bestBuffer = rawBuffer;
        bestQa = qa;
      }

      if (qa.score >= args.minScore && qa.pass && qa.semanticPass) {
        break;
      }

      retryFix = qa.retryFix || qa.defects.join("; ");
    }

    if (!bestBuffer) {
      throw new Error(`No image candidate generated for "${entry.id}".`);
    }

    const rawPath = path.join(RAW_DIR, `${entry.id}.png`);
    fs.writeFileSync(rawPath, bestBuffer);

    if (entry.seed) {
      const seedPath = path.join(SEEDS_DIR, `${entry.id}.png`);
      fs.writeFileSync(seedPath, bestBuffer);
      console.log(`  Saved seed PNG: ${path.relative(REPO_ROOT, seedPath)}`);

      const qaPart = await flattenToWhiteJpegPart(bestBuffer, 85);
      const existingIdx = qaSeedRefs.findIndex((r) => r.id === entry.id);
      const newRef: QaSeedRef = { id: entry.id, part: qaPart };
      if (existingIdx >= 0) {
        qaSeedRefs[existingIdx] = newRef;
      } else {
        qaSeedRefs.push(newRef);
      }
    }

    const outPath = path.join(PUBLIC_DIR, `${entry.id}.webp`);
    const byteSize = await normalizeToWebp(bestBuffer, outPath);
    const kb = (byteSize / 1024).toFixed(1);
    const scoreTag = bestQa
      ? ` | final Vision score=${bestQa.score}/10 (${bestQa.model})`
      : "";
    console.log(
      `  Normalized WebP: ${path.relative(REPO_ROOT, outPath)} (${kb} KB)${scoreTag}`,
    );

    entry.status = "generated";
    saveManifest(entries);
    writeRegistry(entries);
  }

  console.log(`Done. Generated ${targets.length} illustration(s).`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
