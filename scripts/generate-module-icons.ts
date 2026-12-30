#!/usr/bin/env tsx
/**
 * Coridawn Module Icon Generator — Per-Module 256×256 IBM Blueprints + gemini-nano-banana-4
 * Uses 1:1 cropped IBM stroke blueprints from `ref-ibm-2.png`, `ref-ibm-4.png`, and `ref-ibm-3.png`
 * (zero `ref-ibm.png` solid-blob contamination) + strict Coridawn OKLCH dual-hue palette
 * + saturated `600` chromatic sub-icons for Light (`#FFFFFF`) & Dark (`#0B1220`) UI parity.
 *
 * Usage:
 *   pnpm icons:generate -- --only=sales,purchases --force              # 2-icon pilot -> scripts/references/pilot-preview.png
 *   pnpm icons:generate -- --only=sales --force                        # regenerate hero master (heroMinScore=8)
 *   pnpm icons:generate --force                                        # regenerate all 12 icons
 *   pnpm icons:generate --max-attempts 3                               # Vision QA attempts per icon (default 3)
 *   pnpm icons:generate --min-score 7                                  # minimum QA score for siblings (sales hero always >= 8)
 *   pnpm icons:generate --delay-ms 8000                                # pacing cooldown between calls (default 8000ms)
 *   pnpm icons:generate --no-qa                                        # skip Vision QA auto-retry gate
 *   pnpm icons:generate --dry-run                                      # print compiled prompts without API calls
 *   pnpm icons:generate --verify-only                                  # run transparency gate & rebuild contact sheet
 *   pnpm icons:generate --sheet-only                                   # rebuild contact sheet only
 *   pnpm icons:generate --use-api-key                                  # force API-key auth instead of Vertex ADC
 *   pnpm icons:generate --model <name>                                 # override image model (default gemini-nano-banana-4)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Background, GoogleGenAI, type Part } from "@google/genai";
import sharp from "sharp";

export type ModuleIconId =
  | "sales"
  | "purchases"
  | "accounting"
  | "inventory"
  | "banking"
  | "parties"
  | "gst"
  | "reports"
  | "controlling"
  | "automations"
  | "assets-bom"
  | "import-capture";

interface BlueprintSpec {
  source: "ibm2" | "ibm4" | "ibm3-bl";
  row: number;
  col: number;
  rotateDeg?: number;
  label: string;
}

interface ModuleIconSpec {
  id: ModuleIconId;
  label: string;
  blueprint: BlueprintSpec;
  palette: (p: (token: string, fallback: string) => string) => string;
  metaphor: (p: (token: string, fallback: string) => string) => string;
  mustReadAs: string;
  avoid: string;
}

interface QaResult {
  score: number;
  pass: boolean;
  defects: string[];
  retryFix: string;
  model: string;
}

interface IconRunSummary {
  id: ModuleIconId;
  status: "PASSED" | "FAILED_QA" | "SKIPPED_QA";
  score: number;
  attempts: number;
  bytes: number;
}

interface StyleRefs {
  ibmLightUniformStrip: Part;
  ibmFoundationStrip: Part;
  blueprintByModule: Record<ModuleIconId, Part>;
  dimsSummary: string;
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
const REFS_DIR = path.join(REPO_ROOT, "scripts", "references");
const REF_IBM_2_PATH = path.join(REFS_DIR, "ref-ibm-2.png");
const REF_IBM_3_PATH = path.join(REFS_DIR, "ref-ibm-3.png");
const REF_IBM_4_PATH = path.join(REFS_DIR, "ref-ibm-4.png");
const PUBLIC_ICONS_DIR = path.join(
  REPO_ROOT,
  "apps",
  "app",
  "public",
  "icons",
  "modules",
);
const RAW_ICONS_DIR = path.join(REPO_ROOT, "assets", "icons", "modules", "raw");
const FULL_QA_SHEET_PATH = path.join(
  REPO_ROOT,
  "design",
  "module-icons-qa-sheet.png",
);
const PILOT_PREVIEW_PATH = path.join(REFS_DIR, "pilot-preview.png");

const DEFAULT_MODEL = process.env.MODULE_ICON_MODEL || "gemini-nano-banana-4";
const QA_MODELS = [
  process.env.ILLUSTRATION_AUDIT_MODEL,
  "gemini-3.8-flash",
].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_MIN_SCORE = 7;
const DEFAULT_DELAY_MS = 8_000;
const RETRY_BACKOFF_MS = [15_000, 30_000, 60_000] as const;
const QA_RETRY_BACKOFF_MS = [10_000, 20_000] as const;

const CANVAS_SIZE = 128;
const OPTICAL_BOX_SIZE = 104;
const BLUEPRINT_TILE_SIZE = 256;
const BLUEPRINT_INNER_SIZE = 204;

const LIGHT_BG = { r: 255, g: 255, b: 255 };
const DARK_BG = { r: 11, g: 18, b: 32 };
const BLACK_BG = { r: 0, g: 0, b: 0 };

function rgbToHex(r: number, g: number, b: number): string {
  const hash = String.fromCharCode(35);
  return `${hash}${[r, g, b].map((c) => c.toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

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

  return rgbToHex(toSrgb(rLin), toSrgb(gLin), toSrgb(bLin));
}

function loadGlobalsPaletteHexes(): Record<string, string> {
  const css = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
  const tokenMap: Record<string, string> = {};
  const re =
    /--color-(cerulean|cobalt|sky|azure|royal|mint|lagoon|teal|jade|viridian|lime|pistachio|fern|sage|iris|violet|amethyst|grape|lilac|orchid|fuchsia|magenta|raspberry|bubblegum|gold|orange|steel)-(\d+):\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/g;

  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    const [, family, shade, lStr, cStr, hStr] = match;
    if (!family || !shade || !lStr || !cStr || !hStr) continue;
    tokenMap[`${family}-${shade}`] = oklchToHex(
      Number(lStr),
      Number(cStr),
      Number(hStr),
    );
  }
  return tokenMap;
}

const SHEET_COLORS = {
  lightBg: rgbToHex(LIGHT_BG.r, LIGHT_BG.g, LIGHT_BG.b),
  darkBg: rgbToHex(DARK_BG.r, DARK_BG.g, DARK_BG.b),
  divider: rgbToHex(226, 232, 240),
  labelLight: rgbToHex(51, 65, 85),
  labelDark: rgbToHex(203, 213, 225),
  headingLight: rgbToHex(15, 23, 42),
  headingDark: rgbToHex(248, 250, 252),
  pureBlack: rgbToHex(0, 0, 0),
} as const;

export const MODULE_ICON_SPECS: readonly ModuleIconSpec[] = [
  {
    id: "sales",
    label: "Sales & Billing",
    blueprint: {
      source: "ibm4",
      row: 2,
      col: 5,
      label:
        "ref-ibm-4.png Row 2 Col 5 (clean folded-corner invoice + 2 bars + checkmark)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("sky-400", "sky")} -> ${p("azure-500", "azure")} -> ${p("cobalt-600", "cobalt")} (fading smoothly over the last ~20% into the bottom-right opening); Part B saturated chromatic two horizontal invoice bars & checkmark strictly in ${p("cobalt-600", "cobalt")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact clean 32x32 IBM geometry of Image 1 (ref-ibm-4.png Row 2 Col 5) with slightly rounder (~3-3.5px on 32px grid) document & folded top-right corners: an upright softly rounded vertical invoice outline in a precision uniform (~1.8px on 32px grid) ${p("sky-400", "sky")} -> ${p("azure-500", "azure")} -> ${p("cobalt-600", "cobalt")} gradient stroke fading smoothly toward the bottom-right corner, containing ONLY TWO crisp rounded-cap horizontal invoice bars inside and ONE crisp proportional checkmark in the bottom-right opening strictly in ${p("cobalt-600", "cobalt")}.`,
    mustReadAs:
      "precise softly rounded sky-azure-cobalt open gradient-stroke invoice document with clean folded corner, two crisp horizontal bars, and a cobalt checkmark",
    avoid:
      "sharp 0px square corners, fragmented dot/code blocks, solid-filled blob, emerald/teal hues, pure-white or pure-black/navy-800 lines, drop shadows, outer tile",
  },
  {
    id: "purchases",
    label: "Purchases & Bills",
    blueprint: {
      source: "ibm4",
      row: 6,
      col: 5,
      label: "ref-ibm-4.png Row 6 Col 5 (IBM shopping bag + checkmark)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("lime-400", "lime")} -> ${p("lime-500", "limeMid")} -> ${p("fern-600", "fern")} (fresh vibrant Lime green — NO emerald/mint/seafoam! Fading smoothly over the last ~20% at bottom-right); Part B saturated chromatic checkmark strictly in ${p("fern-600", "fern")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-4.png Row 6 Col 5) with softly rounded (~3-3.5px on 32px grid) trapezoidal corners and smooth curved top handle in a precision uniform (~1.8px on 32px grid) vibrant meadow Lime ${p("lime-400", "lime")} -> ${p("lime-500", "limeMid")} -> ${p("fern-600", "fern")} gradient stroke fading cleanly at bottom-right, paired with ONE crisp rounded-cap checkmark in saturated ${p("fern-600", "fern")}.`,
    mustReadAs:
      "precise softly rounded vibrant lime-fern open gradient-stroke shopping bag with curved handle fading cleanly into a crisp fern-lime checkmark",
    avoid:
      "emerald or mint seafoam green hues, sharp 0px corners, solid-filled blob, padlock shape, pure-white or pure-black lines, drop shadows, outer tile",
  },
  {
    id: "accounting",
    label: "Accounting & Books",
    blueprint: {
      source: "ibm4",
      row: 2,
      col: 3,
      label:
        "ref-ibm-4.png Row 2 Col 3 (IBM bound ledger book with tabs & bars)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("cobalt-400", "cobalt")} -> ${p("royal-500", "royal")} -> ${p("iris-600", "iris")} (fading smoothly toward lower-left spine); Part B saturated chromatic horizontal entry bars strictly in ${p("iris-600", "iris")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-4.png Row 2 Col 3) with softly rounded (~3-3.5px on 32px grid) outer cover corners and rounded-cap horizontal spine tabs along the left edge in a precision uniform (~1.8px on 32px grid) ${p("cobalt-400", "cobalt")} -> ${p("royal-500", "royal")} -> ${p("iris-600", "iris")} gradient stroke fading cleanly at the bottom-left spine, enclosing crisp balanced rounded-cap horizontal ledger entry bars inside in saturated ${p("iris-600", "iris")}.`,
    mustReadAs:
      "precise softly rounded cobalt-royal-iris open gradient-stroke bound ledger book with left binding tabs and crisp horizontal iris entry bars",
    avoid:
      "sharp 0px corners, solid-filled book blob, bowtie silhouette, pure-white or pure-black lines, tiny unreadable multi-line noise, drop shadows, outer tile",
  },
  {
    id: "inventory",
    label: "Inventory & Stock",
    blueprint: {
      source: "ibm2",
      row: 8,
      col: 4,
      label: "ref-ibm-2.png Row 8 Col 4 (IBM isometric hexagon module)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("gold-400", "gold")} -> ${p("gold-500", "goldMid")} -> ${p("orange-500", "orange")} (vivid sunny yellow-gold to amber, fading cleanly at lower-left); Part B saturated warm deep amber inner hexagon focal accent strictly in ${p("orange-600", "orangeDeep")} (no dark blue, no black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-2.png Row 8 Col 4) with softly rounded (~3px radius on 32px grid) hexagon vertices in a precision uniform (~1.8px on 32px grid) sunny yellow-gold ${p("gold-400", "gold")} -> ${p("gold-500", "goldMid")} -> ${p("orange-500", "orange")} gradient stroke fading smoothly at the lower-left gap, interlocked cleanly with the smaller softly rounded hexagon seated in that opening in warm deeper amber ${p("orange-600", "orangeDeep")}.`,
    mustReadAs:
      "precise softly rounded yellow-gold-amber open gradient-stroke hexagon fading at lower-left with a crisp deep amber inner hexagon interlocked inside",
    avoid:
      "dark blue inner hexagon, muddy brown olive hues, missing side face, solid-filled blob, harsh 0px vertices, pure-black or pure-white lines, drop shadows, outer tile",
  },
  {
    id: "parties",
    label: "Parties",
    blueprint: {
      source: "ibm4",
      row: 8,
      col: 2,
      label: "ref-ibm-4.png Row 8 Col 2 (IBM 3-person group)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke background twin people ${p("iris-400", "iris")} -> ${p("violet-500", "violet")} -> ${p("fuchsia-500", "fuchsia")} (outer shoulder tails fading cleanly); Part B saturated chromatic foreground center person strictly in ${p("violet-600", "violetDeep")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-4.png Row 8 Col 2) with smooth rounded-cap arches and clean circular heads in a precision uniform (~1.8px on 32px grid) ${p("iris-400", "iris")} -> ${p("violet-500", "violet")} -> ${p("fuchsia-500", "fuchsia")} gradient stroke fading cleanly downward on flanking shoulders, framing ONE crisp centered foreground person silhouette in saturated ${p("violet-600", "violetDeep")}.`,
    mustReadAs:
      "precise iris-violet-fuchsia open gradient-stroke flanking twin figures framing a crisp centered violet foreground person",
    avoid:
      "solid-filled people blobs, mismatched head sizes, tiny facial clutter, pure-white or pure-black lines, drop shadows, outer tile",
  },
  {
    id: "banking",
    label: "Banking & Cash",
    blueprint: {
      source: "ibm4",
      row: 6,
      col: 2,
      label: "ref-ibm-4.png Row 6 Col 2 (IBM credit card + checkmark)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("cerulean-400", "cerulean")} -> ${p("azure-500", "azure")} -> ${p("cobalt-600", "cobalt")} (vivid Chalkhill Cobalt-Azure — NO seafoam green; fading cleanly at lower-right); Part B saturated chromatic detail bar & checkmark strictly in ${p("royal-600", "royal")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-4.png Row 6 Col 2) with softly rounded (~3-3.5px on 32px grid) card corners and unbroken rounded-cap stripe in a precision uniform (~1.8px on 32px grid) ${p("cerulean-400", "cerulean")} -> ${p("azure-500", "azure")} -> ${p("cobalt-600", "cobalt")} gradient stroke fading cleanly at the lower-right corner, paired with ONE short bottom-left rounded detail bar and ONE crisp proportional checkmark in saturated ${p("royal-600", "royal")}.`,
    mustReadAs:
      "precise softly rounded cerulean-azure-cobalt open gradient-stroke bank card with upper stripe fading cleanly into a crisp royal checkmark",
    avoid:
      "emerald or seafoam green hues, sharp 0px corners, solid-filled blob, black bar slicing border, currency digits, pure-white or pure-black lines, drop shadows, outer tile",
  },
  {
    id: "gst",
    label: "GST & Tax",
    blueprint: {
      source: "ibm2",
      row: 3,
      col: 16,
      label: "ref-ibm-2.png Row 3 Col 16 (IBM compliance shield + checkmark)",
    },
    palette: (p) =>
      `Part A open fading gradient stroke ${p("pistachio-400", "pistachio")} -> ${p("lime-500", "lime")} -> ${p("fern-600", "fern")} (pure vibrant Lime green — NO emerald/teal; fading cleanly at bottom opening); Part B saturated chromatic circular checkmark seal strictly in ${p("lime-600", "limeDeep")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-2.png Row 3 Col 16) with softly rounded (~3px radius on 32px grid) shield vertices and smooth rounded-cap inner detail bars in a precision uniform (~1.8px on 32px grid) vibrant Lime ${p("pistachio-400", "pistachio")} -> ${p("lime-500", "lime")} -> ${p("fern-600", "fern")} gradient stroke fading smoothly at bottom, paired cleanly with the crisp circular checkmark seal in saturated ${p("lime-600", "limeDeep")}.`,
    mustReadAs:
      "precise softly rounded pistachio-lime-fern open gradient-stroke shield fading cleanly toward a crisp lime circular checkmark seal",
    avoid:
      "emerald or teal hues, egg-shaped blob, harsh spiky 0px corners, solid-filled shield, pure-white or pure-black lines, % glyphs, drop shadows, outer tile",
  },
  {
    id: "reports",
    label: "Reports & Insights",
    blueprint: {
      source: "ibm2",
      row: 7,
      col: 12,
      label:
        "ref-ibm-2.png Row 7 Col 12 (IBM L-axis + ascending bars + trend arrow)",
    },
    palette: (p) =>
      `Part A open fading gradient L-axis & three ascending bars ${p("azure-400", "azure")} -> ${p("cobalt-500", "cobalt")} -> ${p("iris-600", "iris")} (axis tail fading cleanly); Part B saturated chromatic rising trendline arrow strictly in ${p("iris-600", "iris")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-2.png Row 7 Col 12) with a softly rounded (~3px on 32px grid) L-axis corner and rounded-cap ascending vertical bars in a precision uniform (~1.8px on 32px grid) ${p("azure-400", "azure")} -> ${p("cobalt-500", "cobalt")} -> ${p("iris-600", "iris")} gradient stroke, crowned above the bars by ONE crisp rounded-join rising zig-zag trendline arrow pointing up-right in saturated ${p("iris-600", "iris")}.`,
    mustReadAs:
      "precise softly rounded azure-cobalt-iris gradient L-axis and three vertical ascending bars topped by a crisp rising iris trendline arrow",
    avoid:
      "looks like lowercase letter i, chunky thick solid bars, sharp 0px joints, pure-white or pure-black lines, axis digits, drop shadows, outer tile",
  },
  {
    id: "controlling",
    label: "Cost & Profit Centres",
    blueprint: {
      source: "ibm2",
      row: 4,
      col: 4,
      label:
        "ref-ibm-2.png Row 4 Col 4 (IBM pie circle + separated quarter wedge)",
    },
    palette: (p) =>
      `Part A open fading gradient 270-degree circular arc ${p("fuchsia-400", "fuchsia")} -> ${p("orchid-500", "orchid")} -> ${p("iris-600", "iris")} (tail fading cleanly); Part B saturated chromatic separated 90-degree quarter-pie wedge strictly in ${p("iris-600", "iris")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact 32x32 IBM geometry of the cropped blueprint (ref-ibm-2.png Row 4 Col 4) with softly rounded (~2.5-3px on 32px grid) quarter-wedge corners in a precision uniform (~1.8px on 32px grid) ${p("fuchsia-400", "fuchsia")} -> ${p("orchid-500", "orchid")} -> ${p("iris-600", "iris")} gradient 270-degree circular arc fading smoothly at its tail, paired cleanly with ONE crisp separated top-right quarter-pie wedge outline in saturated ${p("iris-600", "iris")}.`,
    mustReadAs:
      "precise softly rounded fuchsia-orchid-iris 270-degree open gradient ring arc fading at tail beside a crisp separated iris quarter-pie wedge",
    avoid:
      "solid dark pie slice fill, blobby soft triangle, sharp 0px corner poke, pure-white or pure-black lines, % digits, drop shadows, outer tile",
  },
  {
    id: "automations",
    label: "Automations & Scout AI",
    blueprint: {
      source: "ibm2",
      row: 6,
      col: 7,
      label:
        "ref-ibm-2.png Row 6 Col 7 (IBM twin orbital arrows + center spark)",
    },
    palette: (p) =>
      `Part A symmetrical fading circular orbit arcs ${p("sky-400", "sky")} -> ${p("iris-500", "iris")} -> ${p("fuchsia-500", "fuchsia")} (Chalkhill Dawn Aurora gradient, tails fading cleanly); Part B crisp centered 4-point Coridawn dawn star strictly in ${p("iris-600", "iris")} (replace blueprint plus sign with crisp 4-point star; no pure black or white)`,
    metaphor: (p) =>
      `Follow the exact symmetrical circular orbit framing of Image 2 (ref-ibm-2.png Row 6 Col 7): TWO clean concentric orbital flow arcs with compact rounded-cap chevron arrowheads in a precision uniform (~1.8px on 32px grid) Dawn Aurora ${p("sky-400", "sky")} -> ${p("iris-500", "iris")} -> ${p("fuchsia-500", "fuchsia")} gradient stroke fading cleanly at trailing tails, replacing the blueprint plus with ONE crisp softly rounded 4-point Coridawn dawn star centered cleanly inside in saturated ${p("iris-600", "iris")}.`,
    mustReadAs:
      "two precise sky-iris-fuchsia open gradient-stroke orbital flow arcs with clean arrowheads framing a crisp centered iris 4-point dawn star",
    avoid:
      "flared pinched arrowheads, blurry neon glow halo, confetti dots, solid dark circle, pure-white or pure-black lines, drop shadows, outer tile",
  },
  {
    id: "assets-bom",
    label: "Assets & Manufacturing",
    blueprint: {
      source: "ibm2",
      row: 5,
      col: 1,
      label:
        "ref-ibm-2.png Row 5 Col 1 (two interlocking rounded open-stroke BOM frames + bold center square)",
    },
    palette: (p) =>
      `Part A two large bold diagonal interlocking rounded-square outlines in saturated sunny ${p("gold-500", "gold")} -> ${p("orange-500", "orange")} -> ${p("orange-600", "orangeDeep")} (rich amber-gold, ZERO pale washed-out gold-400; smooth ~20% fade-off where center block meets); Part B ONE bold rounded-square interlocking center block strictly in saturated ${p("iris-600", "iris")} (no pure black or white)`,
    metaphor: (p) =>
      `Trace the exact clean 32x32 geometry of the cropped blueprint (ref-ibm-2.png Row 5 Col 1): TWO large diagonal overlapping softly rounded (~3.5px radius on 32px grid) square outlines whose open ends fade smoothly to 0% opacity where they meet the center, drawn at the EXACT SAME BOLD UNIFORM (~1.9px on 32px grid / ~8px on 128px) stroke thickness as Image 1 ("sales") and Image 3 in saturated ${p("gold-500", "gold")} -> ${p("orange-500", "orange")} -> ${p("orange-600", "orangeDeep")}, linked cleanly dead-center by ONE crisp rounded-corner (~3px radius) square outline at the EXACT SAME BOLD ~1.9px stroke thickness in saturated ${p("iris-600", "iris")}.`,
    mustReadAs:
      "two bold gold-orange open gradient-stroke interlocking diagonal rounded squares linked cleanly dead-center by one bold iris rounded square — matching sibling stroke thickness 1:1",
    avoid:
      "thin 1px wireframe strokes, washed-out pale yellow on white, four scattered confetti boxes, sharp 0px corners, solid-filled squares, pure-white or pure-black lines, drop shadows, outer tile",
  },
  {
    id: "import-capture",
    label: "Import & Capture",
    blueprint: {
      source: "ibm3-bl",
      row: 1,
      col: 1,
      rotateDeg: -90,
      label:
        "ref-ibm-3.png bottom-left rotated (open rounded frame + entering arrow)",
    },
    palette: (p) =>
      `Part A open fading gradient U-frame ${p("sky-400", "sky")} -> ${p("cobalt-500", "cobalt")} -> ${p("royal-600", "royal")} (Chalkhill Sky-Cobalt-Royal — NO emerald/teal; top ends fading cleanly to 0% opacity); Part B saturated chromatic downward entering arrow strictly in ${p("cobalt-600", "cobaltDeep")} (no background grid lines, no pure black or white)`,
    metaphor: (p) =>
      `Follow the crisp open frame and entering arrow structure of the rotated blueprint (ref-ibm-3.png rotated upright — STRICTLY OMIT any faint gray background grid lines!) with softly rounded (~3-3.5px on 32px grid) U-tray corners and rounded caps in a precision uniform (~1.8px on 32px grid) ${p("sky-400", "sky")} -> ${p("cobalt-500", "cobalt")} -> ${p("royal-600", "royal")} gradient stroke fading cleanly at the top ends, paired with ONE crisp rounded-cap downward arrow entering cleanly inside in saturated ${p("cobalt-600", "cobaltDeep")}.`,
    mustReadAs:
      "precise softly rounded sky-cobalt-royal open gradient-stroke U-tray fading cleanly at top ends with a crisp downward cobalt arrow entering inside",
    avoid:
      "emerald or green hues, background grid squares/lines, sharp 0px corners, solid filled tray, pure-white or pure-black lines, drop shadows, outer tile",
  },
] as const;

function findMergedSpans(
  flags: boolean[],
  minGap: number,
  minLen = 8,
): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i <= flags.length; i += 1) {
    const active = i < flags.length && flags[i]!;
    if (active && start === -1) {
      start = i;
    } else if (!active && start !== -1) {
      spans.push([start, i - 1]);
      start = -1;
    }
  }
  const merged: Array<[number, number]> = [];
  for (const cur of spans) {
    if (merged.length > 0 && cur[0] - merged[merged.length - 1]![1] <= minGap) {
      merged[merged.length - 1]![1] = cur[1];
    } else {
      merged.push([cur[0], cur[1]]);
    }
  }
  return merged.filter(([a, b]) => b - a >= minLen);
}

async function detectIbm2Grid(): Promise<{
  cols: Array<[number, number]>;
  rows: Array<[number, number]>;
}> {
  if (!fs.existsSync(REF_IBM_2_PATH)) {
    throw new Error(`Missing IBM light reference image: ${REF_IBM_2_PATH}`);
  }
  const { data, info } = await sharp(REF_IBM_2_PATH)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const colFlags = Array.from({ length: info.width }, (_, x) => {
    for (let y = 0; y < info.height; y += 1) {
      const k = (y * info.width + x) * info.channels;
      if (Math.min(data[k]!, data[k + 1]!, data[k + 2]!) < 235) return true;
    }
    return false;
  });
  const rowFlags = Array.from({ length: info.height }, (_, y) => {
    for (let x = 0; x < info.width; x += 1) {
      const k = (y * info.width + x) * info.channels;
      if (Math.min(data[k]!, data[k + 1]!, data[k + 2]!) < 235) return true;
    }
    return false;
  });

  const cols = findMergedSpans(colFlags, 8);
  const rows = findMergedSpans(rowFlags, 8);
  if (cols.length < 16 || rows.length < 8) {
    throw new Error(
      `Unexpected ref-ibm-2 grid (${cols.length}x${rows.length}, expected >=16x8)`,
    );
  }
  return { cols, rows };
}

async function detectIbm4Grid(): Promise<
  Array<{ y0: number; y1: number; cols: Array<[number, number]> }>
> {
  if (!fs.existsSync(REF_IBM_4_PATH)) {
    throw new Error(`Missing IBM finance reference image: ${REF_IBM_4_PATH}`);
  }
  const { data, info } = await sharp(REF_IBM_4_PATH)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rowFlags = Array.from({ length: info.height }, (_, y) => {
    for (let x = 0; x < info.width; x += 1) {
      const k = (y * info.width + x) * info.channels;
      if (Math.max(data[k]!, data[k + 1]!, data[k + 2]!) > 25) return true;
    }
    return false;
  });
  const rows = findMergedSpans(rowFlags, 15);
  if (rows.length < 8) {
    throw new Error(`Unexpected ref-ibm-4 rows (${rows.length}, expected >=8)`);
  }

  return rows.map(([y0, y1]) => {
    const colFlags = Array.from({ length: info.width }, (_, x) => {
      for (let y = y0; y <= y1; y += 1) {
        const k = (y * info.width + x) * info.channels;
        if (Math.max(data[k]!, data[k + 1]!, data[k + 2]!) > 25) return true;
      }
      return false;
    });
    return {
      y0,
      y1,
      cols: findMergedSpans(colFlags, 15),
    };
  });
}

async function detectIbm3BottomCells(): Promise<
  Array<{ x0: number; x1: number; y0: number; y1: number }>
> {
  if (!fs.existsSync(REF_IBM_3_PATH)) {
    throw new Error(
      `Missing IBM foundation reference image: ${REF_IBM_3_PATH}`,
    );
  }
  const { data, info } = await sharp(REF_IBM_3_PATH)
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Bottom row of 4 large closeups sits in the lower half (y >= 1000 on 1400x1556)
  const yStart = Math.floor(info.height * 0.65);
  const yEnd = Math.floor(info.height * 0.88);
  const rowFlags = Array.from({ length: yEnd - yStart + 1 }, (_, dy) => {
    const y = yStart + dy;
    for (let x = 0; x < info.width; x += 1) {
      const k = (y * info.width + x) * info.channels;
      if (Math.max(data[k]!, data[k + 1]!, data[k + 2]!) > 140) return true;
    }
    return false;
  });
  const rowSpans = findMergedSpans(rowFlags, 20, 40);
  const [relY0, relY1] = rowSpans[0] ?? [104, 299];
  const y0 = yStart + relY0;
  const y1 = yStart + relY1;

  const colFlags = Array.from({ length: info.width }, (_, x) => {
    for (let y = y0; y <= y1; y += 1) {
      const k = (y * info.width + x) * info.channels;
      if (Math.max(data[k]!, data[k + 1]!, data[k + 2]!) > 140) return true;
    }
    return false;
  });
  const colSpans = findMergedSpans(colFlags, 20, 40);
  if (colSpans.length < 4) {
    throw new Error(
      `Unexpected ref-ibm-3 bottom row columns (${colSpans.length}, expected 4)`,
    );
  }
  return colSpans.map(([x0, x1]) => ({ x0, x1, y0, y1 }));
}

async function normalizeBlueprintTile(
  srcPath: string,
  rect: { left: number; top: number; width: number; height: number },
  bgRgb: { r: number; g: number; b: number },
  rotateDeg = 0,
): Promise<Buffer> {
  const pad = 4;
  const meta = await sharp(srcPath).metadata();
  const maxW = meta.width ?? rect.left + rect.width;
  const maxH = meta.height ?? rect.top + rect.height;
  const left = Math.max(0, rect.left - pad);
  const top = Math.max(0, rect.top - pad);
  const width = Math.min(maxW - left, rect.width + pad * 2);
  const height = Math.min(maxH - top, rect.height + pad * 2);

  // Flush extract -> buffer before rotate so sharp does not reorder pipeline ops
  const extracted = await sharp(srcPath)
    .extract({ left, top, width, height })
    .png()
    .toBuffer();

  let pipeline = sharp(extracted);
  if (rotateDeg !== 0) {
    pipeline = pipeline.rotate(rotateDeg);
  }

  const resized = await pipeline
    .resize(BLUEPRINT_INNER_SIZE, BLUEPRINT_INNER_SIZE, {
      fit: "inside",
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: BLUEPRINT_TILE_SIZE,
      height: BLUEPRINT_TILE_SIZE,
      channels: 4,
      background: { ...bgRgb, alpha: 1 },
    },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .png()
    .toBuffer();
}

async function buildIbmFoundationStrip(): Promise<{
  pngBuffer: Buffer;
  width: number;
  height: number;
}> {
  const cropW = 1280;
  const cropH = 260;
  const targetW = 1152;
  const pngBuffer = await sharp(REF_IBM_3_PATH)
    .extract({ left: 60, top: 1060, width: cropW, height: cropH })
    .resize(targetW, null, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  const meta = await sharp(pngBuffer).metadata();
  return {
    pngBuffer,
    width: meta.width ?? targetW,
    height: meta.height ?? cropH,
  };
}

async function buildIbmLightUniformStrip(): Promise<{
  pngBuffer: Buffer;
  width: number;
  height: number;
}> {
  const targetW = 990;
  const pngBuffer = await sharp(REF_IBM_2_PATH)
    .extract({ left: 30, top: 368, width: 495, height: 68 })
    .resize(targetW, null, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  const meta = await sharp(pngBuffer).metadata();
  return {
    pngBuffer,
    width: meta.width ?? targetW,
    height: meta.height ?? 136,
  };
}

function getReferenceStatus(): {
  refIbm2Exists: boolean;
  refIbm3Exists: boolean;
  refIbm4Exists: boolean;
  salesMasterExists: boolean;
} {
  return {
    refIbm2Exists: fs.existsSync(REF_IBM_2_PATH),
    refIbm3Exists: fs.existsSync(REF_IBM_3_PATH),
    refIbm4Exists: fs.existsSync(REF_IBM_4_PATH),
    salesMasterExists: fs.existsSync(path.join(PUBLIC_ICONS_DIR, "sales.webp")),
  };
}

async function loadStyleRefs(): Promise<StyleRefs> {
  const [g2, g4, g3Bottom, lightStrip, foundationStrip] = await Promise.all([
    detectIbm2Grid(),
    detectIbm4Grid(),
    detectIbm3BottomCells(),
    buildIbmLightUniformStrip(),
    buildIbmFoundationStrip(),
  ]);

  const toPart = (buf: Buffer): Part => ({
    inlineData: {
      mimeType: "image/png",
      data: buf.toString("base64"),
    },
  });

  const blueprintEntries = await Promise.all(
    MODULE_ICON_SPECS.map(async (spec) => {
      const bp = spec.blueprint;
      let tileBuf: Buffer;
      if (bp.source === "ibm2") {
        const [y0, y1] = g2.rows[bp.row - 1]!;
        const [x0, x1] = g2.cols[bp.col - 1]!;
        tileBuf = await normalizeBlueprintTile(
          REF_IBM_2_PATH,
          { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 },
          LIGHT_BG,
          bp.rotateDeg ?? 0,
        );
      } else if (bp.source === "ibm4") {
        const row = g4[bp.row - 1]!;
        const [x0, x1] = row.cols[bp.col - 1]!;
        tileBuf = await normalizeBlueprintTile(
          REF_IBM_4_PATH,
          {
            left: x0,
            top: row.y0,
            width: x1 - x0 + 1,
            height: row.y1 - row.y0 + 1,
          },
          BLACK_BG,
          bp.rotateDeg ?? 0,
        );
      } else {
        const cell = g3Bottom[0]!;
        tileBuf = await normalizeBlueprintTile(
          REF_IBM_3_PATH,
          {
            left: cell.x0,
            top: cell.y0,
            width: cell.x1 - cell.x0 + 1,
            height: cell.y1 - cell.y0 + 1,
          },
          BLACK_BG,
          bp.rotateDeg ?? 0,
        );
      }
      return [spec.id, toPart(tileBuf)] as const;
    }),
  );

  const blueprintByModule = Object.fromEntries(blueprintEntries) as Record<
    ModuleIconId,
    Part
  >;

  return {
    ibmLightUniformStrip: toPart(lightStrip.pngBuffer),
    ibmFoundationStrip: toPart(foundationStrip.pngBuffer),
    blueprintByModule,
    dimsSummary: [
      `blueprints=12x${BLUEPRINT_TILE_SIZE}x${BLUEPRINT_TILE_SIZE}`,
      `lightStrip=${lightStrip.width}x${lightStrip.height}`,
      `foundationStrip=${foundationStrip.width}x${foundationStrip.height}`,
    ].join(", "),
  };
}

async function loadSiblingMasterPart(filename: string): Promise<Part | null> {
  const iconPath = path.join(PUBLIC_ICONS_DIR, filename);
  if (!fs.existsSync(iconPath)) {
    return null;
  }
  const pngBuf = await sharp(iconPath)
    .flatten({ background: LIGHT_BG })
    .png()
    .toBuffer();
  return {
    inlineData: {
      mimeType: "image/png",
      data: pngBuf.toString("base64"),
    },
  };
}

function compileIconPrompt(
  spec: ModuleIconSpec,
  paletteTokens: Record<string, string>,
  hasSiblingMaster: boolean,
  hasInventoryMaster: boolean,
  retryFix?: string,
): string {
  const p = (token: string, fallback: string) =>
    paletteTokens[token] ?? fallback;

  const refLead = hasSiblingMaster
    ? `Reference images:\n- Image 1 is our APPROVED SIBLING MASTER icon ("sales"). Match Image 1's EXACT ~1.8px-on-32px stroke weight, ~3-3.5px rounded corner radius, smooth open gradient fade-off tail, and saturated chromatic Part B contrast so all 12 icons form one hyper-consistent sibling family.\n- Image 2 is the EXACT 256x256 cropped IBM Blueprint for "${spec.label}" (${spec.blueprint.label}). Follow Image 2's overall geometry cleanly while softening every sharp vertex cleanly to ~3-3.5px radius.\n- ${
        hasInventoryMaster
          ? `Image 3 is our APPROVED SIBLING MASTER icon ("inventory"). Match Image 3's EXACT BOLD ~1.9px-on-32px (~8px at 128px) stroke thickness and saturated yellow-gold -> amber richness on BOTH Light (${SHEET_COLORS.lightBg}) AND Dark (${SHEET_COLORS.darkBg}) backgrounds!`
          : `Image 3 is IBM's Light-Mode Clarity Strip (ref-ibm-2 on ${SHEET_COLORS.lightBg}) demonstrating crisp geometric precision.`
      }`
    : `Reference images:\n- Image 1 is the EXACT 256x256 cropped IBM Blueprint for "${spec.label}" (${spec.blueprint.label}). Follow Image 1's clean geometry while softening every sharp 0px vertex to ~3-3.5px radius.\n- Image 2 is IBM's Light-Mode Clarity Strip (ref-ibm-2 on ${SHEET_COLORS.lightBg}) demonstrating crisp geometric precision.\n- Image 3 is IBM's Foundation Closeup Strip (ref-ibm-3 bottom 4 icons) showing exact 32x32 grid consistency and smooth gradient fade-off tails.`;

  const lines = [
    refLead,
    ``,
    `Create ONE ultra-precise, consistently rounded transparent UI module icon for Coridawn (Indian accounting & GST SaaS) grounded in its cropped IBM blueprint.`,
    ``,
    `Module: "${spec.label}" (id: ${spec.id}).`,
    `Coridawn primary software OKLCH palette (Cobalt, Azure/Sky, Iris, Violet/Fuchsia, Lime, Gold/Amber — ZERO emerald/mint): ${spec.palette(p)}.`,
    `Blueprint execution: ${spec.metaphor(p)}`,
    ``,
    `CORIDAWN PRECISION & ROUNDING LOCK (NON-NEGOTIABLE):`,
    `1) MATHEMATICAL PRECISION & UNIFORM SLIGHTLY ROUNDER CORNERS:`,
    `   - Build strictly on a clean, symmetrical 32x32 optical grid (~80% optical fill centered inside 128x128px).`,
    `   - Exact Uniform Stroke Weight: Lock EVERY stroke across both Part A and Part B to a crisp, consistent ~1.8px on a 32px grid (~7.5px on a 128px canvas) with 100% rounded caps & rounded joins — NEVER choppy uneven line weights, bloated blobs, or thin 1px hairlines.`,
    `   - Consistent Slightly Rounder Corners (~3-3.5px radius on 32px grid): Noticeably soften sharp 0px blueprint corners (rectangles, cards, ledger spines, hexagon vertices, shield bends, tray corners, square modules) to a harmonious ~3-3.5px radius so all 12 icons feel sleek, crisp, and uniformly approachable.`,
    `2) TWO-PART CORIDAWN CHROMATIC LOCK (Light ${SHEET_COLORS.lightBg} + Dark ${SHEET_COLORS.darkBg} PARITY):`,
    `   - Part A (Primary Open Gradient Stroke with Clean Fade Tail): Render the outer frame smoothly in this module's vibrant Coridawn OKLCH gradient (400 -> 500 -> 600 stops) fading cleanly to 0% opacity ONLY along the final ~20% trailing tip before the focal opening.`,
    `   - Part B (Chromatic Focal Sub-Icon — ZERO PLAIN BLACK OR WHITE!): Render the crisp focal accent (checkmark, bars, trendline, star, companion, cubes) strictly in its saturated chromatic 600 jewel tone specified above (~50-58% lightness) with rounded stroke caps. NEVER plain black (${SHEET_COLORS.pureBlack} / 800-1000 dark navy) and NEVER pure white (${SHEET_COLORS.lightBg}), so the exact same .webp icon pops vividly on BOTH Light (${SHEET_COLORS.lightBg}) AND Dark (${SHEET_COLORS.darkBg}).`,
    `3) CLINICAL CLEANLINESS:`,
    `   - Zero anti-aliasing fuzz, zero fragmented mini-dots, zero drop shadows, zero glow haze, zero background grid lines, zero outer square app tile, zero text/letters/currency glyphs ($ or INR).`,
    `Strictly avoid: ${spec.avoid}.`,
  ];

  if (retryFix && retryFix.trim().length > 0) {
    lines.push(``);
    lines.push(
      `CRITICAL CORRECTION FROM PREVIOUS REVIEW — fix exactly: ${retryFix.trim()}`,
    );
  }

  return lines.join("\n");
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted") ||
    msg.includes("503") ||
    msg.includes("500") ||
    msg.includes("unavailable") ||
    msg.includes("deadline") ||
    msg.includes("timeout")
  );
}

async function withRetry<T>(
  label: string,
  fn: () => Promise<T>,
  backoffs: readonly number[] = RETRY_BACKOFF_MS,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= backoffs.length || !isRetryableError(err)) {
        throw err;
      }
      const waitMs = backoffs[attempt]!;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `  [${label}] transient error (${msg.slice(0, 120)}). Retrying in ${waitMs / 1000}s...`,
      );
      await sleep(waitMs);
      attempt += 1;
    }
  }
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

async function extractAndDefringeAlpha(rawBuffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(rawBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const out = Buffer.from(data);

  const cornerCoords: Array<[number, number]> = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ];

  const opaqueCorners = cornerCoords.filter(([cx, cy]) => {
    const idx = (cy * w + cx) * 4;
    return out[idx + 3]! > 10;
  });

  if (opaqueCorners.length > 0) {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (const [cx, cy] of opaqueCorners) {
      const idx = (cy * w + cx) * 4;
      sumR += out[idx]!;
      sumG += out[idx + 1]!;
      sumB += out[idx + 2]!;
    }
    const bgR = sumR / opaqueCorners.length;
    const bgG = sumG / opaqueCorners.length;
    const bgB = sumB / opaqueCorners.length;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const hardTol = 26;
    const softTol = 58;

    const pushIfCandidate = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      const a = out[idx + 3]!;
      if (a <= 4) {
        visited[p] = 1;
        queue[tail++] = p;
        return;
      }
      const d = colorDist(
        out[idx]!,
        out[idx + 1]!,
        out[idx + 2]!,
        bgR,
        bgG,
        bgB,
      );
      if (d <= hardTol) {
        visited[p] = 1;
        out[idx + 3] = 0;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x += 1) {
      pushIfCandidate(x, 0);
      pushIfCandidate(x, h - 1);
    }
    for (let y = 0; y < h; y += 1) {
      pushIfCandidate(0, y);
      pushIfCandidate(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++]!;
      const x = p % w;
      const y = (p - x) / w;
      pushIfCandidate(x + 1, y);
      pushIfCandidate(x - 1, y);
      pushIfCandidate(x, y + 1);
      pushIfCandidate(x, y - 1);
    }

    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const p = y * w + x;
        if (visited[p]) continue;
        const idx = p * 4;
        const a = out[idx + 3]!;
        if (a <= 4) continue;
        const touchesBg =
          visited[p - 1] || visited[p + 1] || visited[p - w] || visited[p + w];
        if (!touchesBg) continue;

        const r = out[idx]!;
        const g = out[idx + 1]!;
        const b = out[idx + 2]!;
        const d = colorDist(r, g, b, bgR, bgG, bgB);
        if (d < softTol) {
          const factor = Math.max(
            0,
            Math.min(1, (d - hardTol) / (softTol - hardTol)),
          );
          out[idx + 3] = Math.round(a * factor);
          if (factor > 0.08 && factor < 1) {
            out[idx] = Math.max(
              0,
              Math.min(255, Math.round((r - bgR * (1 - factor)) / factor)),
            );
            out[idx + 1] = Math.max(
              0,
              Math.min(255, Math.round((g - bgG * (1 - factor)) / factor)),
            );
            out[idx + 2] = Math.max(
              0,
              Math.min(255, Math.round((b - bgB * (1 - factor)) / factor)),
            );
          }
        }
      }
    }
  } else {
    for (let i = 0; i < out.length; i += 4) {
      const a = out[i + 3]!;
      if (a > 0 && a <= 4) {
        out[i + 3] = 0;
      }
    }
  }

  return sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toBuffer();
}

async function normalizeToIconWebp(
  rawBuffer: Buffer,
  outPath: string,
): Promise<number> {
  const cleanPng = await extractAndDefringeAlpha(rawBuffer);
  const trimmed = await sharp(cleanPng)
    .ensureAlpha()
    .trim({ threshold: 4 })
    .toBuffer();
  const resized = await sharp(trimmed)
    .resize(OPTICAL_BOX_SIZE, OPTICAL_BOX_SIZE, {
      fit: "inside",
      withoutEnlargement: false,
    })
    .toBuffer();

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp({
    create: {
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(outPath);

  return fs.statSync(outPath).size;
}

async function verifyIconTransparency(filePath: string): Promise<void> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing icon file: ${filePath}`);
  }
  const meta = await sharp(filePath).metadata();
  if (meta.width !== CANVAS_SIZE || meta.height !== CANVAS_SIZE) {
    throw new Error(
      `${path.basename(filePath)}: expected ${CANVAS_SIZE}x${CANVAS_SIZE}, got ${meta.width}x${meta.height}`,
    );
  }
  if (!meta.hasAlpha) {
    throw new Error(`${path.basename(filePath)}: hasAlpha is false`);
  }
  const { data, info } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const corners: Array<[string, number, number]> = [
    ["top-left", 0, 0],
    ["top-right", info.width - 1, 0],
    ["bottom-left", 0, info.height - 1],
    ["bottom-right", info.width - 1, info.height - 1],
  ];
  for (const [name, x, y] of corners) {
    const alpha = data[(y * info.width + x) * 4 + 3]!;
    if (alpha !== 0) {
      throw new Error(
        `${path.basename(filePath)}: ${name} corner pixel alpha=${alpha} (expected 0)`,
      );
    }
  }
}

async function buildDualThemeQaPreviewParts(
  rawBuffer: Buffer,
): Promise<{ large128: Part; small24: Part }> {
  const cleanPng = await extractAndDefringeAlpha(rawBuffer);
  const trimmed = await sharp(cleanPng)
    .ensureAlpha()
    .trim({ threshold: 4 })
    .toBuffer();
  const resizedOptical = await sharp(trimmed)
    .resize(OPTICAL_BOX_SIZE, OPTICAL_BOX_SIZE, { fit: "inside" })
    .toBuffer();
  const icon128 = await sharp({
    create: {
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resizedOptical, gravity: "centre" }])
    .png()
    .toBuffer();
  const icon24 = await sharp(icon128).resize(24, 24).toBuffer();

  const renderDualPanel = async (
    iconBuf: Buffer,
    iconPx: number,
    panelW: number,
    panelH: number,
  ): Promise<Part> => {
    const left = Math.round((panelW - iconPx) / 2);
    const top = Math.round((panelH - iconPx) / 2);
    const light = await sharp({
      create: {
        width: panelW,
        height: panelH,
        channels: 4,
        background: { ...LIGHT_BG, alpha: 1 },
      },
    })
      .composite([{ input: iconBuf, left, top }])
      .png()
      .toBuffer();
    const dark = await sharp({
      create: {
        width: panelW,
        height: panelH,
        channels: 4,
        background: { ...DARK_BG, alpha: 1 },
      },
    })
      .composite([{ input: iconBuf, left, top }])
      .png()
      .toBuffer();
    const combined = await sharp({
      create: {
        width: panelW * 2,
        height: panelH,
        channels: 4,
        background: { ...LIGHT_BG, alpha: 1 },
      },
    })
      .composite([
        { input: light, left: 0, top: 0 },
        { input: dark, left: panelW, top: 0 },
      ])
      .png()
      .toBuffer();
    return {
      inlineData: {
        mimeType: "image/png",
        data: combined.toString("base64"),
      },
    };
  };

  return {
    large128: await renderDualPanel(icon128, CANVAS_SIZE, 192, 192),
    small24: await renderDualPanel(icon24, 24, 96, 96),
  };
}

async function generateCandidate(
  ai: GoogleGenAI,
  spec: ModuleIconSpec,
  model: string,
  refs: StyleRefs,
  siblingSalesMaster: Part | null,
  siblingInventoryMaster: Part | null,
  paletteTokens: Record<string, string>,
  retryFix?: string,
): Promise<Buffer> {
  const useSiblingMaster = spec.id !== "sales" && siblingSalesMaster !== null;
  const hasInventoryMaster =
    spec.id === "assets-bom" && siblingInventoryMaster !== null;
  const moduleBlueprint256 = refs.blueprintByModule[spec.id];
  const prompt = compileIconPrompt(
    spec,
    paletteTokens,
    useSiblingMaster,
    hasInventoryMaster,
    retryFix,
  );
  const thirdRef = hasInventoryMaster
    ? siblingInventoryMaster
    : refs.ibmLightUniformStrip;
  const parts: Part[] = useSiblingMaster
    ? [siblingSalesMaster, moduleBlueprint256, thirdRef, { text: prompt }]
    : [
        moduleBlueprint256,
        refs.ibmLightUniformStrip,
        refs.ibmFoundationStrip,
        { text: prompt },
      ];

  return withRetry(`generate "${spec.id}"`, async () => {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts,
        },
      ],
      config: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: "1:1",
          imageSize: "1K",
          background: Background.TRANSPARENT,
        },
      },
    });

    for (const candidate of response.candidates ?? []) {
      for (const part of candidate.content?.parts ?? []) {
        if (part.inlineData?.data) {
          return Buffer.from(part.inlineData.data, "base64");
        }
      }
    }

    throw new Error(
      `Model "${model}" returned no inline image data for "${spec.id}".`,
    );
  });
}

async function auditCandidate(
  ai: GoogleGenAI,
  spec: ModuleIconSpec,
  rawBuffer: Buffer,
  refs: StyleRefs,
  siblingSalesMaster: Part | null,
  siblingInventoryMaster: Part | null,
  minPassScore: number,
): Promise<QaResult> {
  const { large128, small24 } = await buildDualThemeQaPreviewParts(rawBuffer);
  const moduleBlueprint256 = refs.blueprintByModule[spec.id];
  const useSiblingMaster = spec.id !== "sales" && siblingSalesMaster !== null;
  const extraRefText = useSiblingMaster
    ? spec.id === "assets-bom" && siblingInventoryMaster !== null
      ? `Image 4 & Image 5: Approved sibling masters ("sales" & "inventory" — candidate MUST match their EXACT bold ~1.9px-on-32px (~8px at 128px) stroke thickness, ~3-3.5px rounded corner softness, smooth gradient-fade tail, and rich Light+Dark saturation! Thin 1px wireframe strokes are an automatic FAIL).`
      : `Image 4: Approved sibling master ("sales" — candidate MUST match its EXACT ~1.8px-on-32px stroke thickness, ~3-3.5px rounded corner softness, smooth gradient-fade tail, and saturated chromatic Part B contrast).`
    : `Image 4: IBM Light-Mode Clarity Strip (ref-ibm-2 on ${SHEET_COLORS.lightBg} — exact refined uniform open stroke clarity).`;

  const rubric = [
    `You are a strict Art Director auditing a Coridawn transparent UI module icon generated from a cropped 256x256 IBM blueprint.`,
    `Module: "${spec.label}" (${spec.id}) | Required icon read: ${spec.mustReadAs}.`,
    `Image 1: Candidate 128x128px rendered on Light (${SHEET_COLORS.lightBg}, left) and Dark (${SHEET_COLORS.darkBg}, right).`,
    `Image 2: Exact 24x24px downscaled thumbnail on Light (${SHEET_COLORS.lightBg}, left) and Dark (${SHEET_COLORS.darkBg}, right).`,
    `Image 3: Exact cropped 256x256 IBM Blueprint (${spec.blueprint.label}) that Image 1 MUST match structurally.`,
    extraRefText,
    ``,
    `MANDATORY AUTO-FAIL (score <= 3, pass: false) if ANY defect occurs:`,
    `- Stroke weight is inconsistent, jagged, chunky/blobby, or wispy thin (<1.4px or >2.3px) vs ~1.8px crisp precision${useSiblingMaster ? " or vs Image 4 sibling master" : ""}.`,
    `- Sharp harsh 0px square corners remain instead of slightly rounder ~3-3.5px rounded corners.`,
    `- Uses emerald/mint/seafoam green where bright Lime green was required (or muddy brown/dark blue on inventory where yellow-gold + deep amber was required).`,
    `- Part B focal accent renders as plain black / near-black 800-1000 (vanishes on Dark ${SHEET_COLORS.darkBg}) OR pure white (vanishes on Light ${SHEET_COLORS.lightBg}) — it MUST be visibly chromatic in its saturated 600 tone.`,
    `- Silhouette loses precision or legibility in Image 2 (24x24px) on Light (${SHEET_COLORS.lightBg}) or Dark (${SHEET_COLORS.darkBg}).`,
    `- Background grid lines, fragmented noisy dashes, outer square tile, drop shadows, or currency glyphs ($/INR) appear.`,
    ``,
    `Also reject (score < ${minPassScore}, set pass: false!) if:`,
    `(1) Geometry drifts meaningfully or lacks crisp symmetrical alignment vs Image 3's blueprint${spec.id === "automations" ? " (remember center plus becomes a crisp 4-point Coridawn dawn star)" : ""}, or lacks a smooth ~20% trailing fade-off tail.`,
    `(2) Corner rounding or visual weight looks inconsistent with Image 4.`,
    ``,
    `Reward score >= ${minPassScore} and pass: true ONLY when Image 1 has crisp ~1.8px stroke precision, clean ~3-3.5px rounded corners, authentic Coridawn Lime/Cobalt/Iris/Yellow palette harmony, visibly chromatic Part B, and sharp 24x24px readability on both themes. IMPORTANT: Set pass=false whenever score < ${minPassScore} and explain exact fixes in defects and retryFix.`,
    `Return ONLY valid JSON (no markdown fences):`,
    `{ "score": 9, "pass": true, "defects": [], "retryFix": "" }`,
  ].join("\n");

  const qaParts: Part[] = useSiblingMaster
    ? [
        { text: rubric },
        large128,
        small24,
        moduleBlueprint256,
        siblingSalesMaster,
        ...(spec.id === "assets-bom" && siblingInventoryMaster !== null
          ? [siblingInventoryMaster]
          : []),
      ]
    : [
        { text: rubric },
        large128,
        small24,
        moduleBlueprint256,
        refs.ibmLightUniformStrip,
      ];

  let lastErr: unknown;
  for (const model of QA_MODELS) {
    try {
      const parsed = await withRetry(
        `QA "${spec.id}" (${model})`,
        async () => {
          const res = await ai.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: qaParts,
              },
            ],
            config: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          });
          const text = res.text?.trim();
          if (!text) throw new Error(`Empty QA response from ${model}`);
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

      const parsedScore =
        typeof parsed.score === "number" && Number.isFinite(parsed.score)
          ? parsed.score
          : 0;
      return {
        score: parsedScore,
        pass: Boolean(parsed.pass) && parsedScore >= minPassScore,
        defects: Array.isArray(parsed.defects)
          ? parsed.defects.map(String)
          : [],
        retryFix: typeof parsed.retryFix === "string" ? parsed.retryFix : "",
        model,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`  QA model ${model} failed: ${msg.slice(0, 160)}`);
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`All Vision QA models failed for "${spec.id}".`);
}

function escapeXml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function buildContactSheet(
  specs: readonly ModuleIconSpec[],
  outPath: string,
): Promise<void> {
  const existingSpecs = specs.filter((spec) =>
    fs.existsSync(path.join(PUBLIC_ICONS_DIR, `${spec.id}.webp`)),
  );
  if (existingSpecs.length === 0) {
    console.warn("No generated icons found to render on contact sheet.");
    return;
  }

  const cols = Math.min(6, Math.max(1, existingSpecs.length));
  const cellW = 228;
  const cellH = 180;
  const padX = 28;
  const headerH = 44;
  const sectionGap = 24;
  const width = padX * 2 + cols * cellW;
  const rowsPerTheme = Math.ceil(existingSpecs.length / cols);
  const sectionH = headerH + rowsPerTheme * cellH;
  const height = sectionH * 2 + sectionGap;

  const composites: sharp.OverlayOptions[] = [];
  const labelSvgParts: string[] = [
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">`,
    `<rect x="0" y="0" width="${width}" height="${sectionH}" fill="${SHEET_COLORS.lightBg}"/>`,
    `<rect x="0" y="${sectionH}" width="${width}" height="${sectionGap}" fill="${SHEET_COLORS.divider}"/>`,
    `<rect x="0" y="${sectionH + sectionGap}" width="${width}" height="${sectionH}" fill="${SHEET_COLORS.darkBg}"/>`,
    `<text x="${padX}" y="29" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="${SHEET_COLORS.headingLight}">Module Icons — Light Mode (${SHEET_COLORS.lightBg}) · 96px &amp; 24px</text>`,
    `<text x="${padX}" y="${sectionH + sectionGap + 29}" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600" fill="${SHEET_COLORS.headingDark}">Module Icons — Dark Mode (${SHEET_COLORS.darkBg}) · 96px &amp; 24px</text>`,
  ];

  for (let themeIdx = 0; themeIdx < 2; themeIdx += 1) {
    const isDark = themeIdx === 1;
    const baseY = isDark ? sectionH + sectionGap : 0;
    const textColor = isDark ? SHEET_COLORS.labelDark : SHEET_COLORS.labelLight;

    for (let i = 0; i < existingSpecs.length; i += 1) {
      const spec = existingSpecs[i]!;
      const filePath = path.join(PUBLIC_ICONS_DIR, `${spec.id}.webp`);

      const col = i % cols;
      const row = Math.floor(i / cols);
      const cellX = padX + col * cellW;
      const cellY = baseY + headerH + row * cellH;

      const icon96 = await sharp(filePath).resize(96, 96).toBuffer();
      const icon24 = await sharp(filePath).resize(24, 24).toBuffer();

      composites.push({
        input: icon96,
        left: cellX + 34,
        top: cellY + 20,
      });
      composites.push({
        input: icon24,
        left: cellX + 150,
        top: cellY + 56,
      });

      labelSvgParts.push(
        `<text x="${cellX + cellW / 2}" y="${cellY + 144}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="500" fill="${textColor}">${escapeXml(spec.id)}</text>`,
      );
    }
  }

  labelSvgParts.push(`</svg>`);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp(Buffer.from(labelSvgParts.join("\n")))
    .composite(composites)
    .png()
    .toFile(outPath);

  console.log(`\nPreview sheet saved: ${path.relative(REPO_ROOT, outPath)}`);
}

interface CliArgs {
  ids: string[] | null;
  force: boolean;
  dryRun: boolean;
  verifyOnly: boolean;
  sheetOnly: boolean;
  noQa: boolean;
  useApiKey: boolean;
  model: string;
  maxAttempts: number;
  minScore: number;
  delayMs: number;
}

function parsePositiveInt(name: string, raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid ${name} value: ${String(raw)}`);
  }
  return n;
}

function parseIdList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    ids: null,
    force: false,
    dryRun: false,
    verifyOnly: false,
    sheetOnly: false,
    noQa: false,
    useApiKey: false,
    model: DEFAULT_MODEL,
    maxAttempts: DEFAULT_MAX_ATTEMPTS,
    minScore: DEFAULT_MIN_SCORE,
    delayMs: DEFAULT_DELAY_MS,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (token === "--") {
      continue;
    }
    if (token === "--id" || token === "--only") {
      const parsed = parseIdList(argv[i + 1]);
      args.ids = parsed.length > 0 ? parsed : null;
      i += 1;
    } else if (token.startsWith("--id=")) {
      const parsed = parseIdList(token.slice("--id=".length));
      args.ids = parsed.length > 0 ? parsed : null;
    } else if (token.startsWith("--only=")) {
      const parsed = parseIdList(token.slice("--only=".length));
      args.ids = parsed.length > 0 ? parsed : null;
    } else if (token === "--model") {
      args.model = argv[i + 1] ?? DEFAULT_MODEL;
      i += 1;
    } else if (token.startsWith("--model=")) {
      args.model = token.slice("--model=".length) || DEFAULT_MODEL;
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
    } else if (token === "--delay-ms") {
      const n = Number(argv[i + 1]);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid --delay-ms value: ${String(argv[i + 1])}`);
      }
      args.delayMs = Math.floor(n);
      i += 1;
    } else if (token.startsWith("--delay-ms=")) {
      const n = Number(token.slice("--delay-ms=".length));
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid --delay-ms value: ${token}`);
      }
      args.delayMs = Math.floor(n);
    } else if (token === "--force") {
      args.force = true;
    } else if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--verify-only") {
      args.verifyOnly = true;
    } else if (token === "--sheet-only") {
      args.sheetOnly = true;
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

async function runVerificationGate(
  specs: readonly ModuleIconSpec[],
): Promise<void> {
  console.log("\nRunning programmatic transparency gate...");
  for (const spec of specs) {
    const filePath = path.join(PUBLIC_ICONS_DIR, `${spec.id}.webp`);
    await verifyIconTransparency(filePath);
    const bytes = fs.statSync(filePath).size;
    console.log(
      `  PASS  ${spec.id}.webp  (128x128 RGBA, corners alpha=0, ${bytes} B)`,
    );
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const validIds = new Set(MODULE_ICON_SPECS.map((s) => s.id));
  if (args.ids) {
    for (const id of args.ids) {
      if (!validIds.has(id as ModuleIconId)) {
        throw new Error(
          `Unknown module icon id "${id}". Valid IDs: ${MODULE_ICON_SPECS.map((s) => s.id).join(", ")}`,
        );
      }
    }
  }

  const selected = args.ids
    ? MODULE_ICON_SPECS.filter((s) => args.ids!.includes(s.id))
    : MODULE_ICON_SPECS;
  const sheetPath = args.ids ? PILOT_PREVIEW_PATH : FULL_QA_SHEET_PATH;

  if (args.sheetOnly) {
    await buildContactSheet(selected, sheetPath);
    return;
  }

  if (args.verifyOnly) {
    await runVerificationGate(selected);
    await buildContactSheet(selected, sheetPath);
    return;
  }

  const paletteTokens = loadGlobalsPaletteHexes();
  const refStatus = getReferenceStatus();

  if (args.dryRun) {
    const refs = await loadStyleRefs();
    const refsSummary = [
      `ref-ibm-2:${refStatus.refIbm2Exists ? "OK" : "MISSING"}`,
      `ref-ibm-3:${refStatus.refIbm3Exists ? "OK" : "MISSING"}`,
      `ref-ibm-4:${refStatus.refIbm4Exists ? "OK" : "MISSING"}`,
      `ref-ibm-solid:REMOVED`,
      `crops=[${refs.dimsSummary}]`,
      `sales-sibling-master:${refStatus.salesMasterExists ? "ACTIVE" : "NONE_YET"}`,
    ].join(", ");
    console.log(
      `[DRY RUN] ${selected.length} Per-Module IBM Blueprint Icon prompt(s) | refs=[${refsSummary}] | model=${args.model} | qa=${!args.noQa} (${QA_MODELS.join(",")}, heroMinScore=${Math.max(args.minScore, 8)}, siblingMinScore=${args.minScore}, maxAttempts=${args.maxAttempts}, delayMs=${args.delayMs}) | sheet=${path.relative(REPO_ROOT, sheetPath)}\n`,
    );
    for (const spec of selected) {
      const willUseSiblingMaster =
        spec.id !== "sales" && refStatus.salesMasterExists;
      console.log(
        `=== ${spec.id} (${spec.label}) | blueprint=${spec.blueprint.label} ===`,
      );
      console.log(
        compileIconPrompt(
          spec,
          paletteTokens,
          willUseSiblingMaster,
          spec.id === "assets-bom" &&
            fs.existsSync(path.join(PUBLIC_ICONS_DIR, "inventory.webp")),
        ),
      );
      console.log("");
    }
    return;
  }

  const refs = await loadStyleRefs();
  const { ai, backend } = createGenAIClient(args.useApiKey);
  console.log(
    `Module Icon Generator (1:1 IBM Blueprints · ZERO ref-ibm.png) | ${refs.dimsSummary} | backend=${backend} | model=${args.model} | qa=${!args.noQa} (${QA_MODELS.join(",")}, heroMinScore=${Math.max(args.minScore, 8)}, siblingMinScore=${args.minScore}, maxAttempts=${args.maxAttempts}, delayMs=${args.delayMs})`,
  );

  fs.mkdirSync(PUBLIC_ICONS_DIR, { recursive: true });
  fs.mkdirSync(RAW_ICONS_DIR, { recursive: true });

  const toRun = selected.filter((spec) => {
    const outPath = path.join(PUBLIC_ICONS_DIR, `${spec.id}.webp`);
    return args.force || !fs.existsSync(outPath);
  });

  if (toRun.length === 0) {
    console.log(
      "All selected icons already exist. Pass --force to regenerate.",
    );
    await runVerificationGate(selected);
    await buildContactSheet(selected, sheetPath);
    return;
  }

  const summaries: IconRunSummary[] = [];

  for (let i = 0; i < toRun.length; i += 1) {
    const spec = toRun[i]!;
    const requiredScore =
      spec.id === "sales" ? Math.max(args.minScore, 8) : args.minScore;
    const siblingSalesMaster =
      spec.id !== "sales" ? await loadSiblingMasterPart("sales.webp") : null;
    const siblingInventoryMaster =
      spec.id === "assets-bom"
        ? await loadSiblingMasterPart("inventory.webp")
        : null;
    console.log(
      `\n[${i + 1}/${toRun.length}] Generating "${spec.id}" (${spec.label}) [${spec.blueprint.label}]` +
        (siblingSalesMaster
          ? ` [sibling-locked to sales.webp${siblingInventoryMaster ? " + inventory.webp" : ""}, minScore=${requiredScore}]`
          : ` [hero-master, minScore=${requiredScore}]`) +
        "...",
    );

    let bestBuf: Buffer | null = null;
    let bestScore = -1;
    let accepted = false;
    let attemptsUsed = 0;
    let retryFix: string | undefined;

    const maxTries = args.noQa ? 1 : args.maxAttempts;
    for (let attempt = 1; attempt <= maxTries; attempt += 1) {
      attemptsUsed = attempt;
      console.log(`  Attempt ${attempt}/${maxTries}...`);
      const rawBuf = await generateCandidate(
        ai,
        spec,
        args.model,
        refs,
        siblingSalesMaster,
        siblingInventoryMaster,
        paletteTokens,
        retryFix,
      );

      if (args.noQa) {
        bestBuf = rawBuf;
        bestScore = -1;
        accepted = true;
        break;
      }

      if (args.delayMs > 0) {
        await sleep(args.delayMs);
      }

      const qa = await auditCandidate(
        ai,
        spec,
        rawBuf,
        refs,
        siblingSalesMaster,
        siblingInventoryMaster,
        requiredScore,
      );
      console.log(
        `  Vision QA (${qa.model}): score=${qa.score} pass=${qa.pass}` +
          (qa.defects.length > 0 ? ` defects=[${qa.defects.join("; ")}]` : ""),
      );

      if (qa.score > bestScore) {
        bestScore = qa.score;
        bestBuf = rawBuf;
      }

      if (qa.pass && qa.score >= requiredScore) {
        accepted = true;
        console.log(`  Accepted on attempt ${attempt} (score=${qa.score}).`);
        break;
      }

      retryFix =
        qa.retryFix ||
        (qa.defects.length > 0
          ? `Fix: ${qa.defects.join("; ")}`
          : "Match the cropped 256x256 IBM blueprint geometry at a refined uniform ~1.75px-on-32px stroke weight (~2-2.5px rounded corners, NOT solid-filled blobs and NOT 1px hairlines) fading cleanly to 0% opacity at the opening where the Part B focal accent sits in its saturated 600 tone (NEVER plain black or pure white). Zero grid lines, drop shadows, outer square tiles, or currency symbols.");

      if (attempt < maxTries && args.delayMs > 0) {
        await sleep(args.delayMs);
      }
    }

    if (!bestBuf) {
      throw new Error(`No candidate produced for "${spec.id}".`);
    }

    const rawPath = path.join(RAW_ICONS_DIR, `${spec.id}.png`);
    const outPath = path.join(PUBLIC_ICONS_DIR, `${spec.id}.webp`);
    fs.writeFileSync(rawPath, bestBuf);
    const bytes = await normalizeToIconWebp(bestBuf, outPath);
    await verifyIconTransparency(outPath);

    const status: IconRunSummary["status"] = args.noQa
      ? "SKIPPED_QA"
      : accepted && bestScore > 4
        ? "PASSED"
        : "FAILED_QA";

    summaries.push({
      id: spec.id,
      status,
      score: bestScore,
      attempts: attemptsUsed,
      bytes,
    });

    console.log(
      `  [${status}] Saved ${path.relative(REPO_ROOT, outPath)} (${bytes} B, bestScore=${bestScore}, transparency=PASS)`,
    );

    if (i < toRun.length - 1 && args.delayMs > 0) {
      await sleep(args.delayMs);
    }
  }

  await runVerificationGate(selected);
  await buildContactSheet(selected, sheetPath);

  console.log("\n=== Generation Summary ===");
  let hasFailedQa = false;
  for (const s of summaries) {
    if (s.status === "FAILED_QA") hasFailedQa = true;
    const scoreText = s.score >= 0 ? `score=${s.score}` : "qa=skipped";
    console.log(
      `  ${s.status.padEnd(10)} ${s.id.padEnd(15)} ${scoreText.padEnd(10)} attempts=${s.attempts}  bytes=${s.bytes}`,
    );
  }
  if (hasFailedQa) {
    console.warn(
      "\nWARNING: One or more icons were marked FAILED_QA. Tune and regenerate with --only=<id> --force.",
    );
  }
  console.log(
    `\nDone! Inspect ${path.relative(REPO_ROOT, sheetPath)} to review.`,
  );
}

main().catch((err) => {
  console.error("\nFATAL:", err instanceof Error ? err.message : err);
  process.exit(1);
});
