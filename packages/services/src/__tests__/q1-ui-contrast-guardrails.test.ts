import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const GLOBALS_CSS = path.join(
  REPO_ROOT,
  "packages/ui/src/styles/globals.css",
);

function srgbToLinear(c: number): number {
  const n = c / 255;
  return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map(srgbToLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(parseHex(hexA));
  const l2 = relativeLuminance(parseHex(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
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

  return (
    "#" +
    [toChannel(rLin), toChannel(gLin), toChannel(bLin)]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
  );
}

function resolveVarToHex(
  raw: string,
  allVars: Record<string, string>,
  depth = 0,
): string | undefined {
  if (depth > 10) return undefined;
  const val = raw.trim();
  if (/^#[0-9a-fA-F]{3,6}$/.test(val)) return val;
  const oklch = /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(val);
  if (oklch) return oklchToHex(oklch[1]!, oklch[2]!, oklch[3]!);
  const varRef = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(val);
  if (varRef && allVars[varRef[1]!]) {
    return resolveVarToHex(allVars[varRef[1]!]!, allVars, depth + 1);
  }
  return undefined;
}

function extractThemeVars(rawCss: string, selector: ":root" | ".dark") {
  const css = rawCss.replace(/\r\n/g, "\n");
  const rawTheme: Record<string, string> = {};
  for (const m of css.matchAll(/@theme(?:\s+static)?\s*\{([\s\S]*?)^\}/gm)) {
    const body = (m[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const line of body.split(";")) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key.startsWith("--") && val) rawTheme[key] = val;
    }
  }
  const rawSel: Record<string, string> = {};
  const blocks =
    selector === ":root"
      ? css.matchAll(/:root(?:,\s*:host)?\s*\{([^}]*)\}/gs)
      : css.matchAll(/\.dark\s*\{([^}]*)\}/gs);
  for (const m of blocks) {
    const body = (m[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const line of body.split(";")) {
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key.startsWith("--") && val) rawSel[key] = val;
    }
  }
  const allVars = { ...rawTheme, ...rawSel };
  const vars: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawSel)) {
    const hex = resolveVarToHex(val, allVars);
    if (hex) vars[key] = hex;
  }
  return vars;
}

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "__tests__") continue;
      out.push(...collectFiles(p));
    } else if (/\.(tsx|ts)$/.test(e.name) && !/\.(test|spec)\./.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

describe("Q1 UI Guardrails — Contrast & Polaris Button Contract", () => {
  it("enforces WCAG AA (>= 4.5:1) contrast on page canvas, active tabs, and buttons in both light and dark themes", () => {
    const css = fs.readFileSync(GLOBALS_CSS, "utf8");
    const light = extractThemeVars(css, ":root");
    const dark = { ...light, ...extractThemeVars(css, ".dark") };

    for (const [name, vars] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      expect(
        contrastRatio(vars["--page-bg"]!, vars["--foreground"]!),
        `${name} page-bg vs foreground`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(vars["--page-bg"]!, vars["--frame-text"]!),
        `${name} page-bg vs frame-text`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(vars["--primary"]!, vars["--primary-foreground"]!),
        `${name} active tab/primary button contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(vars["--fill-secondary"]!, vars["--fill-secondary-fg"]!),
        `${name} secondary pill button contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(vars["--fill-critical"]!, "#" + "ffffff"),
        `${name} critical primary button contrast`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("forbids legacy Button variant and size props across apps and ui package", () => {
    const dirs = [
      path.join(REPO_ROOT, "apps/app/src"),
      path.join(REPO_ROOT, "apps/accounts/src"),
      path.join(REPO_ROOT, "packages/ui/src"),
    ];
    const files = dirs.flatMap(collectFiles);
    const hits: string[] = [];

    const legacyVariantRe =
      /<Button\b[^>]*\bvariant\s*=\s*["'](solid|outline|ghost|destructive|link|default|pill|chunky|cta|ai-solid|success)["']/;
    const legacySizeRe =
      /<Button\b[^>]*\bsize\s*=\s*["'](xs|lg|xl|micro|selector|default|cta|icon-xs|icon-sm|icon-md|icon-lg|icon-xl)["']/;

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (legacyVariantRe.test(content) || legacySizeRe.test(content)) {
        hits.push(path.relative(REPO_ROOT, file));
      }
    }

    expect(hits).toEqual([]);
  });
});
