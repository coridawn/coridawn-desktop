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
 * Google Cloud Vertex AI adapter ("Agent Platform API") using service-account
 * RS256 OAuth2 Bearer authentication and Gemini 2.5 Flash / Pro models.
 */
export class VertexAiAdapter implements AiProviderAdapter {
  readonly id = "vertex" as const;
  readonly displayName = "Google Cloud Vertex AI";
  readonly tier = "free" as const;

  private projectId: string;
  private location: string;
  private clientEmail: string;
  private privateKey: string;
  private defaultModel: string;
  private fastModel: string;
  private proModel: string;
  private candidateModels: string[];
  private fetchImpl: typeof fetch;
  private cachedToken: { token: string; expiresAtMs: number } | null = null;

  constructor(config: VertexAiAdapterConfig) {
    this.projectId = config.projectId.trim();
    this.location = (config.location || "us-central1").trim();
    this.clientEmail = config.clientEmail.trim();
    this.privateKey = config.privateKey.replace(/\\n/g, "\n").trim();
    this.defaultModel = config.defaultModel ?? "gemini-2.5-flash";
    this.fastModel = config.fastModel ?? "gemini-2.5-flash";
    this.proModel = config.proModel ?? "gemini-2.5-pro";
    this.candidateModels = Array.from(
      new Set(
        [
          this.defaultModel,
          ...(config.candidateModels ?? ["gemini-2.5-flash", "gemini-2.5-pro"]),
        ].filter(Boolean),
      ),
    );
    this.fetchImpl = config.fetchImpl ?? fetch;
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
      // Allow explicit strong/pro requests to include gemini-2.5-pro after fast default unless pro is requested first
      return Array.from(new Set([this.defaultModel, this.proModel, "gemini-2.5-flash"]));
    }
    if (options?.role === "fast") {
      return Array.from(new Set([this.fastModel, "gemini-2.5-flash"]));
    }
    return this.candidateModels;
  }

  private endpointFor(model: string, stream: boolean): string {
    const cleanModel = model.replace(/^models\//, "");
    const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    const loc = this.location || "us-central1";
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

    const tokenRes = await this.fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => "");
      throw new Error(`Vertex OAuth HTTP ${tokenRes.status}: ${errText.slice(0, 160)}`);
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

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const models = this.getModelsToTry(options);
    const payload = buildGeminiPayload(messages, tools, options);
    let accessToken: string;
    try {
      accessToken = await this.getAccessToken();
    } catch (err) {
      yield {
        type: "error",
        error: err instanceof Error ? err.message : "Vertex OAuth failed",
        code: "401",
      };
      return;
    }

    let res: Response | null = null;
    let lastStatus = 0;
    let lastErrText = "";

    for (const model of models) {
      const url = this.endpointFor(model, true);
      const signal = composeTimeoutSignal(options);
      try {
        let candidateRes = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
          signal,
        });
        if (candidateRes.status === 401) {
          accessToken = await this.getAccessToken(true);
          candidateRes = await this.fetchImpl(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(payload),
            signal,
          });
        }
        if (candidateRes.ok && candidateRes.body) {
          res = candidateRes;
          break;
        }
        lastStatus = candidateRes.status;
        lastErrText = await candidateRes.text().catch(() => "");
        if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) {
          break;
        }
      } catch (err) {
        lastStatus = 0;
        lastErrText = err instanceof Error ? err.message : "Network error";
      }
    }

    if (!res || !res.body) {
      yield {
        type: "error",
        error: `Vertex AI HTTP ${lastStatus}: ${lastErrText.slice(0, 200)}`,
        code: String(lastStatus),
      };
      return;
    }

    yield* readGeminiSseStream(res.body);
  }

  async complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const models = this.getModelsToTry(options);
    const payload = buildGeminiPayload(messages, tools ?? [], options);
    let accessToken = await this.getAccessToken();
    let res: Response | null = null;
    let model = models[0] ?? this.defaultModel;
    let lastStatus = 0;
    let lastErrText = "";

    for (const candidateModel of models) {
      const url = this.endpointFor(candidateModel, false);
      const signal = composeTimeoutSignal(options);
      let candidateRes = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
        signal,
      });
      if (candidateRes.status === 401) {
        accessToken = await this.getAccessToken(true);
        candidateRes = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
          signal,
        });
      }
      if (candidateRes.ok) {
        res = candidateRes;
        model = candidateModel;
        break;
      }
      lastStatus = candidateRes.status;
      lastErrText = await candidateRes.text().catch(() => "");
      if (lastStatus === 401 || lastStatus === 402 || lastStatus === 403) {
        break;
      }
    }

    if (!res || !res.ok) {
      throw new Error(`Vertex AI HTTP ${lastStatus}: ${lastErrText.slice(0, 200)}`);
    }

    const data = (await res.json()) as Parameters<typeof parseGeminiCompletion>[0];
    return parseGeminiCompletion(data, model, "vertex");
  }
}
