import { createSign } from "node:crypto";
import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiProviderAdapter,
  AiProviderCapabilities,
  AiStreamEvent,
  AiToolDefinition,
} from "../provider-types";
import {
  buildGeminiPayload,
  composeTimeoutSignal,
  parseGeminiCompletion,
  readGeminiSseStream,
} from "./gemini-wire";
import { toGenaiThinkingLevel } from "../thinking-level";
import {
  createHeaderSanitizingFetch,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";

export interface VertexAiAdapterConfig {
  projectId: string;
  location?: string;
  clientEmail: string;
  privateKey: string;
  defaultModel?: string;
  fastModel?: string;
  proModel?: string;
  candidateModels?: string[];
  fetchImpl?: typeof fetch;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Google Cloud Gemini Platform / Vertex AI adapter using Application Default
 * Credentials (ADC / Service Account RS256 OAuth2 Bearer) and Gemini 3.5 / 4 models.
 */
export class VertexAiAdapter implements AiProviderAdapter {
  readonly id = "vertex" as const;
  readonly displayName = "Google Cloud Gemini Platform (ADC)";
  readonly tier = "free" as const;

  private projectId: string;
  private location: string;
  private clientEmail: string;
  private privateKey: string;
  private defaultModel: string;
  private fastModel: string;
  private proModel: string;
  private candidateModels: string[];
  private candidateLocations: string[];
  private fetchImpl: typeof fetch;
  private cachedToken: { token: string; expiresAtMs: number } | null = null;
  private resolvedEndpointCache = new Map<
    string,
    { location: string; model: string }
  >();

  constructor(config: VertexAiAdapterConfig) {
    this.projectId = config.projectId.trim();
    this.location = (config.location || "global").trim();
    this.clientEmail = config.clientEmail.trim();
    this.privateKey = config.privateKey.replace(/\\n/g, "\n").trim();
    this.defaultModel = config.defaultModel ?? "gemini-4-hydrogen";
    this.fastModel = config.fastModel ?? "gemini-4-hydrogen";
    this.proModel = config.proModel ?? "gemini-4-hydrogen";
    this.candidateModels = Array.from(
      new Set(
        [
          this.defaultModel,
          ...(config.candidateModels ?? [
            "gemini-4-hydrogen",
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite",
          ]),
        ]
          .filter(Boolean)
          .filter((m) =>
            [
              "gemini-4-hydrogen",
              "gemini-3.8-flash",
              "gemini-3.5-flash-lite",
            ].includes(m.trim().toLowerCase()),
          ),
      ),
    );
    this.candidateLocations = Array.from(
      new Set(["global", this.location, "us-central1"].filter(Boolean)),
    );
    this.fetchImpl = createHeaderSanitizingFetch(config.fetchImpl);
  }

  getCapabilities(): AiProviderCapabilities {
    return {
      toolCalling: true,
      structuredOutput: true,
      vision: true,
      contextWindow: 1_000_000,
      rateLimitRpm: 60,
    };
  }

  private getModelsToTry(options?: AiChatOptions): string[] {
    if (options?.model) return [options.model];
    if (options?.role === "strong") {
      return Array.from(
        new Set([
          this.proModel,
          "gemini-2.5-flash",
          "gemini-2.0-flash-001",
          "gemini-2.0-flash-lite-001",
        ]),
      );
    }
    if (options?.role === "fast") {
      return Array.from(
        new Set([
          this.fastModel,
          "gemini-2.5-flash",
          "gemini-2.0-flash-001",
          "gemini-2.0-flash-lite-001",
        ]),
      );
    }
    return this.candidateModels;
  }

  private getLocationsAndModels(
    options?: AiChatOptions,
  ): Array<{ location: string; model: string }> {
    const models = this.getModelsToTry(options);
    const tierKey = options?.model
      ? `model:${options.model}`
      : `role:${options?.role ?? "default"}`;
    const cached = this.resolvedEndpointCache.get(tierKey);
    const pairs: Array<{ location: string; model: string }> = [];
    if (cached) {
      pairs.push(cached);
    }
    for (const loc of this.candidateLocations) {
      for (const m of models) {
        if (cached && cached.location === loc && cached.model === m) continue;
        pairs.push({ location: loc, model: m });
      }
    }
    return pairs;
  }

  private endpointFor(
    model: string,
    stream: boolean,
    locOverride?: string,
  ): string {
    const cleanModel = model.replace(/^models\//, "");
    const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    const loc = (locOverride ?? this.location) || "us-central1";
    const host =
      loc === "global"
        ? "aiplatform.googleapis.com"
        : `${loc}-aiplatform.googleapis.com`;
    return `https://${host}/v1/projects/${encodeURIComponent(this.projectId)}/locations/${encodeURIComponent(loc)}/publishers/google/models/${encodeURIComponent(cleanModel)}:${method}`;
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedToken &&
      this.cachedToken.expiresAtMs > now + 300_000
    ) {
      return this.cachedToken.token;
    }

    const iat = Math.floor(now / 1000);
    const exp = iat + 3600;
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64Url(
      JSON.stringify({
        iss: this.clientEmail,
        sub: this.clientEmail,
        aud: "https://oauth2.googleapis.com/token",
        scope: "https://www.googleapis.com/auth/cloud-platform",
        iat,
        exp,
      }),
    );
    const signingInput = `${header}.${claims}`;
    const signer = createSign("RSA-SHA256");
    signer.update(signingInput);
    signer.end();
    const signature = base64Url(signer.sign(this.privateKey));
    const assertion = `${signingInput}.${signature}`;

    const tokenRes = await this.fetchImpl(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => "");
      throw new Error(
        `Vertex OAuth HTTP ${tokenRes.status}: ${errText.slice(0, 160)}`,
      );
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenJson.access_token) {
      throw new Error("Vertex OAuth response did not include an access token.");
    }
    this.cachedToken = {
      token: tokenJson.access_token,
      expiresAtMs: now + (tokenJson.expires_in ?? 3600) * 1000,
    };
    return tokenJson.access_token;
  }

  private async requestWithLocationFallback(
    payload: unknown,
    stream: boolean,
    options?: AiChatOptions,
  ): Promise<{
    res: Response | null;
    model: string;
    lastStatus: number;
    lastErrText: string;
  }> {
    const pairs = this.getLocationsAndModels(options);
    const tierKey = options?.model
      ? `model:${options.model}`
      : `role:${options?.role ?? "default"}`;
    let accessToken = await this.getAccessToken();
    const totalBudgetMs = Math.min(options?.timeoutMs ?? 6_000, 6_000);
    const deadlineMs = Date.now() + totalBudgetMs;
    let lastStatus = 0;
    let lastErrText = "";

    for (const pair of pairs) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 500) {
        if (!lastStatus) {
          lastStatus = 504;
          lastErrText = "Vertex AI probe timeout budget exceeded";
        }
        break;
      }
      const url = this.endpointFor(pair.model, stream, pair.location);
      const isHydrogen = /\bgemini-4-hydrogen\b/i.test(pair.model);
      const effectivePayload = (() => {
        if (!isHydrogen || typeof payload !== "object" || payload === null) {
          return payload;
        }
        const clone = { ...(payload as Record<string, unknown>) };
        const rawGen = clone.generationConfig;
        if (rawGen && typeof rawGen === "object") {
          const gen = { ...(rawGen as Record<string, unknown>) };
          delete gen.temperature;
          delete gen.topP;
          delete gen.topK;
          delete gen.thinkingBudget;
          if (!gen.thinkingConfig) {
            gen.thinkingConfig = {
              thinkingLevel: toGenaiThinkingLevel(
                options?.role === "strong" ? "HIGH" : "MEDIUM",
              ),
            };
          }
          clone.generationConfig = gen;
        }
        return clone;
      })();
      const signal = composeTimeoutSignal({
        ...options,
        timeoutMs: Math.min(remainingMs, 4_000),
      });
      try {
        let candidateRes = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: sanitizeHttpHeaderValue(`Bearer ${accessToken}`),
          },
          body: JSON.stringify(effectivePayload),
          signal,
        });
        if (candidateRes.status === 401) {
          accessToken = await this.getAccessToken(true);
          candidateRes = await this.fetchImpl(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: sanitizeHttpHeaderValue(`Bearer ${accessToken}`),
            },
            body: JSON.stringify(effectivePayload),
            signal,
          });
        }
        if (candidateRes.ok && (!stream || candidateRes.body)) {
          this.resolvedEndpointCache.set(tierKey, pair);
          return {
            res: candidateRes,
            model: pair.model,
            lastStatus: 200,
            lastErrText: "",
          };
        }
        lastStatus = candidateRes.status;
        lastErrText = await candidateRes.text().catch(() => "");
        if (lastStatus === 404) {
          // Clear stale cached location/model pair if it started returning 404
          const cached = this.resolvedEndpointCache.get(tierKey);
          if (
            cached &&
            cached.location === pair.location &&
            cached.model === pair.model
          ) {
            this.resolvedEndpointCache.delete(tierKey);
          }
          continue;
        }
        if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) {
          break;
        }
      } catch (err) {
        lastStatus = 0;
        lastErrText = err instanceof Error ? err.message : "Network error";
      }
    }

    return {
      res: null,
      model: pairs[0]?.model ?? this.defaultModel,
      lastStatus,
      lastErrText,
    };
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const payload = buildGeminiPayload(messages, tools, options);
    let outcome: Awaited<
      ReturnType<VertexAiAdapter["requestWithLocationFallback"]>
    >;
    try {
      outcome = await this.requestWithLocationFallback(payload, true, options);
    } catch (err) {
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Vertex OAuth failed",
        code: "401",
      };
      return;
    }

    if (!outcome.res || !outcome.res.body) {
      yield {
        type: "error",
        error: `Vertex AI HTTP ${outcome.lastStatus}: ${outcome.lastErrText.slice(0, 200)}`,
        code: String(outcome.lastStatus),
      };
      return;
    }

    yield* readGeminiSseStream(outcome.res.body);
  }

  async complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const payload = buildGeminiPayload(messages, tools ?? [], options);
    const outcome = await this.requestWithLocationFallback(
      payload,
      false,
      options,
    );

    if (!outcome.res || !outcome.res.ok) {
      throw new Error(
        `Vertex AI HTTP ${outcome.lastStatus}: ${outcome.lastErrText.slice(0, 200)}`,
      );
    }

    const data = (await outcome.res.json()) as Parameters<
      typeof parseGeminiCompletion
    >[0];
    return parseGeminiCompletion(data, outcome.model, "vertex");
  }
}
