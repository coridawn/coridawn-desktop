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

function extractCssVarsFromBlock(
  css: string,
  selectorPrefix: string,
): Record<string, string> {
  const start = css.indexOf(selectorPrefix);
  if (start === -1) {
    throw new Error(`Missing CSS selector block: ${selectorPrefix}`);
  }
  const braceOpen = css.indexOf("{", start);
  let depth = 1;
  let pos = braceOpen + 1;
  while (pos < css.length && depth > 0) {
    if (css[pos] === "{") depth++;
    else if (css[pos] === "}") depth--;
    pos++;
  }
  const block = css.slice(braceOpen, pos);
  const vars: Record<string, string> = {};
  const re = /--(chart-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    vars[m[1]!] = m[2]!.toLowerCase();
  }
  return vars;
}

function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}

const LIGHT_CARD_SURFACE = rgbToHex(255, 255, 255);
const DARK_CARD_SURFACE = rgbToHex(24, 24, 27);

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

  it("satisfies WCAG >= 3.0:1 non-text contrast in dark mode against zinc dark card surface", () => {
    const darkVars = extractCssVarsFromBlock(globalsCss, ".dark {");
    const uniqueHex = new Set<string>();

    for (const token of REQUIRED_TOKENS) {
      const hex = darkVars[token];
      expect(hex, `Missing .dark --${token}`).toBeDefined();
      const ratio = contrastRatio(hex!, DARK_CARD_SURFACE);
      expect(
        ratio,
        `Dark mode --${token} (${hex}) contrast vs dark card surface was ${ratio.toFixed(2)}:1 (< 3.0:1)`,
      ).toBeGreaterThanOrEqual(3.0);
      uniqueHex.add(hex!);
    }

    expect(uniqueHex.size).toBe(REQUIRED_TOKENS.length);
  });
});
