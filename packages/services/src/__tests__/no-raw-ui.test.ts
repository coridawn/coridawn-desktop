import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const SCAN_DIRS = [
  path.join(REPO_ROOT, "apps/app/src"),
  path.join(REPO_ROOT, "apps/accounts/src"),
];

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      results.push(...collectSourceFiles(full));
    } else if (
      /\.(tsx|ts)$/.test(entry.name) &&
      !/\.(test|spec)\.(tsx|ts)$/.test(entry.name)
    ) {
      results.push(full);
    }
  }
  return results;
}

describe("WS2 — No raw HTML inputs, font-mono, or leaked env names in UI", () => {
  const files = SCAN_DIRS.flatMap(collectSourceFiles);

  it('uses DateField instead of raw type="date" inputs across apps/app & apps/accounts', () => {
    const hits: string[] = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/type\s*=\s*["'{]\s*date\s*["'}]/i.test(line)) {
          hits.push(
            `${path.relative(REPO_ROOT, file)}:${idx + 1}: ${line.trim()}`,
          );
        }
      });
    }
    expect(hits).toEqual([]);
  });

  it("uses tabular-nums rather than font-mono across UI components", () => {
    const hits: string[] = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\bfont-mono\b/.test(line)) {
          hits.push(
            `${path.relative(REPO_ROOT, file)}:${idx + 1}: ${line.trim()}`,
          );
        }
      });
    }
    expect(hits).toEqual([]);
  });

  it("never prints raw internal env var strings in user-facing UI", () => {
    const forbidden = [
      "RESEND_API_KEY Unset",
      "Needs RESEND_API_KEY",
      "CASHFREE_APP_ID",
      "CASHFREE_SECRET_KEY",
    ];
    const hits: string[] = [];
    for (const file of files) {
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/process\.env(?:\.|\[)/.test(line)) return;
        for (const token of forbidden) {
          if (line.includes(token)) {
            hits.push(
              `${path.relative(REPO_ROOT, file)}:${idx + 1} (${token})`,
            );
          }
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
