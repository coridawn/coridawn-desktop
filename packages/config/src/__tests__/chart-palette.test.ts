import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GLOBALS_CSS_PATH = path.resolve(
  __dirname,
  "../../../ui/src/styles/globals.css",
);
const TOKENS_INDEX_PATH = path.resolve(
  __dirname,
  "../../../ui/src/tokens/index.ts",
);
const CHART_PALETTE_PATH = path.resolve(
  __dirname,
  "../../../ui/src/lib/chart-palette.ts",
);

const REQUIRED_TOKENS = [
  "chart-neutral",
  "chart-neutral-strong",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "chart-6",
  "chart-7",
  "chart-8",
] as const;

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045
      ? srgb / 12.92
      : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function oklchToHex(lRaw: string, cRaw: string, hRaw: string): string {
  const L = lRaw.endsWith("%")
    ? Number.parseFloat(lRaw) / 100
    : Number.parseFloat(lRaw);
  const C = Number.parseFloat(cRaw);
  const hRad = (Number.parseFloat(hRaw) * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const toChannel = (lin: number): number => {
    const clamped = Math.max(0, Math.min(1, lin));
    const gamma =
      clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, gamma)) * 255);
  };

  return rgbToHex(toChannel(rLin), toChannel(gLin), toChannel(bLin));
}

function collectCssVars(
  css: string,
  selectorPrefix: string,
): Record<string, string> {
  const vars: Record<string, string> = {};
  let searchFrom = 0;
  while (searchFrom < css.length) {
    const start = css.indexOf(selectorPrefix, searchFrom);
    if (start === -1) break;
    const braceOpen = css.indexOf("{", start);
    if (braceOpen === -1) break;
    let depth = 1;
    let pos = braceOpen + 1;
    while (pos < css.length && depth > 0) {
      if (css[pos] === "{") depth++;
      else if (css[pos] === "}") depth--;
      pos++;
    }
    const block = css
      .slice(braceOpen + 1, pos - 1)
      .replace(/\/\*[\s\S]*?\*\//g, "");
    for (const line of block.split(";")) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key.startsWith("--") && val) {
        vars[key] = val;
      }
    }
    searchFrom = pos;
  }
  return vars;
}

function resolveColorToHex(
  raw: string,
  allVars: Record<string, string>,
  depth = 0,
): string | undefined {
  if (depth > 10) return undefined;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  const oklch = /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(
    trimmed,
  );
  if (oklch) return oklchToHex(oklch[1]!, oklch[2]!, oklch[3]!);
  const varRef = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(trimmed);
  if (varRef && allVars[varRef[1]!]) {
    return resolveColorToHex(allVars[varRef[1]!]!, allVars, depth + 1);
  }
  return undefined;
}

function extractCssVarsFromBlock(
  css: string,
  selectorPrefix: string,
): Record<string, string> {
  const themeVars = {
    ...collectCssVars(css, "@theme static {"),
    ...collectCssVars(css, "@theme {"),
  };
  const rootVars = collectCssVars(css, selectorPrefix);
  const allVars = { ...themeVars, ...rootVars };
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(rootVars)) {
    if (!k.startsWith("--chart-")) continue;
    const hex = resolveColorToHex(v, allVars);
    if (hex) vars[k.slice(2)] = hex;
  }
  return vars;
}

function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}

const LIGHT_CARD_SURFACE = rgbToHex(255, 255, 255);

describe("Central chart palette tokens and WCAG >= 3:1 contrast", () => {
  const globalsCss = fs
    .readFileSync(GLOBALS_CSS_PATH, "utf8")
    .replace(/\r\n/g, "\n");
  const tokensIndex = fs.readFileSync(TOKENS_INDEX_PATH, "utf8");
  const chartPalette = fs.readFileSync(CHART_PALETTE_PATH, "utf8");

  it("exposes all 10 chart tokens in @theme, tokens/index.ts, and CHART_PALETTE_TOKENS", () => {
    for (const token of REQUIRED_TOKENS) {
      expect(globalsCss).toContain(`--color-${token}: var(--${token});`);
      expect(tokensIndex).toContain(`"${token}": "var(--${token})"`);
      expect(chartPalette).toContain(`"${token}"`);
    }
  });

  it("satisfies WCAG >= 3.0:1 non-text contrast in light mode against white card surface", () => {
    const lightVars = extractCssVarsFromBlock(globalsCss, "\n:root,");
    const uniqueHex = new Set<string>();

    for (const token of REQUIRED_TOKENS) {
      const hex = lightVars[token];
      expect(hex, `Missing :root --${token}`).toBeDefined();
      const ratio = contrastRatio(hex!, LIGHT_CARD_SURFACE);
      expect(
        ratio,
        `Light mode --${token} (${hex}) contrast vs light card surface was ${ratio.toFixed(2)}:1 (< 3.0:1)`,
      ).toBeGreaterThanOrEqual(3.0);
      uniqueHex.add(hex!);
    }

    expect(uniqueHex.size).toBe(REQUIRED_TOKENS.length);
  });
});
