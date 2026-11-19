import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

function scanDirectory(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name !== "node_modules" &&
        entry.name !== ".next" &&
        entry.name !== "dist" &&
        entry.name !== ".turbo" &&
        entry.name !== ".git"
      ) {
        scanDirectory(fullPath, fileList);
      }
    } else if (
      (entry.name.endsWith(".ts") ||
        entry.name.endsWith(".tsx") ||
        entry.name.endsWith(".css")) &&
      !entry.name.includes(".test.") &&
      !entry.name.includes(".spec.")
    ) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

describe("Typography Gate (D1): No monospace font in Voucher Entry Studio v3 presentation", () => {
  it("enforces that numbers and labels use tabular-nums instead of font-mono or monospace", () => {
    const repoRoot = path.resolve(__dirname, "../../../..");
    const v3Directory = path.join(
      repoRoot,
      "apps/app/src/modules/transactions/components/entry-flow/v3",
    );

    const files = scanDirectory(v3Directory);
    expect(files.length).toBeGreaterThan(5);

    const monoRegex = /font-mono|font-\[.*mono.*\]|monospace/i;
    const violations: {
      file: string;
      line: number;
      match: string;
      text: string;
    }[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      const lines = content.split("\n");
      lines.forEach((lineText, idx) => {
        const match = monoRegex.exec(lineText);
        if (match) {
          violations.push({
            file: path.relative(repoRoot, file),
            line: idx + 1,
            match: match[0],
            text: lineText.trim(),
          });
        }
      });
    }

    expect(
      violations,
      `Found ${violations.length} monospace font occurrences in entry-flow/v3:\n` +
        violations
          .map((v) => `  ${v.file}:${v.line} [${v.match}]: ${v.text}`)
          .join("\n"),
    ).toEqual([]);
  });
});
