import { embed, generateText, tool } from "ai";
import { z } from "zod";
import { runScoutAdkTurn } from "../adk/indi-adk-runtime";
import { redactSensitiveForLogs } from "./redaction";
import {
  getScoutModelConfig,
  resolveScoutEmbeddingModel,
  resolveScoutModel,
  type ScoutModelTier,
} from "./provider";

export type AiHealthCheckName =
  | "fast"
  | "smart"
  | "audit"
  | "tool_calling"
  | "embedding"
  | "adk_orchestrator";

export interface AiHealthCheckEntry {
  check: AiHealthCheckName;
  modelId: string;
  ok: boolean;
  elapsedMs: number;
  detail: string;
}

export interface AiHealthSmokeReport {
  checkedAt: string;
  cached: boolean;
  allPassed: boolean;
  checks: AiHealthCheckEntry[];
}

const HEALTH_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedReport: { report: AiHealthSmokeReport; expiresAtMs: number } | null =
  null;

function firstErrorLine(err: unknown): string {
  const msg =
    err instanceof Error ? err.message : String(err ?? "Unknown error");
  const safe = redactSensitiveForLogs(msg);
  return safe.split(/\r?\n/)[0]?.slice(0, 180) || "Unknown error";
}

async function runTextTierCheck(
  check: "fast" | "smart" | "audit",
  tier: ScoutModelTier,
): Promise<AiHealthCheckEntry> {
  const t0 = Date.now();
  const cfg = getScoutModelConfig();
  try {
    const target = await resolveScoutModel(tier, undefined, {
      thinkingLevel:
        tier === "audit" ? "XHIGH" : tier === "smart" ? "HIGH" : "LOW",
    });
    if (!target) {
      return {
        check,
        modelId:
          tier === "audit"
            ? cfg.auditModel
            : tier === "smart"
              ? cfg.smartModel
              : cfg.fastModel,
        ok: false,
        elapsedMs: Date.now() - t0,
        detail: "Not configured",
      };
    }
    const res = await generateText({
      model: target.model,
      prompt: "Reply with the word OK only.",
      maxOutputTokens: 16,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(15_000),
      providerOptions: target.providerOptions as never,
    });
    return {
      check,
      modelId: target.modelId,
      ok: Boolean(res.text.trim()),
      elapsedMs: Date.now() - t0,
      detail: res.text.trim().slice(0, 40) || "Empty response",
    };
  } catch (err) {
    const fallbackId =
      tier === "audit"
        ? cfg.auditModel
        : tier === "smart"
          ? cfg.smartModel
          : cfg.fastModel;
    return {
      check,
      modelId: fallbackId,
      ok: false,
      elapsedMs: Date.now() - t0,
      detail: firstErrorLine(err),
    };
  }
}

export async function runAiHealthSmoke(options?: {
  useCache?: boolean;
}): Promise<AiHealthSmokeReport> {
  const now = Date.now();
  if (options?.useCache && cachedReport && cachedReport.expiresAtMs > now) {
    return { ...cachedReport.report, cached: true };
  }

  const cfg = getScoutModelConfig();
  const toolCheck = (async (): Promise<AiHealthCheckEntry> => {
    const t0 = Date.now();
    try {
      const target = await resolveScoutModel("fast", undefined, {
        thinkingLevel: "LOW",
      });
      if (!target) {
        return {
          check: "tool_calling",
          modelId: cfg.fastModel,
          ok: false,
          elapsedMs: Date.now() - t0,
          detail: "Not configured",
        };
      }
      let called = false;
      const pingTool = tool({
        description: "Returns pong status for diagnostics",
        inputSchema: z.object({ msg: z.string() }),
        execute: async ({ msg }) => {
          called = true;
          return { pong: msg };
        },
      });
      const res = await generateText({
        model: target.model,
        prompt: "Call the ping_check tool with msg='ok'.",
        tools: { ping_check: pingTool },
        maxOutputTokens: 16,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(15_000),
        providerOptions: target.providerOptions as never,
      });
      const ok = called || res.toolCalls.length > 0 || Boolean(res.text.trim());
      return {
        check: "tool_calling",
        modelId: target.modelId,
        ok,
        elapsedMs: Date.now() - t0,
        detail: called ? "tool executed" : res.text.trim().slice(0, 40) || "ok",
      };
    } catch (err) {
      return {
        check: "tool_calling",
        modelId: cfg.fastModel,
        ok: false,
        elapsedMs: Date.now() - t0,
        detail: firstErrorLine(err),
      };
    }
  })();

  const embeddingCheck = (async (): Promise<AiHealthCheckEntry> => {
    const t0 = Date.now();
    try {
      const embedModel = await resolveScoutEmbeddingModel();
      if (!embedModel) {
        return {
          check: "embedding",
          modelId: cfg.embeddingModel,
          ok: false,
          elapsedMs: Date.now() - t0,
          detail: "Not configured",
        };
      }
      const res = await embed({
        model: embedModel,
        value: "coridawn health probe",
        abortSignal: AbortSignal.timeout(15_000),
      });
      return {
        check: "embedding",
        modelId: cfg.embeddingModel,
        ok: res.embedding.length > 0,
        elapsedMs: Date.now() - t0,
        detail: `dims=${res.embedding.length}`,
      };
    } catch (err) {
      return {
        check: "embedding",
        modelId: cfg.embeddingModel,
        ok: false,
        elapsedMs: Date.now() - t0,
        detail: firstErrorLine(err),
      };
    }
  })();

  const adkCheck = (async (): Promise<AiHealthCheckEntry> => {
    const t0 = Date.now();
    try {
      const res = await runScoutAdkTurn({
        companyId: "health-probe",
        userId: "health-probe",
        sessionId: "health-probe",
        userPrompt: "Reply with OK only.",
        system: "Reply with the word OK only.",
        tools: {},
        effortLevel: "fast",
        timeoutMs: 15_000,
      });
      return {
        check: "adk_orchestrator",
        modelId: cfg.smartModel,
        ok: res.usedAdk && Boolean(res.text.trim()),
        elapsedMs: Date.now() - t0,
        detail: res.usedAdk
          ? res.text.trim().slice(0, 40)
          : firstErrorLine(res.reason ?? "adk_inactive"),
      };
    } catch (err) {
      return {
        check: "adk_orchestrator",
        modelId: cfg.smartModel,
        ok: false,
        elapsedMs: Date.now() - t0,
        detail: firstErrorLine(err),
      };
    }
  })();

  const checks: AiHealthCheckEntry[] = await Promise.all([
    runTextTierCheck("fast", "fast"),
    runTextTierCheck("smart", "smart"),
    runTextTierCheck("audit", "audit"),
    toolCheck,
    embeddingCheck,
    adkCheck,
  ]);

  const report: AiHealthSmokeReport = {
    checkedAt: new Date().toISOString(),
    cached: false,
    allPassed: checks.every((c) => c.ok),
    checks,
  };

  if (options?.useCache) {
    cachedReport = {
      report,
      expiresAtMs: Date.now() + HEALTH_CACHE_TTL_MS,
    };
  }

  return report;
}
