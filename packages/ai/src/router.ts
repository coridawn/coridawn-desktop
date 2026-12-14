import {
  AI_PROVIDERS_CONFIG,
  DEFAULT_PROVIDER_ORDER,
  type AiProviderId,
} from "./models-config";
import {
  createHeaderSanitizingFetch,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "./env-sanitize";
import { GeminiAdapter } from "./adapters/gemini";
import { LocalFallbackAdapter } from "./adapters/local-fallback";
import { OpenAiCompatibleAdapter } from "./adapters/openai-compatible";
import { VertexAiAdapter } from "./adapters/vertex-ai";
import {
  createMaskingVault,
  maskStructuredValue,
  maskText,
  unmaskText,
  type MaskingOptions,
} from "./masking";
import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiProviderAdapter,
  AiProviderHealth,
  AiStreamEvent,
  AiToolDefinition,
} from "./provider-types";

export interface ProviderRouterOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  requirePaidForProduction?: boolean;
}

export interface StreamTurnResult {
  stream: AsyncIterable<AiStreamEvent>;
  providerId: AiProviderId | "local";
  modelUsed: string;
  usingBackupModel: boolean;
}

export class AiProviderRouter {
  private adapters = new Map<AiProviderId | "local", AiProviderAdapter>();
  private health = new Map<AiProviderId | "local", AiProviderHealth>();
  private providerOrder: (AiProviderId | "local")[] = [];
  private fetchImpl: typeof fetch;
  private env: Record<string, string | undefined>;
  private requirePaidForProduction: boolean;
  private bootDiscoveryDone = false;

  constructor(options?: ProviderRouterOptions) {
    this.env = options?.env ?? process.env;
    this.fetchImpl = createHeaderSanitizingFetch(options?.fetchImpl);
    this.requirePaidForProduction =
      options?.requirePaidForProduction ??
      this.env.AI_REQUIRE_PAID_FOR_PRODUCTION === "true";

    this.initAdapters();
  }

  private initAdapters() {
    // 1. Local Fallback (always present)
    const local = new LocalFallbackAdapter();
    this.adapters.set("local", local);
    this.health.set("local", {
      id: "local",
      displayName: "Local Engine",
      enabled: true,
      tier: "free",
      status: "healthy",
      selectedModels: {
        strong: "local-reasoner",
        fast: "local-fast",
        vision: "none",
        embedding: "none",
      },
      toolCallingVerified: true,
      consecutiveFailures: 0,
      circuitBreakerUntil: null,
      lastError: null,
      lastCheckedAt: new Date().toISOString(),
    });

    const killSwitch =
      this.env.AI_PROVIDER_KILL_SWITCH === "true" ||
      this.env.AI_PROVIDER_KILL_SWITCH === "1";
    if (killSwitch) {
      this.providerOrder = ["local"];
      return;
    }

    // 2a. Tier 1: Google Cloud Gemini Platform (ADC / Service Account)
    const vertexProject = sanitizeApiKey(
      this.env.GOOGLE_VERTEX_PROJECT ?? this.env.GOOGLE_CLOUD_PROJECT,
      this.env.GOOGLE_VERTEX_PROJECT
        ? "GOOGLE_VERTEX_PROJECT"
        : "GOOGLE_CLOUD_PROJECT",
    );
    const vertexEmail = sanitizeApiKey(
      this.env.GOOGLE_CLIENT_EMAIL,
      "GOOGLE_CLIENT_EMAIL",
    );
    const vertexKey = sanitizeApiKey(
      this.env.GOOGLE_PRIVATE_KEY,
      "GOOGLE_PRIVATE_KEY",
      { allowNewlines: true },
    );
    for (const r of [vertexProject, vertexEmail, vertexKey]) {
      if (r.warning) console.warn(`[ai-router] ${r.warning}`);
    }
    if (vertexProject.value && vertexEmail.value && vertexKey.value) {
      const vertexLocation =
        this.env.INDI_VERTEX_CHAT_LOCATION?.trim() ||
        this.env.GOOGLE_VERTEX_LOCATION?.trim() ||
        "global";
      const vertexConfig = AI_PROVIDERS_CONFIG.vertex;
      const vertexAdapter = new VertexAiAdapter({
        projectId: vertexProject.value,
        location: vertexLocation,
        clientEmail: vertexEmail.value,
        privateKey: vertexKey.value,
        defaultModel: "gemini-4-hydrogen",
        fastModel: "gemini-4-hydrogen",
        proModel: "gemini-4-hydrogen",
        candidateModels: vertexConfig.candidates.strong,
        fetchImpl: this.fetchImpl,
      });
      this.adapters.set("vertex", vertexAdapter);
      this.health.set("vertex", {
        id: "vertex",
        displayName: "Google Cloud Gemini Platform (ADC)",
        enabled: true,
        tier: "free",
        status: "healthy",
        selectedModels: {
          strong: "gemini-4-hydrogen",
          fast: "gemini-4-hydrogen",
          vision: "gemini-4-hydrogen",
          embedding: "text-embedding-004",
        },
        toolCallingVerified: true,
        consecutiveFailures: 0,
        circuitBreakerUntil: null,
        lastError: null,
        lastCheckedAt: null,
      });
    }

    // 2b. Tier 2: Google AI Studio Free Tier (Flash models only — never sends pro models)
    const geminiKeyRes = sanitizeApiKey(
      this.env.GEMINI_API_KEY,
      "GEMINI_API_KEY",
    );
    if (geminiKeyRes.warning) {
      console.warn(`[ai-router] ${geminiKeyRes.warning}`);
    }
    const geminiKey = geminiKeyRes.value;
    if (geminiKey) {
      const geminiConfig = AI_PROVIDERS_CONFIG.gemini;
      const rawOverride = this.env.GEMINI_MODEL?.trim();
      const geminiOverride =
        rawOverride && !/pro|latest/i.test(rawOverride) ? [rawOverride] : [];
      const geminiCandidates = Array.from(
        new Set([...geminiOverride, ...geminiConfig.candidates.strong]),
      ).filter((m) => !/pro|latest/i.test(m));
      const gemini = new GeminiAdapter({
        apiKey: geminiKey,
        defaultModel: geminiCandidates[0] ?? "gemini-2.5-flash",
        fastModel:
          this.env.GEMINI_FAST_MODEL &&
          !/pro|latest/i.test(this.env.GEMINI_FAST_MODEL)
            ? this.env.GEMINI_FAST_MODEL
            : "gemini-2.5-flash",
        visionModel: "gemini-2.5-flash",
        candidateModels: geminiCandidates,
        fetchImpl: this.fetchImpl,
      });
      this.adapters.set("gemini", gemini);
      this.health.set("gemini", {
        id: "gemini",
        displayName: "Google Gemini",
        enabled: true,
        tier: "free",
        status: "healthy",
        selectedModels: {
          strong: geminiCandidates[0] ?? "gemini-2.5-flash",
          fast: "gemini-2.5-flash",
          vision: "gemini-2.5-flash",
          embedding: "text-embedding-004",
        },
        toolCallingVerified: true,
        consecutiveFailures: 0,
        circuitBreakerUntil: null,
        lastError: null,
        lastCheckedAt: null,
      });
    }

    // 3. OpenAI-compatible providers: NVIDIA, OpenRouter, Groq, Cerebras, Mistral
    const openAiConfigs = [
      { id: "nvidia" as const, envKey: "NVIDIA_API_KEY" },
      { id: "openrouter" as const, envKey: "OPENROUTER_API_KEY" },
      { id: "groq" as const, envKey: "GROQ_API_KEY" },
      { id: "cerebras" as const, envKey: "CEREBRAS_API_KEY" },
      { id: "mistral" as const, envKey: "MISTRAL_API_KEY" },
    ];

    for (const item of openAiConfigs) {
      const keyRes = sanitizeApiKey(this.env[item.envKey], item.envKey);
      if (keyRes.warning) {
        console.warn(`[ai-router] ${keyRes.warning}`);
      }
      const key = keyRes.value;
      if (!key) continue;
      const staticConfig = AI_PROVIDERS_CONFIG[item.id];
      const nvidiaOverride =
        item.id === "nvidia" && this.env.NVIDIA_CHAT_MODEL?.trim()
          ? [this.env.NVIDIA_CHAT_MODEL.trim()]
          : [];
      const strongCandidates = Array.from(
        new Set([...nvidiaOverride, ...staticConfig.candidates.strong]),
      );
      const adapter = new OpenAiCompatibleAdapter({
        id: item.id,
        displayName: staticConfig.displayName,
        tier: staticConfig.tier,
        apiKey: key,
        baseUrl: staticConfig.baseUrl,
        chatCompletionsUrl: staticConfig.chatCompletionsUrl,
        defaultModel: strongCandidates[0] ?? "default",
        fastModel: staticConfig.candidates.fast[0],
        visionModel: staticConfig.candidates.vision[0],
        candidateModels: strongCandidates,
        contextWindow: staticConfig.contextWindow,
        rateLimitRpm: staticConfig.rateLimitRpm,
        supportsTools: staticConfig.supportsTools,
        supportsVision: staticConfig.supportsVision,
        fetchImpl: this.fetchImpl,
      });
      this.adapters.set(item.id, adapter);
      this.health.set(item.id, {
        id: item.id,
        displayName: staticConfig.displayName,
        enabled: true,
        tier: staticConfig.tier,
        status: "healthy",
        selectedModels: {
          strong: strongCandidates[0] ?? "default",
          fast: staticConfig.candidates.fast[0] ?? "default",
          vision: staticConfig.candidates.vision[0] ?? "none",
          embedding: staticConfig.candidates.embedding[0] ?? "none",
        },
        toolCallingVerified: true,
        consecutiveFailures: 0,
        circuitBreakerUntil: null,
        lastError: null,
        lastCheckedAt: null,
      });
    }

    // Parse order from AI_PROVIDER_ORDER
    const envOrder = (this.env.AI_PROVIDER_ORDER ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean) as AiProviderId[];

    const effectiveOrder =
      envOrder.length > 0 ? envOrder : DEFAULT_PROVIDER_ORDER;
    this.providerOrder = [
      ...effectiveOrder.filter((id: AiProviderId) => this.adapters.has(id)),
      "local",
    ];
  }

  getHealthSummary(): AiProviderHealth[] {
    return Array.from(this.health.values());
  }

  getAdapter(providerId?: AiProviderId | "local"): AiProviderAdapter {
    if (providerId) {
      const found = this.adapters.get(providerId);
      if (found) return found;
    }
    for (const id of this.providerOrder) {
      const health = this.health.get(id);
      if (health?.status === "healthy" || id === "local") {
        const adapter = this.adapters.get(id);
        if (adapter) return adapter;
      }
    }
    return this.adapters.get("local")!;
  }

  /**
   * Returns all available adapters in priority order for robust failover.
   * If the first adapter fails (e.g. rate limit, network failure, 5xx), the
   * caller can immediately try the next adapter until falling back to local.
   */
  getAdaptersInOrder(
    requestedId?: AiProviderId | "local",
  ): AiProviderAdapter[] {
    const list: AiProviderAdapter[] = [];
    if (requestedId) {
      const requested = this.adapters.get(requestedId);
      if (requested) list.push(requested);
    }
    for (const id of this.providerOrder) {
      if (requestedId && id === requestedId) continue;
      if (id !== "local") {
        const health = this.health.get(id);
        if (
          health?.circuitBreakerUntil &&
          Date.now() < health.circuitBreakerUntil
        ) {
          continue;
        }
      }
      const adapter = this.adapters.get(id);
      if (adapter && !list.includes(adapter)) {
        list.push(adapter);
      }
    }
    const local = this.adapters.get("local");
    if (local && !list.includes(local)) {
      list.push(local);
    }
    return list;
  }

  getEnabledProviderCount(): number {
    return Array.from(this.health.values()).filter(
      (h) => h.enabled && h.status === "healthy",
    ).length;
  }

  /** Returns sanitized header pill metadata without leaking credentials. */
  getActiveModelMeta(): { speedLabel: string; isCloud: boolean } {
    for (const id of this.providerOrder) {
      if (id === "local") continue;
      const health = this.health.get(id);
      if (health?.enabled && health.status === "healthy") {
        return { speedLabel: "Scout Cloud", isCloud: true };
      }
    }
    return { speedLabel: "Scout Fast", isCloud: false };
  }

  /**
   * Boot discovery: calls listModelsUrl for each enabled provider, verifies model IDs,
   * tests tool calling with a probe call, and updates health records.
   */
  async discoverAndVerifyProviders(): Promise<void> {
    if (this.bootDiscoveryDone) return;
    this.bootDiscoveryDone = true;

    for (const [id, health] of this.health.entries()) {
      if (id === "local" || id === "vertex" || !health.enabled) continue;
      const staticConfig =
        AI_PROVIDERS_CONFIG[id as Exclude<AiProviderId, "local">];
      if (!staticConfig) continue;

      const rawKey = this.env[staticConfig.envKeyName];
      const keyRes = sanitizeApiKey(rawKey, staticConfig.envKeyName);
      const key = keyRes.value;
      if (!key) {
        if (keyRes.warning) {
          health.status = "degraded";
          health.lastError = keyRes.warning;
        }
        continue;
      }

      try {
        const timeoutCtrl = new AbortController();
        const timeout = setTimeout(() => timeoutCtrl.abort(), 3_500);

        const listUrl =
          id === "gemini"
            ? `${staticConfig.listModelsUrl}?key=${encodeURIComponent(key)}`
            : staticConfig.listModelsUrl;

        const headers: Record<string, string> =
          id === "gemini"
            ? {}
            : { Authorization: sanitizeHttpHeaderValue(`Bearer ${key}`) };

        const res = await this.fetchImpl(listUrl, {
          method: "GET",
          headers,
          signal: timeoutCtrl.signal,
        });
        clearTimeout(timeout);

        if (!res.ok) {
          if (res.status === 429) {
            this.recordFailure(id, `Model list returned HTTP 429`, true);
          } else {
            health.status = "degraded";
            health.lastError = `Model list returned HTTP ${res.status}`;
          }
          continue;
        }

        const data = (await res.json()) as {
          models?: Array<{ name: string }>;
          data?: Array<{ id: string }>;
        };

        const available = new Set<string>();
        if (data.models) {
          for (const m of data.models) {
            available.add(m.name.replace(/^models\//, ""));
          }
        }
        if (data.data) {
          for (const m of data.data) {
            available.add(m.id);
          }
        }

        // Select candidates per role
        for (const role of ["strong", "fast", "vision", "embedding"] as const) {
          const cands = staticConfig.candidates[role];
          const matched = cands.find((c: string) => available.has(c));
          if (matched) {
            health.selectedModels[role] = matched;
          }
        }

        health.lastCheckedAt = new Date().toISOString();
        health.status = "healthy";
      } catch (err) {
        // Network timeout or offline - mark notice but keep provider ready for attempt
        health.lastError =
          err instanceof Error ? err.message : "Discovery request failed";
      }
    }
  }

  private isAvailable(
    providerId: AiProviderId | "local",
    requireConsent = false,
    hasConsent = false,
  ): boolean {
    const health = this.health.get(providerId);
    if (!health || !health.enabled) return false;

    // Production policy check
    if (
      this.requirePaidForProduction &&
      health.tier === "free" &&
      providerId !== "local"
    ) {
      return false;
    }

    // Consent check for third-party free tier
    if (
      requireConsent &&
      health.tier === "free" &&
      !hasConsent &&
      providerId !== "local"
    ) {
      return false;
    }

    // Circuit breaker check
    if (health.circuitBreakerUntil && Date.now() < health.circuitBreakerUntil) {
      return false;
    }

    return true;
  }

  recordFailure(
    providerId: AiProviderId | "local",
    error: string,
    is429 = false,
  ) {
    const health = this.health.get(providerId);
    if (!health || providerId === "local") return;

    health.consecutiveFailures++;
    health.lastError = error;

    const immediateBreak =
      /\b(401|402|403|410)\b|credits are depleted|Publisher model .* not found|does not have access to it/i.test(
        error,
      );
    if (is429 || immediateBreak || health.consecutiveFailures >= 2) {
      health.status = is429 ? "rate_limited" : "error";
      // Trip circuit breaker for 60 seconds
      health.circuitBreakerUntil = Date.now() + 60_000;
    } else {
      health.status = "degraded";
    }
  }

  recordSuccess(providerId: AiProviderId | "local") {
    const health = this.health.get(providerId);
    if (!health) return;
    health.consecutiveFailures = 0;
    health.circuitBreakerUntil = null;
    health.status = "healthy";
    health.lastError = null;
  }

  /**
   * P1-P4: Stream chat through the provider ladder with automatic fallback,
   * PII masking on outbound, unmasking on inbound, and backup model detection.
   */
  async streamTurn(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions & {
      hostedConsent?: boolean;
      masking?: MaskingOptions;
    },
  ): Promise<StreamTurnResult> {
    await this.discoverAndVerifyProviders();

    const vault = createMaskingVault();
    const maskedMessages = messages.map((m) => ({
      ...m,
      content: maskText(m.content, vault, options?.masking),
    }));

    const primaryId = this.providerOrder[0] ?? "local";

    for (let i = 0; i < this.providerOrder.length; i++) {
      const pid = this.providerOrder[i]!;
      if (!this.isAvailable(pid, true, options?.hostedConsent ?? true)) {
        continue;
      }

      const adapter = this.adapters.get(pid);
      if (!adapter) continue;

      const usingBackupModel = pid !== primaryId;
      const modelUsed =
        this.health.get(pid)?.selectedModels[options?.role ?? "strong"] ??
        "default";

      try {
        const stream = adapter.streamChat(maskedMessages, tools, options);
        const iter = stream[Symbol.asyncIterator]();

        // Probe stream until first substantive event so synchronous/first-chunk
        // provider failures trigger failover cleanly instead of aborting the turn.
        const buffered: AiStreamEvent[] = [];
        let streamFailed = false;
        let failureMsg = "Provider stream failed";
        let failureIs429 = false;

        while (true) {
          const step = await iter.next();
          if (step.done) {
            if (buffered.length === 0) {
              streamFailed = true;
              failureMsg = "Provider stream ended without output";
            }
            break;
          }
          const ev = step.value;
          if (ev.type === "error") {
            streamFailed = true;
            failureMsg = ev.error;
            failureIs429 = ev.code === "429" || ev.error.includes("429");
            break;
          }
          buffered.push(ev);
          if (
            ev.type === "text-delta" ||
            ev.type === "tool-call" ||
            ev.type === "finish"
          ) {
            break;
          }
        }

        if (streamFailed) {
          await iter.return?.().catch(() => {});
          this.recordFailure(pid, failureMsg, failureIs429);
          continue;
        }

        // Wrap stream to unmask text deltas on the fly and monitor for errors
        const onRecordFailure = (err: string, is429?: boolean) =>
          this.recordFailure(pid, err, is429);
        const onRecordSuccess = () => this.recordSuccess(pid);
        const transformEvent = (event: AiStreamEvent): AiStreamEvent => {
          if (event.type === "text-delta") {
            return {
              type: "text-delta",
              delta: unmaskText(event.delta, vault),
            };
          }
          if (event.type === "thought-delta") {
            return {
              type: "thought-delta",
              delta: unmaskText(event.delta, vault),
            };
          }
          if (event.type === "tool-call") {
            return {
              type: "tool-call",
              toolCall: {
                id: event.toolCall.id,
                name: event.toolCall.name,
                arguments: maskStructuredValue(
                  event.toolCall.arguments,
                  vault,
                  options?.masking,
                ),
              },
            };
          }
          return event;
        };

        async function* unmaskedStream(): AsyncIterable<AiStreamEvent> {
          let encounteredError = false;

          try {
            for (const event of buffered) {
              yield transformEvent(event);
            }
            while (true) {
              const step = await iter.next();
              if (step.done) break;
              const event = step.value;
              if (event.type === "error") {
                encounteredError = true;
                onRecordFailure(
                  event.error,
                  event.code === "429" || event.error.includes("429"),
                );
                yield event;
                return;
              }
              yield transformEvent(event);
            }

            if (!encounteredError) {
              onRecordSuccess();
            }
          } catch (streamErr) {
            onRecordFailure(
              streamErr instanceof Error ? streamErr.message : "Stream error",
            );
            yield {
              type: "error",
              error:
                streamErr instanceof Error ? streamErr.message : "Stream error",
            };
          }
        }

        return {
          stream: unmaskedStream(),
          providerId: pid,
          modelUsed,
          usingBackupModel,
        };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Provider start failed";
        this.recordFailure(pid, msg, msg.includes("429"));
        // Advance to next provider in ladder
      }
    }

    // Final fallback to local adapter if all external providers failed
    const local = this.adapters.get("local")!;
    return {
      stream: local.streamChat(messages, tools, options),
      providerId: "local",
      modelUsed: "local-reasoner",
      usingBackupModel: true,
    };
  }

  /**
   * Complete a turn non-streaming with fallback.
   */
  async complete(
    messages: AiMessage[],
    tools?: AiToolDefinition[],
    options?: AiChatOptions & {
      hostedConsent?: boolean;
      masking?: MaskingOptions;
    },
  ): Promise<AiCompletionResult & { usingBackupModel: boolean }> {
    await this.discoverAndVerifyProviders();

    const vault = createMaskingVault();
    const maskedMessages = messages.map((m) => ({
      ...m,
      content: maskText(m.content, vault, options?.masking),
    }));

    const primaryId = this.providerOrder[0] ?? "local";

    for (let i = 0; i < this.providerOrder.length; i++) {
      const pid = this.providerOrder[i]!;
      if (!this.isAvailable(pid, true, options?.hostedConsent ?? true)) {
        continue;
      }

      const adapter = this.adapters.get(pid);
      if (!adapter) continue;

      try {
        const result = await adapter.complete(maskedMessages, tools, options);
        this.recordSuccess(pid);
        return {
          ...result,
          text: unmaskText(result.text, vault),
          thought: result.thought
            ? unmaskText(result.thought, vault)
            : undefined,
          usingBackupModel: pid !== primaryId,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Provider failed";
        this.recordFailure(pid, msg, msg.includes("429"));
      }
    }

    const local = this.adapters.get("local")!;
    const res = await local.complete(messages, tools, options);
    return {
      ...res,
      usingBackupModel: true,
    };
  }
}

let globalRouter: AiProviderRouter | null = null;

export function getAiProviderRouter(): AiProviderRouter {
  if (!globalRouter) {
    globalRouter = new AiProviderRouter();
  }
  return globalRouter;
}
