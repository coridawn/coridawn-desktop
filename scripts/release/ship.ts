import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { runPreflight } from "./preflight";

const ROOT = resolve(process.cwd());
const PR_TITLE = "Phase 1: accounting integrity, security, statutory engine";

function execOrThrow(cmd: string, args: string[]): string {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.status !== 0) {
    throw new Error(
      `Command failed (${res.status}): ${cmd} ${args.join(" ")}\n${res.stderr || res.stdout}`,
    );
  }
  return (res.stdout ?? "").trim();
}

function main() {
  const headSha = execOrThrow("git", ["rev-parse", "HEAD"]);
  const branch = execOrThrow("git", ["rev-parse", "--abbrev-ref", "HEAD"]);

  if (branch === "main") {
    console.error(
      "[ship] REFUSED: cannot ship from 'main' directly. Run from release/phase1.",
    );
    process.exit(1);
  }

  const approvedSha = (process.env.RELEASE_APPROVED_SHA ?? "").trim();
  if (!approvedSha || approvedSha !== headSha) {
    console.error(
      `[ship] REFUSED: RELEASE_APPROVED_SHA (${approvedSha || "<unset>"}) does not match HEAD (${headSha}).`,
    );
    console.error(
      `[ship] Owner approval required: RELEASE_APPROVED_SHA=${headSha} pnpm exec tsx scripts/release/ship.ts`,
    );
    process.exit(1);
  }

  const { ok, checks } = runPreflight();
  if (!ok) {
    const failed = checks
      .filter((c) => !c.ok)
      .map((c) => `${c.name} (${c.detail})`);
    console.error(`[ship] REFUSED: preflight failed -> ${failed.join("; ")}`);
    process.exit(1);
  }

  console.log(`[ship] Pushing branch ${branch} (${headSha}) to origin...`);
  execOrThrow("git", ["push", "-u", "origin", branch]);

  const existingPr = spawnSync(
    "gh",
    ["pr", "view", branch, "--json", "number,url"],
    { cwd: ROOT, encoding: "utf8" },
  );

  let prUrl = "";
  if (existingPr.status === 0 && existingPr.stdout.trim()) {
    const parsed = JSON.parse(existingPr.stdout) as {
      number: number;
      url: string;
    };
    prUrl = parsed.url;
    console.log(`[ship] Existing PR #${parsed.number}: ${prUrl}`);
  } else {
    prUrl = execOrThrow("gh", [
      "pr",
      "create",
      "--base",
      "main",
      "--head",
      branch,
      "--title",
      PR_TITLE,
      "--body",
      [
        "## Phase 1 Release",
        `- Approved SHA: \`${headSha}\``,
        "- Preflight gates: PASSED (`typecheck`, `lint`, `verify:*`, `test:db`, `release-smoke`)",
        "- Rollout artifacts: `docs/release/DEPLOY-MAP.md`, `FLAGS.md`, `DRY-RUN-REPORT.md`, `SMOKE-REPORT.md`, `ROLLBACK.md`",
      ].join("\n"),
    ]);
    console.log(`[ship] Opened PR: ${prUrl}`);
  }

  console.log(`[ship] Merging PR into main (--merge)...`);
  const mergeOut = execOrThrow("gh", ["pr", "merge", branch, "--merge"]);
  console.log(mergeOut);
  console.log(
    `[ship] Release merged cleanly. Next: run scripts/release/post-deploy-smoke.ts against production.`,
  );
}

main();
