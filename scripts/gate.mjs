#!/usr/bin/env node
/**
 * `pnpm gate` — the only judge of "done".
 *
 * Runs every stage in order and stops at the first unexpected failure. A stage
 * listed in `.gate/known-red.json` may fail without failing the gate; the reason
 * is echoed in the summary so it can never be quietly forgotten. Writes
 * `.gate/last.json` and prints a short summary.
 *
 *   node scripts/gate.mjs                 full gate
 *   node scripts/gate.mjs --only=lint     one or more stages, comma separated
 *   node scripts/gate.mjs --skip=build    everything except these
 *   node scripts/gate.mjs --list          show the stage table and exit
 *
 * Stages that need the database or a browser say so; they are skipped (not failed)
 * when Postgres is unreachable or Playwright has no browsers installed.
 */
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createConnection } from "node:net";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { databaseUrl, loadEnv } from "./env.mjs";
import { applyQaTestTarget } from "./qa-target.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const GATE_DIR = join(ROOT, ".gate");
const LAST_FILE = join(GATE_DIR, "last.json");
const KNOWN_RED_FILE = join(GATE_DIR, "known-red.json");
const TAIL_LINES = 20;

applyQaTestTarget();
loadEnv();

// DEP0190 fires because Windows needs shell:true to run pnpm.cmd; the warning is
// about our own spawn call and carries no information here.
process.noDeprecation = true;

const args = process.argv.slice(2);
const flagValue = (name) => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return null;
  const eq = hit.indexOf("=");
  return eq < 0 ? "" : hit.slice(eq + 1);
};
const only = (flagValue("only") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const skip = (flagValue("skip") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const noCache = args.includes("--no-cache") || args.includes("--force");

/** Stages, in the order the sprint pack specifies. `live` streams output as it runs. */
const STAGES = [
  {
    id: "format",
    title: "prettier --check (changed files)",
    build: buildFormatStage,
  },
  {
    id: "modules",
    title: "generated module file is up to date",
    cmd: "node",
    args: ["scripts/gen-modules.mjs", "--check"],
  },
  {
    id: "typecheck",
    title: "turbo run typecheck",
    cmd: "pnpm",
    args: [
      "exec",
      "turbo",
      "run",
      "typecheck",
      ...(noCache ? ["--force"] : []),
    ],
  },
  {
    id: "lint",
    title: "turbo run lint",
    cmd: "pnpm",
    args: ["exec", "turbo", "run", "lint", ...(noCache ? ["--force"] : [])],
    env: { NODE_OPTIONS: "--max-old-space-size=8192" },
  },
  {
    id: "test:unit",
    title: "workspace tests (excluding dedicated DB suite)",
    cmd: "pnpm",
    args: [
      "exec",
      "turbo",
      "run",
      "test",
      "--filter=!@indisoftpro/db",
      "--concurrency=1",
      ...(noCache ? ["--force"] : []),
    ],
    countsSkipped: true,
  },
  {
    id: "test:db",
    title: "database integration tests",
    cmd: "pnpm",
    args: [
      "--filter",
      "@indisoftpro/db",
      "exec",
      "vitest",
      "run",
      "src/__tests__/smoke.test.ts",
    ],
    needs: "db",
    countsSkipped: true,
  },
  {
    id: "test:tenancy",
    title: "tenancy / RLS tests",
    cmd: "pnpm",
    args: [
      "--filter",
      "@indisoftpro/db",
      "exec",
      "vitest",
      "run",
      "src/__tests__/tenancy.test.ts",
      "src/__tests__/rls-meta.test.ts",
    ],
    needs: "db",
    countsSkipped: true,
  },
  {
    id: "build",
    title: "next build (both apps)",
    cmd: "pnpm",
    args: ["exec", "turbo", "run", "build", ...(noCache ? ["--force"] : [])],
    live: true,
    env: {
      NODE_OPTIONS: "--max-old-space-size=8192",
      NEXT_PUBLIC_ACCOUNTS_URL:
        process.env.E2E_ACCOUNTS_URL ??
        `http://localhost:${process.env.E2E_ACCOUNTS_PORT ?? "3301"}`,
    },
  },
  {
    id: "e2e:smoke",
    title: "smoke e2e",
    cmd: "pnpm",
    args: [
      "--filter",
      "@indisoftpro/app",
      "exec",
      "playwright",
      "test",
      "e2e/smoke.spec.ts",
    ],
    needs: "browser",
    live: true,
    countsSkipped: true,
  },
  {
    id: "e2e:crawl",
    title: "route crawl e2e",
    cmd: "pnpm",
    args: [
      "--filter",
      "@indisoftpro/app",
      "exec",
      "playwright",
      "test",
      "e2e/route-crawl.spec.ts",
      "e2e/qa/crawl-signed-in.spec.ts",
    ],
    needs: "browser",
    live: true,
    countsSkipped: true,
  },
];

const SKIPPED_SOURCE_PATTERN =
  /\b(?:it|test|describe|suite)\s*\.\s*(skip|todo|only)\s*\(|\b(?:xit|xdescribe)\s*\(/g;

const FORMAT_EXTENSIONS =
  /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|json|css|md|ya?ml)$/;

/** Mirrors .prettierignore for the paths this repo generates or vendors. */
const FORMAT_EXCLUDE = [
  /^pnpm-lock\.yaml$/,
  /^\.quarantine\//,
  /^\.gate\//,
  /^docs\/reference\//,
  /modules\.generated\.ts$/,
  /(^|\/)(?:node_modules|dist|\.next|\.turbo|coverage|playwright-report|test-results)\//,
];

/**
 * Formats only what this branch touched. The repo has a large body of legacy files
 * that predate the prettier config; rewriting them would be a formatting-only change
 * on the order of 300 files and would bury the real diff.
 */
async function buildFormatStage() {
  if (noCache) {
    return {
      title: "prettier --check (whole repo)",
      cmd: "pnpm",
      args: ["exec", "prettier", "--check", "."],
    };
  }
  const files = new Set();

  for (const ref of ["main", "origin/main", "integration"]) {
    const probe = await run({
      cmd: "git",
      args: ["rev-parse", "--verify", "--quiet", ref],
    });
    if (probe.code !== 0) continue;
    const mergeBase = (await git(["merge-base", ref, "HEAD"])).trim();
    if (!mergeBase) continue;
    const diff = await git([
      "diff",
      "--name-only",
      "--diff-filter=ACMR",
      mergeBase,
      "HEAD",
    ]);
    for (const line of diff.split(/\r?\n/))
      if (line.trim()) files.add(line.trim());
    break;
  }

  const status = await git(["status", "--porcelain"]);
  for (const line of status.split(/\r?\n/)) {
    const match = /^\s*\S{1,2}\s+(?:.*\s->\s)?(.+)$/.exec(line);
    if (match) files.add(match[1].trim().replace(/^"|"$/g, ""));
  }

  // `git status` collapses a wholly new directory into one entry, so untracked
  // files are listed individually or a new package would skip the format check.
  const untracked = await git(["ls-files", "--others", "--exclude-standard"]);
  for (const line of untracked.split(/\r?\n/))
    if (line.trim()) files.add(line.trim());

  const changed = [...files]
    .filter((file) => FORMAT_EXTENSIONS.test(file))
    .filter((file) => !FORMAT_EXCLUDE.some((pattern) => pattern.test(file)))
    .filter((file) => existsSync(join(ROOT, file)))
    .sort();

  if (changed.length === 0) {
    return { skipped: "no changed files to format" };
  }

  if (changed.length > 30) {
    return {
      title: `prettier --check (${changed.length} changed file${changed.length === 1 ? "" : "s"})`,
      run: async () => {
        const batchSize = 30;
        let combinedOutput = "";
        for (let i = 0; i < changed.length; i += batchSize) {
          const slice = changed.slice(i, i + batchSize);
          const result = await run({
            cmd: "pnpm",
            args: ["exec", "prettier", "--check", "--ignore-unknown", ...slice],
          });
          combinedOutput += result.output + "\n";
          if (result.code !== 0) {
            return { code: result.code, output: combinedOutput };
          }
        }
        return { code: 0, output: combinedOutput };
      },
    };
  }

  return {
    cmd: "pnpm",
    args: ["exec", "prettier", "--check", "--ignore-unknown", ...changed],
    title: `prettier --check (${changed.length} changed file${changed.length === 1 ? "" : "s"})`,
  };
}

function readKnownRed() {
  if (!existsSync(KNOWN_RED_FILE)) return new Map();
  const raw = JSON.parse(readFileSync(KNOWN_RED_FILE, "utf8"));
  return new Map(
    Object.entries(raw).map(([id, value]) => [
      id,
      typeof value === "string"
        ? value
        : (value?.reason ?? "(no reason recorded)"),
    ]),
  );
}

function tail(text, lines = TAIL_LINES) {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(-lines)
    .join("\n");
}

function run(stage) {
  if (typeof stage.run === "function") {
    return stage.run();
  }
  return new Promise((resolveRun) => {
    const child = spawn(stage.cmd, stage.args, {
      cwd: ROOT,
      shell: process.platform === "win32",
      env: { ...process.env, ...(stage.env ?? {}) },
    });
    const chunks = [];
    const onData = (buf) => {
      chunks.push(buf);
      if (stage.live) process.stdout.write(buf);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (err) =>
      resolveRun({ code: 1, output: String(err.message) }),
    );
    child.on("close", (code) =>
      resolveRun({
        code: code ?? 1,
        output: Buffer.concat(chunks).toString("utf8"),
      }),
    );
  });
}

function isPortOpen(port, host = "127.0.0.1", timeoutMs = 1500) {
  return new Promise((done) => {
    const socket = createConnection({ port, host });
    const finish = (ok) => {
      socket.destroy();
      done(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

/** Placeholder tests are a silent hole in the gate, so they are counted from source too. */
function scanForPlaceholderTests() {
  const hits = [];
  const roots = ["packages", "apps"]
    .map((d) => join(ROOT, d))
    .filter((d) => existsSync(d));
  const skipDirs = new Set([
    "node_modules",
    ".next",
    "dist",
    ".turbo",
    "playwright-report",
  ]);

  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (skipDirs.has(entry)) continue;
      const path = join(dir, entry);
      const info = statSync(path);
      if (info.isDirectory()) {
        walk(path);
      } else if (/\.(test|spec)\.tsx?$/.test(entry)) {
        const text = readFileSync(path, "utf8");
        for (const match of text.matchAll(SKIPPED_SOURCE_PATTERN)) {
          const line = text.slice(0, match.index).split(/\r?\n/).length;
          hits.push(
            `${relative(ROOT, path).replaceAll("\\", "/")}:${line} ${match[0].trim()}`,
          );
        }
      }
    }
  };

  for (const root of roots) walk(root);
  return hits;
}

function countSkippedIn(output) {
  let skipped = 0;
  let todo = 0;
  for (const match of output.matchAll(/(\d+)\s+(skipped|todo)\b/g)) {
    const n = Number(match[1]);
    if (match[2] === "skipped") skipped += n;
    else todo += n;
  }
  return { skipped, todo };
}

async function git(gitArgs) {
  const { output } = await run({ cmd: "git", args: gitArgs });
  return output.trim();
}

/** "pass" | "fail" | "known-red" — pushes the stage result as a side effect. */
async function judgeSkippedTests({
  results,
  skippedStage,
  reason,
  skippedTotal,
  todoTotal,
}) {
  const placeholders = scanForPlaceholderTests();
  const label = "skipped".padEnd(14);

  if (placeholders.length === 0 && skippedTotal + todoTotal === 0) {
    results.push({
      ...skippedStage,
      status: "pass",
      note: "0 skipped, 0 todo, 0 placeholders",
    });
    console.log(`  ${label} PASS 0 skipped, 0 todo, 0 placeholders`);
    return "pass";
  }

  const detail = `${placeholders.length} placeholder test(s), ${skippedTotal} skipped, ${todoTotal} todo at runtime`;
  for (const hit of placeholders.slice(0, TAIL_LINES))
    console.log(`    ${hit}`);

  if (reason) {
    console.log(`  ${label} KNOWN-RED — ${detail}`);
    console.log(`      reason: ${reason}`);
    results.push({
      ...skippedStage,
      status: "known-red",
      note: `${detail}; ${reason}`,
    });
    return "known-red";
  }

  console.log(`  ${label} FAIL — ${detail}`);
  results.push({ ...skippedStage, status: "fail", note: detail });
  return "fail";
}

async function main() {
  if (args.includes("--list")) {
    for (const stage of STAGES)
      console.log(`${stage.id.padEnd(14)} ${stage.title}`);
    return 0;
  }

  const knownRed = readKnownRed();
  const selected = STAGES.filter(
    (s) => (only.length === 0 || only.includes(s.id)) && !skip.includes(s.id),
  );
  if (selected.length === 0) {
    console.error("gate: no stages selected");
    return 1;
  }

  const dbUp = await isPortOpen(new URL(databaseUrl()).port || 5432);
  const results = [];
  let skippedTotal = 0;
  let todoTotal = 0;
  const startedAt = Date.now();

  console.log(
    `gate: ${selected.length} stage(s), database ${dbUp ? "up" : "DOWN"}`,
  );

  for (const declared of selected) {
    if (declared.needs === "db" && !dbUp) {
      results.push({
        ...declared,
        status: "skipped",
        note: "database unreachable",
      });
      console.log(`- ${declared.id.padEnd(14)} SKIPPED (database unreachable)`);
      continue;
    }

    const stage = declared.build
      ? { ...declared, ...(await declared.build()) }
      : declared;
    if (stage.skipped) {
      results.push({ ...stage, status: "skipped", note: stage.skipped });
      console.log(`- ${stage.id.padEnd(14)} SKIPPED (${stage.skipped})`);
      continue;
    }

    const began = Date.now();
    process.stdout.write(`> ${stage.id}: ${stage.title}\n`);
    const { code, output } = await run(stage);
    const durationMs = Date.now() - began;

    if (stage.countsSkipped) {
      const counted = countSkippedIn(output);
      skippedTotal += counted.skipped;
      todoTotal += counted.todo;
    }

    const reason = knownRed.get(stage.id);
    if (code === 0) {
      results.push({ ...stage, status: "pass", durationMs });
      console.log(
        `  ${stage.id.padEnd(14)} PASS ${(durationMs / 1000).toFixed(1)}s`,
      );
      continue;
    }

    if (reason) {
      results.push({ ...stage, status: "known-red", durationMs, note: reason });
      console.log(`  ${stage.id.padEnd(14)} KNOWN-RED — ${reason}`);
      console.log(tail(output).replace(/^/gm, "      "));
      continue;
    }

    results.push({ ...stage, status: "fail", durationMs });
    console.log(`  ${stage.id.padEnd(14)} FAIL`);
    console.log(tail(output).replace(/^/gm, "    "));
    await writeLast(results, {
      startedAt,
      skippedTotal,
      todoTotal,
      stoppedAt: stage.id,
    });
    console.log(`\ngate: FAILED at ${stage.id} (see .gate/last.json)`);
    return 1;
  }

  // Placeholder tests are judged last so a green suite cannot hide a `.skip`.
  const skippedStage = {
    id: "skipped",
    title: "no skipped or placeholder tests",
  };
  if (!selected.some((s) => s.countsSkipped)) {
    console.log(`- ${"skipped".padEnd(14)} SKIPPED (no test stage selected)`);
  } else {
    const verdict = await judgeSkippedTests({
      results,
      skippedStage,
      reason: knownRed.get("skipped"),
      skippedTotal,
      todoTotal,
    });
    if (verdict === "fail") {
      await writeLast(results, {
        startedAt,
        skippedTotal,
        todoTotal,
        stoppedAt: "skipped",
      });
      console.log("\ngate: FAILED at skipped (see .gate/last.json)");
      return 1;
    }
  }

  await writeLast(results, { startedAt, skippedTotal, todoTotal });

  const failed = results.filter((r) => r.status === "fail");
  const red = results.filter((r) => r.status === "known-red");
  const skippedStages = results.filter((r) => r.status === "skipped");
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(
    `\ngate: ${results.length - failed.length}/${results.length} stages green in ${elapsed}s` +
      (red.length
        ? `, ${red.length} KNOWN-RED (${red.map((r) => r.id).join(", ")})`
        : "") +
      (skippedStages.length
        ? `, ${skippedStages.length} not run (${skippedStages.map((r) => r.id).join(", ")})`
        : ""),
  );
  return failed.length > 0 ? 1 : 0;
}

async function writeLast(
  results,
  { startedAt, skippedTotal, todoTotal, stoppedAt },
) {
  mkdirSync(GATE_DIR, { recursive: true });
  const [branch, commit] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"]),
    git(["rev-parse", "--short", "HEAD"]),
  ]);
  const payload = {
    ranAt: new Date().toISOString(),
    branch,
    commit,
    durationMs: Date.now() - startedAt,
    stoppedAt: stoppedAt ?? null,
    skippedTests: skippedTotal,
    todoTests: todoTotal,
    passed: results.every((r) => r.status !== "fail"),
    stages: results.map(({ id, title, status, durationMs, note }) => ({
      id,
      title,
      status,
      durationMs: durationMs ?? null,
      note: note ?? null,
    })),
  };
  writeFileSync(LAST_FILE, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

process.exit(await main());
