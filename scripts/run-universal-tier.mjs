import { execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";

const tier = process.argv[2];
if (!tier) {
  console.error("Usage: node scripts/run-universal-tier.mjs <tier-0..tier-9>");
  process.exit(1);
}

const evidenceDir = resolve("docs/merge/evidence", tier);
mkdirSync(evidenceDir, { recursive: true });
const evidenceFile = resolve(evidenceDir, "output.txt");

function runCommand(cmd, opts = {}) {
  console.log(`>>> Running: ${cmd}`);
  const out = execSync(cmd, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...opts.env },
    maxBuffer: 50 * 1024 * 1024,
  });
  return out;
}

const startTime = new Date();
let log = `=== UNIVERSAL TEST RUN: ${tier.toUpperCase()} ===\n`;
log += `Started: ${startTime.toISOString()}\n\n`;

try {
  switch (tier) {
    case "tier-0": {
      log += "--- 1. pnpm qa:doctor ---\n";
      log += runCommand("pnpm qa:doctor");
      log += "\n--- 2. pnpm qa:bundle-check ---\n";
      log += runCommand("pnpm qa:bundle-check");
      log += "\n--- 3. Check .gate/known-red.json ---\n";
      const knownRed = readFileSync(".gate/known-red.json", "utf8").trim();
      log += `Content: ${knownRed}\n`;
      if (knownRed !== "{}")
        throw new Error(`known-red.json is not empty: ${knownRed}`);
      log += "PASS: .gate/known-red.json is {}\n";

      log += "\n--- 4. Skipped Tests Scan ---\n";
      const SKIPPED_PATTERN =
        /\b(?:it|test|describe|suite)\s*\.\s*(skip|todo|only)\s*\(|\b(?:xit|xdescribe)\s*\(/g;
      function scanDir(dir) {
        let found = [];
        for (const ent of readdirSync(dir, { withFileTypes: true })) {
          const p = dir + "/" + ent.name;
          if (
            ["node_modules", ".git", ".next", "dist", "build", ".qa"].includes(
              ent.name,
            )
          )
            continue;
          if (ent.isDirectory()) found.push(...scanDir(p));
          else if (/\.(test|spec)\.[jt]sx?$/.test(ent.name)) {
            const text = readFileSync(p, "utf8");
            const matches = text.match(SKIPPED_PATTERN);
            if (matches) found.push({ file: p, matches });
          }
        }
        return found;
      }
      const skipped = scanDir(".");
      log += `Skipped test count: ${skipped.length}\n`;
      if (skipped.length > 0)
        throw new Error(`Found skipped tests: ${JSON.stringify(skipped)}`);
      log += "PASS: Zero skipped/todo/only tests detected.\n";
      break;
    }

    case "tier-1": {
      log += "--- 1. Prettier check ---\n";
      log += runCommand("pnpm exec prettier --check .");
      log += "\n--- 2. Turbo Lint ---\n";
      log += runCommand("pnpm exec turbo run lint", {
        env: { NODE_OPTIONS: "--max-old-space-size=8192" },
      });
      log += "\n--- 3. Turbo Typecheck ---\n";
      log += runCommand("pnpm exec turbo run typecheck");
      break;
    }

    case "tier-2": {
      log += "--- 1. Database Health (Doctor) ---\n";
      log += runCommand("pnpm qa:doctor");
      log += "\n--- 2. Drizzle & Lane Migration Invariants ---\n";
      log += runCommand("node packages/db/scripts/migrate-lanes.mjs");
      log += "\n--- 3. DB Smoke Suite ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/db exec vitest run src/__tests__/smoke.test.ts",
      );
      log += "\n--- 4. RLS Meta-Test Suite ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts",
      );
      break;
    }

    case "tier-3": {
      log += "--- Kernel Math & Invariants ---\n";
      log += runCommand("pnpm --filter @indisoftpro/kernel test");
      break;
    }

    case "tier-4": {
      log += "--- Tenancy & Concurrency Tests ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/db exec vitest run src/__tests__/tenancy.test.ts",
      );
      break;
    }

    case "tier-5": {
      log += "--- Tax Engine & GST Presets ---\n";
      log += runCommand("pnpm --filter @indisoftpro/tax test");
      break;
    }

    case "tier-6": {
      log += "--- 1. Domain Services Suite ---\n";
      log += runCommand("pnpm --filter @indisoftpro/services test");
      log += "\n--- 2. Auth Suite ---\n";
      log += runCommand("pnpm --filter @indisoftpro/auth test");
      break;
    }

    case "tier-7": {
      log += "--- 1. Smoke E2E ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/app exec playwright test e2e/smoke.spec.ts",
      );
      log += "\n--- 2. Route Crawl E2E ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/app exec playwright test e2e/route-crawl.spec.ts e2e/qa/crawl-signed-in.spec.ts",
      );
      break;
    }

    case "tier-8": {
      log += "--- 1. App QA E2E Suite (20 spec files) ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/app exec playwright test e2e/qa/",
      );
      log += "\n--- 2. Accounts E2E Suite ---\n";
      log += runCommand(
        "pnpm --filter @indisoftpro/accounts exec playwright test src/__tests__/e2e/",
      );
      break;
    }

    case "tier-9": {
      log += "--- 1. UI Lint ---\n";
      log += runCommand("pnpm exec tsx scripts/ui-lint.ts");
      log += "\n--- 2. Independent Review Checklist Verification ---\n";
      if (!existsSync("docs/merge/INDEPENDENT-REVIEW.md")) {
        throw new Error(
          "docs/merge/INDEPENDENT-REVIEW.md must exist before tier-9 passes.",
        );
      }
      log += readFileSync("docs/merge/INDEPENDENT-REVIEW.md", "utf8");
      break;
    }

    default:
      throw new Error(`Unknown tier: ${tier}`);
  }

  const durationSec = ((Date.now() - startTime.getTime()) / 1000).toFixed(1);
  log += `\nRESULT: PASS (${durationSec}s)\n`;
  writeFileSync(evidenceFile, log);
  console.log(
    `\n=== ${tier.toUpperCase()} PASSED in ${durationSec}s ===\nEvidence written to ${evidenceFile}`,
  );
} catch (error) {
  const durationSec = ((Date.now() - startTime.getTime()) / 1000).toFixed(1);
  log += `\nRESULT: FAIL (${durationSec}s)\n`;
  if (error.stdout) log += `\nSTDOUT:\n${error.stdout}\n`;
  if (error.stderr) log += `\nSTDERR:\n${error.stderr}\n`;
  log += `\nERROR:\n${error.message}\n`;
  writeFileSync(evidenceFile, log);
  console.error(`\n=== ${tier.toUpperCase()} FAILED in ${durationSec}s ===`);
  console.error(error.message);
  process.exit(1);
}
