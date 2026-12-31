#!/usr/bin/env tsx
/**
 * Runs 1 minimal live call (max 16 output tokens) for each AI tier, tool-calling,
 * embedding model, and ADK orchestrator against the configured environment.
 * Never prints secrets or prompt contents.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  getScoutModelConfig,
  runAiHealthSmoke,
} from "../../packages/ai/src/server";

function loadWorkspaceEnv(): void {
  for (const filename of [".env", ".env.local"]) {
    const filePath = resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

async function main(): Promise<void> {
  loadWorkspaceEnv();
  const cfg = getScoutModelConfig();
  console.log(
    JSON.stringify({
      project: cfg.vertexProject || null,
      chatLocation: cfg.chatLocation,
      embeddingLocation: cfg.embeddingLocation,
      fastModel: cfg.fastModel,
      smartModel: cfg.smartModel,
      auditModel: cfg.auditModel,
      embeddingModel: cfg.embeddingModel,
      fallbackConfigured: Boolean(cfg.nvidiaConfigured && cfg.fallbackModel),
    }),
  );

  const report = await runAiHealthSmoke({ useCache: false });
  for (const row of report.checks) {
    console.log(
      `${row.ok ? "PASS" : "FAIL"} | ${row.check} | model=${row.modelId} | ${row.elapsedMs}ms | ${row.detail}`,
    );
  }

  if (!report.allPassed) {
    process.exitCode = 1;
  }
}

void main();
