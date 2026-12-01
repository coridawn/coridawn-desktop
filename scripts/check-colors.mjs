#!/usr/bin/env node
/**
 * Colour-system guardrail: fails on any raw colour literal (#hex, rgb/rgba/hsl/hsla),
 * arbitrary colour class (-[#...], -[rgb...], [color:...]), or legacy stock Tailwind
 * colour class outside `globals.css`, `print.css`, and `static-colors.ts`.
 */
import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".next-qa",
  ".next-dev-qa",
  ".turbo",
  "dist",
  "build",
  "coverage",
  ".git",
  "playwright-report",
  "test-results",
  "drizzle",
  "__tests__",
  "e2e",
]);

const EXTS = new Set([".ts", ".tsx", ".css", ".svg", ".mdx"]);

const ALLOWED_FILES = new Set([
  "packages/ui/src/styles/globals.css",
  "packages/ui/src/styles/print.css",
  "packages/config/src/theme/static-colors.ts",
  "packages/ui/src/lib/theme/static-colors.ts",
  "packages/ui/src/components/reui/color-picker.tsx",
  "packages/identicon/src/index.ts",
]);

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const RGB_RE = /\b(?:rgba?|hsla?)\(/g;
const ARB_RE = /-\[(?:#|rgb|hsl)|\[color:/g;
const STOCK_RE =
  /\b(?:bg|text|border|ring|fill|stroke|from|to|via|divide|outline|shadow|decoration|accent|caret|placeholder)-(?:gray|slate|neutral(?:-cool)?|amber|yellow|green|emerald|cyan|blue|indigo|purple|pink|rose)-\d+(?:\/\d+)?\b/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (
      EXTS.has(path.extname(entry.name)) &&
      !/\.(?:test|spec)\./.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

function stripNonCode(line) {
  return (
    line
      // Comments (single-line // and JSDoc * lines)
      .replace(/^\s*(?:\/\/|\*).*$/, "")
      // HTML entities like &#39; or &#8377;
      .replace(/&#\d+;/g, "")
      // Recharts default SVG attribute selectors e.g. [stroke='#ccc']
      .replace(/\[(?:stroke|fill)=['"]#[0-9a-fA-F]{3,8}['"]\]/g, "")
  );
}

const files = [...walk("apps"), ...walk("packages")];
const violations = [];

for (const file of files) {
  const norm = file.replace(/\\/g, "/");
  if (ALLOWED_FILES.has(norm)) continue;
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    const line = stripNonCode(rawLine);
    const matches = [
      ...(line.match(HEX_RE) || []),
      ...(line.match(RGB_RE) || []),
      ...(line.match(ARB_RE) || []),
      ...(line.match(STOCK_RE) || []),
    ];
    if (matches.length > 0) {
      violations.push(`${norm}:${idx + 1}: ${matches.join(", ")}`);
    }
  });
}

if (violations.length > 0) {
  console.error(
    `check-colors failed (${violations.length} violation${violations.length === 1 ? "" : "s"}):`,
  );
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}

console.log(`check-colors: OK (${files.length} files scanned, 0 violations)`);
