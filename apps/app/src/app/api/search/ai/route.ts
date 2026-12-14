import { NextResponse } from "next/server";
import {
  assertAllowedModel,
  getScoutModelConfig,
  getMaxOutputTokensForWorkload,
  isGeminiHydrogenModel,
  normalizeGenaiThinkingLevel,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "@coridawn/ai/server";
import { z } from "zod";
import { getCompactManifestForAi } from "@/config/nav-manifest";
import {
  validateAiSearchResponse,
  type AiRouteResponse,
} from "@/lib/search/ai-validator";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const requestSchema = z.object({
  query: z.string().trim().min(2).max(200),
  pathname: z.string().max(120).optional(),
  hideAdvanced: z.boolean().optional(),
  financialYear: z.string().max(32).optional(),
  stateCode: z.string().max(8).optional(),
});

// 60s per-user query cache
const CACHE_TTL_MS = 60_000;
const queryCache = new Map<
  string,
  { expiresAt: number; data: AiRouteResponse }
>();

// Per-user rate limit: 20 requests per minute
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(userId) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  return true;
}

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 401 });
  }

  if (!checkRateLimit(gate.scope.userId)) {
    return NextResponse.json(
      { intent: "none", targetIds: [], rateLimited: true },
      { status: 429 },
    );
  }

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const cacheKey = `${gate.scope.userId}:${body.hideAdvanced ? "1" : "0"}:${body.query.toLowerCase()}`;
  const cached = queryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  const apiKeyRes = sanitizeApiKey(
    process.env.NVIDIA_API_KEY,
    "NVIDIA_API_KEY",
  );
  const geminiKeyRes = sanitizeApiKey(
    process.env.GEMINI_API_KEY,
    "GEMINI_API_KEY",
  );
  const apiKey = apiKeyRes.value;
  const geminiKey = geminiKeyRes.value;
  if (!apiKey && !geminiKey) {
    return NextResponse.json({
      intent: "none",
      targetIds: [],
      fallback: true,
      ...(apiKeyRes.warning ? { warning: apiKeyRes.warning } : {}),
    });
  }

  const manifest = getCompactManifestForAi(Boolean(body.hideAdvanced));
  const allowedIds = new Set(manifest.map((m) => m.id));
  const searchMaxTokens = getMaxOutputTokensForWorkload("search");
  const model =
    (process.env.NVIDIA_NIM_FAST_MODEL ?? "").trim() ||
    (process.env.NVIDIA_CHAT_MODEL ?? "").trim() ||
    "openai/gpt-oss-20b";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    let content = "";
    if (geminiKey) {
      const cfg = getScoutModelConfig();
      const gemModel = assertAllowedModel(
        cfg.liteModel || cfg.fastModel || "gemini-3.5-flash-lite",
      );
      const isHydrogen = isGeminiHydrogenModel(gemModel);
      const thinkingConfig = {
        thinkingLevel: normalizeGenaiThinkingLevel(gemModel, "MINIMAL"),
      };
      const generationConfig = isHydrogen
        ? {
            maxOutputTokens: searchMaxTokens,
            responseMimeType: "application/json",
            thinkingConfig,
          }
        : {
            temperature: 0,
            maxOutputTokens: searchMaxTokens,
            responseMimeType: "application/json",
            thinkingConfig,
          };
      const gemRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(gemModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'You are Coridawn command search router. Return STRICT JSON only: {"intent":"navigate"|"action"|"answer"|"none","targetIds":["..."],"answer":"optional short hint"}. Every targetId MUST exist verbatim in the provided manifest. Never invent URLs or IDs. For questions asking for accounting numbers or GST calculations, set intent="answer".',
                },
              ],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: JSON.stringify({
                      query: body.query,
                      currentRoute: body.pathname ?? "/",
                      financialYear: body.financialYear ?? "FY 2026-27",
                      stateCode: body.stateCode ?? null,
                      manifest,
                    }),
                  },
                ],
              },
            ],
            generationConfig,
          }),
        },
      );
      if (gemRes.ok) {
        const gemJson = (await gemRes.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        content = gemJson.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }
    }

    if (!content && apiKey) {
      const res = await fetch(
        "https://integrate.api.nvidia.com/v1/chat/completions",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: sanitizeHttpHeaderValue(`Bearer ${apiKey}`),
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: searchMaxTokens,
            messages: [
              {
                role: "system",
                content:
                  'You are Coridawn command search router. Return STRICT JSON only: {"intent":"navigate"|"action"|"answer"|"none","targetIds":["..."],"answer":"optional short hint"}. Every targetId MUST exist verbatim in the provided manifest. Never invent URLs or IDs. For questions asking for accounting numbers or GST calculations, set intent="answer".',
              },
              {
                role: "user",
                content: JSON.stringify({
                  query: body.query,
                  currentRoute: body.pathname ?? "/",
                  financialYear: body.financialYear ?? "FY 2026-27",
                  stateCode: body.stateCode ?? null,
                  manifest,
                }),
              },
            ],
          }),
        },
      );

      if (!res.ok) {
        return NextResponse.json({
          intent: "none",
          targetIds: [],
          fallback: true,
        });
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      content = json.choices?.[0]?.message?.content ?? "";
    }

    if (!content) {
      return NextResponse.json({
        intent: "none",
        targetIds: [],
        fallback: true,
      });
    }
    const validated = validateAiSearchResponse(content, allowedIds);

    queryCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: validated,
    });

    return NextResponse.json(validated);
  } catch {
    return NextResponse.json({ intent: "none", targetIds: [], fallback: true });
  } finally {
    clearTimeout(timer);
  }
}
