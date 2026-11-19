import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const FORBIDDEN_STRINGS = [
  "hisab@okaxis",
  "50200012345678",
  "HDFC0000123",
  "HDFC Bank Ltd",
  "RESEND_API_KEY Unset",
  "Needs RESEND_API_KEY",
  "RESEND_API_KEY in .env.local",
  "27AABCU9603R1ZM",
  "27AAPFU0939F1ZV",
  "06AAKCS1234F1Z5",
  "24AAACG1234A1Z5",
];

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
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.includes(".test.") &&
      !entry.name.includes(".spec.") &&
      !entry.name.includes("fixtures")
    ) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

describe("Honesty Gate: No hardcoded fake or demo data in voucher production code", () => {
  it("ensures voucher entry flow and payment documents contain zero fabricated bank/UPI/IFSC strings", () => {
    const repoRoot = path.resolve(__dirname, "../../../..");
    const scanTargets = [
      path.join(
        repoRoot,
        "apps/app/src/modules/transactions/components/entry-flow",
      ),
      path.join(repoRoot, "apps/app/src/app/(shell)/vouchers"),
      path.join(repoRoot, "apps/app/src/app/(shell)/settings"),
      path.join(repoRoot, "apps/app/src/components/onboarding"),
      path.join(repoRoot, "apps/accounts/src/app/onboarding"),
      path.join(repoRoot, "apps/app/src/app/dev/ui"),
      path.join(repoRoot, "apps/app/src/app/pay"),
      path.join(repoRoot, "packages/services/src/transactions"),
    ];

    const violations: {
      file: string;
      line: number;
      forbidden: string;
      text: string;
    }[] = [];

    for (const target of scanTargets) {
      const files = scanDirectory(target);
      for (const file of files) {
        const content = fs.readFileSync(file, "utf-8");
        const lines = content.split("\n");
        lines.forEach((lineText, idx) => {
          for (const forbidden of FORBIDDEN_STRINGS) {
            if (lineText.includes(forbidden)) {
              violations.push({
                file: path.relative(repoRoot, file),
                line: idx + 1,
                forbidden,
                text: lineText.trim(),
              });
            }
          }
        });
      }
    }

    expect(
      violations,
      `Found ${violations.length} hardcoded fake demo data strings in production voucher code:\n` +
        violations
          .map((v) => `  ${v.file}:${v.line} [${v.forbidden}]: ${v.text}`)
          .join("\n"),
    ).toEqual([]);
  });
});
