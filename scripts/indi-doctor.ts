#!/usr/bin/env tsx
/**
 * `pnpm indi:doctor` — Verifies Indi AI environment setup, live Vertex AI reachability/TTFT,
 * NVIDIA fallback, Vertex embeddings, database schema readiness, and help docs.
 * Never prints secret values.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createSql } from "../packages/db/src/index";
import {
  getScoutModelConfig,
  getVertexAccessToken,
  probeScoutEmbedding,
  probeScoutModelStream,
  searchHelpDocsHybrid,
} from "../packages/ai/src/server";

const ROOT = process.cwd();

function loadEnv() {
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

async function main() {
  loadEnv();
  const cfg = getScoutModelConfig();
  let failures = 0;

  console.log("=== INDI DOCTOR ===");
  console.log("Env check:", {
    GOOGLE_VERTEX_PROJECT: cfg.vertexProject ? "SET" : "MISSING",
    GOOGLE_CLIENT_EMAIL: process.env.GOOGLE_CLIENT_EMAIL ? "SET" : "MISSING",
    GOOGLE_PRIVATE_KEY: process.env.GOOGLE_PRIVATE_KEY ? "SET" : "MISSING",
    NVIDIA_API_KEY: cfg.nvidiaConfigured ? "SET" : "MISSING",
    INDI_MODEL_FAST: cfg.fastModel,
    INDI_MODEL_SMART: cfg.smartModel,
    INDI_MODEL_FALLBACK: cfg.fallbackModel,
    INDI_EMBEDDING_MODEL: cfg.embeddingModel,
    chatLocation: cfg.chatLocation,
    embeddingLocation: cfg.embeddingLocation,
  });

  // 1. Vertex OAuth + Fast stream TTFT check
  if (cfg.vertexConfigured) {
    try {
      const authT0 = Date.now();
      await getVertexAccessToken();
      console.log(
        `[PASS] Vertex OAuth token acquired (${Date.now() - authT0} ms)`,
      );

      const coldFast = await probeScoutModelStream(
        "fast",
        "Reply in 4 words: Coridawn books are ready.",
      );
      const warmFast = await probeScoutModelStream(
        "fast",
        "Reply in 4 words: GST reconciliation is ready.",
      );
      console.log(
        `[PASS] INDI_MODEL_FAST (${warmFast.modelId}): coldTTFT=${coldFast.ttftMs}ms warmTTFT=${warmFast.ttftMs}ms warmTotal=${warmFast.totalMs}ms chars=${warmFast.chars}`,
      );

      const smart = await probeScoutModelStream("smart", "Reply OK.");
      console.log(
        `[PASS] INDI_MODEL_SMART (${smart.modelId}): TTFT=${smart.ttftMs}ms total=${smart.totalMs}ms`,
      );

      const emb = await probeScoutEmbedding("How do I add a new item?");
      console.log(
        `[PASS] INDI_EMBEDDING_MODEL (${cfg.embeddingModel} @ ${cfg.embeddingLocation}): ${emb.elapsedMs}ms (${emb.dims} dims)`,
      );
    } catch (err) {
      failures++;
      console.error(
        `[FAIL] Vertex AI probe: ${err instanceof Error ? err.message : err}`,
      );
    }
  } else {
    failures++;
    console.error("[FAIL] Vertex AI credentials are incomplete.");
  }

  // 2. Fallback model check
  if (cfg.nvidiaConfigured) {
    try {
      const fb = await probeScoutModelStream("fallback", "Reply OK.");
      console.log(
        `[PASS] INDI_MODEL_FALLBACK (${fb.modelId}): TTFT=${fb.ttftMs}ms total=${fb.totalMs}ms`,
      );
    } catch (err) {
      failures++;
      console.error(
        `[FAIL] Fallback model probe: ${err instanceof Error ? err.message : err}`,
      );
    }
  } else {
    console.warn("[WARN] NVIDIA_API_KEY not set — cloud fallback disabled.");
  }

  // 3. Database connectivity + AI tables
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    const sql = createSql(dbUrl);
    try {
      const tables = await sql<{ tablename: string }[]>`
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename IN ('ai_chat', 'ai_message', 'ai_feedback', 'ai_config')
        ORDER BY tablename
      `;
      console.log(
        `[PASS] Postgres connected (${tables.map((t) => t.tablename).join(", ")})`,
      );
    } catch (err) {
      failures++;
      console.error(
        `[FAIL] Postgres check: ${err instanceof Error ? err.message : err}`,
      );
    } finally {
      await sql.end({ timeout: 2 }).catch(() => {});
    }
  } else {
    console.warn("[WARN] DATABASE_URL not set in .env.");
  }

  // 4. Help docs retrieval check
  const helpCheck = await searchHelpDocsHybrid("How do I add a new item?", {
    useEmbeddings: false,
  });
  if (helpCheck.hits.length > 0) {
    console.log(
      `[PASS] Help docs index ready (top hit "${helpCheck.hits[0]!.chunk.title}" in ${helpCheck.elapsedMs}ms)`,
    );
  } else {
    failures++;
    console.error("[FAIL] Help docs index returned 0 hits.");
  }

  if (failures > 0) {
    console.error(`Indi doctor finished with ${failures} failure(s).`);
    process.exit(1);
  }
  console.log("Indi doctor: ALL CHECKS PASSED.");
}

void main();
