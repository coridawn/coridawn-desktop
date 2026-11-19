#!/usr/bin/env tsx
/**
 * `pnpm help:verify` — Verifies every /content/help/*.md article references real Indisoftpro
 * Next.js routes, valid frontmatter, and optionally refreshes `.help-embeddings.json`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  embedHelpTexts,
  resolveIndiEmbeddingModel,
} from "../packages/ai/src/server";

const ROOT = process.cwd();
const HELP_DIR = resolve(ROOT, "content", "help");
const SHELL_APP_DIR = resolve(ROOT, "apps", "app", "src", "app", "(shell)");

function loadEnvIfPresent() {
  const envFile = resolve(ROOT, ".env");
  if (!existsSync(envFile)) return;
  const raw = readFileSync(envFile, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function collectKnownRoutes(): Set<string> {
  const routes = new Set<string>([
    "/",
    "/dashboard",
    "/vouchers",
    "/vouchers/new",
    "/purchases/orders",
    "/purchases/orders/new",
    "/purchases/grn",
    "/purchases/grn/new",
    "/banking",
    "/parties",
    "/items",
    "/items/new",
    "/stock",
    "/reports",
    "/reports/ai",
    "/gst",
    "/gst/settings",
    "/gst/rates",
    "/gst/tds-tcs",
    "/gst/compliance",
    "/gst/e-invoices",
    "/automation",
    "/notifications",
    "/accounts",
    "/import",
    "/imports",
    "/activity",
    "/assistant",
    "/settings",
    "/billing",
    "/portfolio",
  ]);

  // Extract report IDs dynamically from report-catalogue.ts
  const cataloguePath = resolve(ROOT, "apps/app/src/lib/report-catalogue.ts");
  if (existsSync(cataloguePath)) {
    const raw = readFileSync(cataloguePath, "utf8");
    const idMatches = raw.matchAll(/id:\s*"([a-z0-9-]+)"/g);
    for (const m of idMatches) {
      routes.add(`/reports/${m[1]}`);
    }
  }

  // Extract settings sections dynamically from settings-tree.tsx
  const settingsTreePath = resolve(
    ROOT,
    "apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx",
  );
  if (existsSync(settingsTreePath)) {
    const raw = readFileSync(settingsTreePath, "utf8");
    const idMatches = raw.matchAll(/id:\s*"([a-z0-9-]+)"/g);
    for (const m of idMatches) {
      routes.add(`/settings/${m[1]}`);
    }
  }

  // Also ensure shell route directory actually exists
  if (!existsSync(SHELL_APP_DIR)) {
    throw new Error(`Missing Next shell directory: ${SHELL_APP_DIR}`);
  }
  return routes;
}

function parseFrontmatter(raw: string): {
  meta: Record<string, string | string[]>;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) return { meta: {}, body: raw };
  const meta: Record<string, string | string[]> = {};
  let currentKey: string | null = null;
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const listItem = /^\s*-\s+(.+)$/.exec(line);
    if (listItem && currentKey) {
      const prev = meta[currentKey];
      const arr = Array.isArray(prev) ? prev : [];
      arr.push(listItem[1]!.trim());
      meta[currentKey] = arr;
      continue;
    }
    const kv = /^([a-zA-Z0-9_]+):\s*(.*)$/.exec(line);
    if (kv) {
      const k = kv[1]!.trim();
      const v = kv[2]!.trim();
      if (!v) {
        meta[k] = [];
        currentKey = k;
      } else {
        meta[k] = v;
        currentKey = null;
      }
    }
  }
  return { meta, body: match[2] ?? "" };
}

async function buildEmbeddingsIfRequested() {
  if (!process.argv.includes("--build-index")) return;
  loadEnvIfPresent();
  const model = await resolveIndiEmbeddingModel();
  if (!model) {
    console.warn(
      "[help:verify] Skipping embedding build — Vertex credentials not configured.",
    );
    return;
  }

  const files = readdirSync(HELP_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
  const chunkEntries: Array<{ chunkId: string; text: string }> = [];

  for (const file of files) {
    const raw = readFileSync(resolve(HELP_DIR, file), "utf8");
    const { meta, body } = parseFrontmatter(raw);
    const docId = String(meta.id ?? file.replace(/\.md$/, ""));
    const title = String(meta.title ?? docId);
    const keywords = Array.isArray(meta.keywords)
      ? meta.keywords.join(" ")
      : "";
    const sections = body.split(/\r?\n(?=##\s+)/);
    sections.forEach((sec, idx) => {
      const clean = sec.trim();
      if (!clean) return;
      chunkEntries.push({
        chunkId: `${docId}#${idx}`,
        text: `${title}\n${keywords}\n${clean}`,
      });
    });
  }

  const embeddings = await embedHelpTexts(chunkEntries.map((c) => c.text));

  const vectors: Record<string, number[]> = {};
  chunkEntries.forEach((c, idx) => {
    vectors[c.chunkId] = embeddings[idx] ?? [];
  });

  const outPath = resolve(HELP_DIR, ".help-embeddings.json");
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        model: process.env.INDI_EMBEDDING_MODEL ?? "text-embedding-005",
        createdAt: new Date().toISOString(),
        vectors,
      },
      null,
      2,
    ),
  );
  console.log(
    `[help:verify] Built ${chunkEntries.length} Vertex embeddings -> ${outPath}`,
  );
}

async function main() {
  if (!existsSync(HELP_DIR)) {
    console.error(`Missing help directory: ${HELP_DIR}`);
    process.exit(1);
  }

  const knownRoutes = collectKnownRoutes();
  const files = readdirSync(HELP_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
  if (files.length === 0) {
    console.error("No help markdown files found in content/help/");
    process.exit(1);
  }

  const errors: string[] = [];
  for (const file of files) {
    const raw = readFileSync(resolve(HELP_DIR, file), "utf8");
    const { meta, body } = parseFrontmatter(raw);
    if (!meta.id || !meta.title || !meta.route || !meta.actionLabel) {
      errors.push(
        `${file}: missing required frontmatter fields (id, title, route, actionLabel)`,
      );
      continue;
    }

    const routesToCheck = [
      String(meta.route),
      ...(Array.isArray(meta.relatedRoutes) ? meta.relatedRoutes : []),
    ];

    // Also check any inline markdown (`/...`) routes mentioned inside the doc body
    const inlineMatches = body.matchAll(
      /`(\/[a-z0-9/_-]+(?:\?[a-z0-9_=&-]+)?)`/gi,
    );
    for (const m of inlineMatches) {
      routesToCheck.push(m[1]!);
    }

    for (const r of routesToCheck) {
      const basePath = r.split("?")[0] || "/";
      if (!knownRoutes.has(basePath)) {
        errors.push(
          `${file}: references unknown app route "${r}" (base "${basePath}" not found)`,
        );
      }
    }
  }

  if (errors.length > 0) {
    console.error(
      "[help:verify] Failed:\n" + errors.map((e) => `  - ${e}`).join("\n"),
    );
    process.exit(1);
  }

  await buildEmbeddingsIfRequested();
  console.log(
    `[help:verify] OK — verified ${files.length} help articles against ${knownRoutes.size} app routes.`,
  );
}

void main();
