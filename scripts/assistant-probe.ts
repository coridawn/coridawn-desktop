#!/usr/bin/env tsx
/**
 * `scripts/assistant-probe.ts`
 *
 * Probes available LLM providers (NVIDIA NIM and Google Gemini) to test:
 * (a) streaming, (b) native tool/function calling, (c) structured JSON, (d) latency to first token (TTFT).
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ASSISTANT_MODELS_CONFIG } from "../packages/ai/src/assistant.models";
import { GeminiAdapter } from "../packages/ai/src/adapters/gemini";
import { OpenAiCompatibleAdapter } from "../packages/ai/src/adapters/openai-compatible";
import type { AiToolDefinition } from "../packages/ai/src/provider-types";

for (const envPath of [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "apps/app/.env.local"),
]) {
  if (existsSync(envPath)) {
    try {
      // @ts-ignore
      process.loadEnvFile(envPath);
    } catch {}
  }
}

interface ProbeMetric {
  provider: string;
  model: string;
  streaming: boolean;
  ttftMs: number;
  nativeTools: boolean;
  structuredJson: boolean;
  notes: string;
}

const TEST_TOOL: AiToolDefinition = {
  name: "lookup_item_balance",
  description: "Looks up the current stock balance for an item in inventory",
  parameters: {
    type: "object",
    properties: {
      itemName: { type: "string", description: "Name of the inventory item" },
    },
    required: ["itemName"],
  },
};

async function probeGemini(): Promise<ProbeMetric[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return [
      {
        provider: "Gemini",
        model: "all",
        streaming: false,
        ttftMs: 0,
        nativeTools: false,
        structuredJson: false,
        notes: "GEMINI_API_KEY not set in environment",
      },
    ];
  }

  const results: ProbeMetric[] = [];
  const candidates =
    ASSISTANT_MODELS_CONFIG.gemini.candidateModels.primary.slice(0, 2);

  for (const model of candidates) {
    const adapter = new GeminiAdapter({ apiKey, defaultModel: model });
    let streaming = false;
    let ttftMs = 0;
    let nativeTools = false;
    let structuredJson = false;
    let notes = "OK";

    // 1. Test Streaming & TTFT
    const t0 = Date.now();
    try {
      const stream = adapter.streamChat(
        [
          {
            role: "user",
            content: "Reply with the word 'READY' and nothing else.",
          },
        ],
        [],
        { model, timeoutMs: 8000 },
      );
      for await (const chunk of stream) {
        if (chunk.type === "text-delta" && chunk.delta) {
          if (ttftMs === 0) ttftMs = Date.now() - t0;
          streaming = true;
          break;
        }
      }
    } catch (e: any) {
      notes = `Stream err: ${e?.message?.slice(0, 40)}`;
    }

    // 2. Test Native Tool Calling
    try {
      const completion = await adapter.complete(
        [
          {
            role: "user",
            content:
              "Check stock for 'Stainless Steel Bolts' using the lookup tool.",
          },
        ],
        [TEST_TOOL],
        { model, timeoutMs: 8000 },
      );
      if (
        completion.toolCalls &&
        completion.toolCalls.length > 0 &&
        completion.toolCalls[0]?.name === "lookup_item_balance"
      ) {
        nativeTools = true;
      }
    } catch (e: any) {
      notes += ` | Tool err: ${e?.message?.slice(0, 40)}`;
    }

    // 3. Test Structured JSON
    try {
      const jsonRes = await adapter.complete(
        [
          {
            role: "user",
            content:
              "Return a valid JSON object with key 'status' equal to 'ok'.",
          },
        ],
        [],
        { model, timeoutMs: 8000 },
      );
      const parsed = JSON.parse(
        jsonRes.text.replace(/```json|```/g, "").trim(),
      );
      if (parsed.status === "ok") structuredJson = true;
    } catch {
      // not strict json
    }

    results.push({
      provider: "Google Gemini",
      model,
      streaming,
      ttftMs,
      nativeTools,
      structuredJson,
      notes,
    });
  }

  return results;
}

async function probeNvidia(): Promise<ProbeMetric[]> {
  const apiKey = process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey) {
    return [
      {
        provider: "NVIDIA NIM",
        model: "all",
        streaming: false,
        ttftMs: 0,
        nativeTools: false,
        structuredJson: false,
        notes: "NVIDIA_API_KEY / NVIDIA_NIM_API_KEY not set",
      },
    ];
  }

  const results: ProbeMetric[] = [];
  const candidates =
    ASSISTANT_MODELS_CONFIG.nvidia.candidateModels.primary.slice(0, 2);

  for (const model of candidates) {
    const adapter = new OpenAiCompatibleAdapter({
      id: "nvidia",
      displayName: "NVIDIA NIM",
      tier: "free",
      apiKey,
      baseUrl: "https://integrate.api.nvidia.com/v1",
      defaultModel: model,
    });

    let streaming = false;
    let ttftMs = 0;
    let nativeTools = false;
    let structuredJson = false;
    let notes = "OK";

    const t0 = Date.now();
    try {
      const stream = adapter.streamChat(
        [{ role: "user", content: "Reply with 'READY'" }],
        [],
        { model, timeoutMs: 8000 },
      );
      for await (const chunk of stream) {
        if (chunk.type === "text-delta" && chunk.delta) {
          if (ttftMs === 0) ttftMs = Date.now() - t0;
          streaming = true;
          break;
        }
      }
    } catch (e: any) {
      notes = `Stream err: ${e?.message?.slice(0, 40)}`;
    }

    try {
      const completion = await adapter.complete(
        [
          {
            role: "user",
            content:
              "Check stock for 'Stainless Steel Bolts' using lookup_item_balance.",
          },
        ],
        [TEST_TOOL],
        { model, timeoutMs: 8000 },
      );
      if (
        completion.toolCalls &&
        completion.toolCalls.length > 0 &&
        completion.toolCalls[0]?.name === "lookup_item_balance"
      ) {
        nativeTools = true;
      }
    } catch (e: any) {
      notes += ` | Tool err: ${e?.message?.slice(0, 40)}`;
    }

    try {
      const jsonRes = await adapter.complete(
        [{ role: "user", content: 'Return JSON: {"status": "ok"}' }],
        [],
        { model, timeoutMs: 8000 },
      );
      const parsed = JSON.parse(
        jsonRes.text.replace(/```json|```/g, "").trim(),
      );
      if (parsed.status === "ok") structuredJson = true;
    } catch {}

    results.push({
      provider: "NVIDIA NIM",
      model,
      streaming,
      ttftMs,
      nativeTools,
      structuredJson,
      notes,
    });
  }

  return results;
}

async function main() {
  console.log(
    "=== Probing Assistant LLM Providers (NVIDIA NIM & Google Gemini) ===\n",
  );
  const geminiResults = await probeGemini();
  const nvidiaResults = await probeNvidia();

  const all = [...geminiResults, ...nvidiaResults];
  console.log(
    "| Provider | Candidate Model | Streaming | TTFT (ms) | Native Tools | JSON Mode | Notes |",
  );
  console.log("|:---|:---|:---:|:---:|:---:|:---:|:---|");
  for (const r of all) {
    console.log(
      `| ${r.provider} | \`${r.model}\` | ${r.streaming ? "YES" : "NO"} | ${r.ttftMs}ms | ${
        r.nativeTools ? "YES" : "NO"
      } | ${r.structuredJson ? "YES" : "NO"} | ${r.notes} |`,
    );
  }
}

main().catch(console.error);
