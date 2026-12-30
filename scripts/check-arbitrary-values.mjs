#!/usr/bin/env node
/**
 * Arbitrary-value guardrail (UI LAW: semantic tokens only, no ad-hoc `-[..]` design values).
 *
 * Flags Tailwind utilities that carry a hard-coded design value, e.g. `w-[124px]`, `text-[10px]`,
 * `shadow-[0_3px_0_0_...]`, `rounded-[4px]`. Structural selector variants (`data-[..]`, `has-[..]`,
 * `group-data-[..]`, `in-[..]`, `peer-*`, `not-*`, `aria-*`, `supports-*`) and `transition-[props]` /
 * `content-['']` are NOT design values and are ignored, as are print/document templates (physical
 * paper units), dev-only pages, tests, and the sanctioned reveal easing curve.
 *
 * Existing debt is tracked in scripts/arbitrary-values-baseline.json (per-file counts). The check fails
 * when any file exceeds its baseline or a new file introduces a hit, so the debt can only shrink.
 *
 *   node scripts/check-arbitrary-values.mjs                  # check against baseline
 *   node scripts/check-arbitrary-values.mjs --write-baseline # regenerate baseline (after cleanups)
 *   node scripts/check-arbitrary-values.mjs --list           # print every hit
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const BASELINE = path.join(ROOT, "scripts/arbitrary-values-baseline.json");
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".next-qa",
  ".next-dev-qa",
  ".turbo",
  ".git",
  "dist",
  "build",
  "coverage",
  "playwright-report",
  "test-results",
  "drizzle",
  "__tests__",
  "e2e",
]);
const EXTS = new Set([".ts", ".tsx"]);
const EXEMPT_PATH =
  /(^|\/)(print|templates|dev)\/|\.(test|spec)\.|print-template|-print\.tsx$|\/Paper\.tsx$/;
const EXEMPT_TOKEN =
  /^(transition|content|will-change)-\[|^ease-\[cubic-bezier\(0\.22,1,0\.36,1\)\]$|^rounded(-[a-z]{1,2})?-\[inherit\]$/;
const STRUCTURAL = /^(data|has|in|group|peer|not|supports|aria|nth)-/;
const TOKEN_RE =
  /(?:^|[^A-Za-z0-9_-])((?:[a-z0-9*>-]+:|\[[^\]]+\]:)*)(!?-?[a-z][a-z0-9-]*-\[[^\]\s]+\])/g;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(path.join(dir, entry.name));
    } else if (EXTS.has(path.extname(entry.name))) {
      yield path.join(dir, entry.name);
    }
  }
}

const hits = [];
for (const top of ["apps", "packages"]) {
  const start = path.join(ROOT, top);
  if (!fs.existsSync(start)) continue;
  for (const file of walk(start)) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (EXEMPT_PATH.test(rel)) continue;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      TOKEN_RE.lastIndex = 0;
      let m;
      while ((m = TOKEN_RE.exec(line))) {
        const token = m[2].replace(/^!/, "");
        if (STRUCTURAL.test(token) || EXEMPT_TOKEN.test(token)) continue;
        hits.push({ file: rel, line: i + 1, token });
      }
    });
  }
}

const counts = {};
for (const h of hits) counts[h.file] = (counts[h.file] ?? 0) + 1;

if (process.argv.includes("--list")) {
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.token}`);
}

if (process.argv.includes("--write-baseline")) {
  const sorted = Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.writeFileSync(BASELINE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(
    `check-arbitrary-values: baseline written (${hits.length} hits in ${Object.keys(sorted).length} files)`,
  );
  process.exit(0);
}

const baseline = fs.existsSync(BASELINE)
  ? JSON.parse(fs.readFileSync(BASELINE, "utf8"))
  : {};
const regressions = Object.entries(counts).filter(
  ([file, n]) => n > (baseline[file] ?? 0),
);
const baselineTotal = Object.values(baseline).reduce((a, b) => a + b, 0);

if (regressions.length > 0) {
  console.error(
    "check-arbitrary-values: NEW arbitrary design values introduced (use semantic tokens / size scale):",
  );
  for (const [file, n] of regressions) {
    console.error(`  ${file}: ${n} (baseline ${baseline[file] ?? 0})`);
    for (const h of hits.filter((x) => x.file === file))
      console.error(`    L${h.line} ${h.token}`);
  }
  process.exit(1);
}

console.log(
  `check-arbitrary-values: OK (${hits.length} legacy hits in ${Object.keys(counts).length} files, baseline ${baselineTotal}; no new violations)`,
);
