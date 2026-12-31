import { embed, streamText, type EmbeddingModel, type LanguageModel } from "ai";
import {
  assertValidAiEnvKeys,
  createHeaderSanitizingFetch,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import { getProviderEnvFingerprint, isCircuitOpen } from "./circuit-breaker";
import { redactSensitiveForLogs } from "./redaction";
import {
  normalizeThinkingLevel,
  type AiSdkThinkingLevel,
  type ScoutThinkingLevel,
} from "../thinking-level";

export type { ScoutThinkingLevel };

// Node-only dependencies are lazy-loaded so this module can be imported by
// Client Components in the browser without bundling `google-auth-library`,
// `node:crypto`, `node:net`, etc. The dynamic imports only execute when the
// provider factory functions are actually called at runtime (server-side).
let cryptoModule: Promise<typeof import("node:crypto")> | null = null;
function getCrypto() {
  if (!cryptoModule) cryptoModule = import("node:crypto");
  return cryptoModule;
}

let googleVertexModule: Promise<typeof import("@ai-sdk/google-vertex")> | null =
  null;
function getGoogleVertex() {
  if (!googleVertexModule) googleVertexModule = import("@ai-sdk/google-vertex");
  return googleVertexModule;
}

let openaiCompatibleModule: Promise<
  typeof import("@ai-sdk/openai-compatible")
> | null = null;
function getOpenAICompatible() {
  if (!openaiCompatibleModule)
    openaiCompatibleModule = import("@ai-sdk/openai-compatible");
  return openaiCompatibleModule;
}

export type ScoutModelTier =
  "lite" | "fast" | "smart" | "audit" | "live" | "fallback";
export type ScoutEffortLevel = "auto" | "fast" | "smart";
export type ScoutWorkloadKind =
  "autofill" | "search" | "copilot" | "report" | "audit";

export interface ScoutModelConfig {
  liteModel: string;
  fastModel: string;
  smartModel: string;
  auditModel: string;
  liveModel: string;
  fallbackModel: string;
  embeddingModel: string;
  vertexProject: string;
  chatLocation: string;
  embeddingLocation: string;
  vertexConfigured: boolean;
  nvidiaConfigured: boolean;
  contextCacheEnabled: boolean;
}

export function isGeminiHydrogenModel(modelId: string): boolean {
  return /\bgemini-4-hydrogen\b/i.test(modelId.trim());
}

export function getMaxOutputTokensForWorkload(
  workload: ScoutWorkloadKind = "copilot",
): number {
  switch (workload) {
    case "autofill":
    case "search":
      return 2048;
    case "report":
    case "audit":
      return 32768;
    case "copilot":
    default:
      return 8192;
  }
}

export const TTFT_FAILOVER_MS = 4_000;
export const FULL_STREAM_TIMEOUT_MS = 45_000;
export const DEFAULT_MONTHLY_TOKEN_BUDGET = 1_500_000;
export const DEFAULT_TENANT_RPM_LIMIT = 20;

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedToken | null = null;
let inflightTokenPromise: Promise<string> | null = null;
let cachedExplicitCacheDisabled = false;
const contextCacheMap = new Map<
  string,
  { name: string; expiresAtMs: number }
>();

// Per-tenant sliding window RPM & monthly token tracker (also persisted in DB by services layer)
const tenantRpmTimestamps = new Map<string, number[]>();
const tenantMonthlyTokens = new Map<
  string,
  { monthKey: string; tokens: number }
>();

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function getMonthKey(now = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const MAX_VERTEX_MODEL = "gemini-4-hydrogen" as const;

export const ALLOWED_CHAT_VERTEX_MODELS: ReadonlySet<string> = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
]);

const DISALLOWED_HIGHER_TIER_PATTERN =
  /^gemini-4-(?:neon|carbon|argon)\b|^gemini-[0-9.]*-pro\b|^gemini-ultra\b/i;

const CEILING_WARN_COOLDOWN_MS = 60_000;
const recentCeilingWarnings = new Map<string, number>();

export function resetModelCeilingWarnCacheForTests(): void {
  recentCeilingWarnings.clear();
}

/**
 * Enforces Coridawn's hard Vertex AI model ceiling (`gemini-4-hydrogen`).
 * Any disallowed or higher-tier model ID is deterministically clamped to
 * `gemini-4-hydrogen` (or the tier's safe fallback) with a deduplicated
 * structured `model_ceiling_clamped` warning log.
 */
export function resolveCappedModel(
  requestedId: string | undefined,
  fallback: string = MAX_VERTEX_MODEL,
): string {
  const safeFallback =
    fallback === "gemini-4-live"
      ? "gemini-4-live"
      : ALLOWED_CHAT_VERTEX_MODELS.has(fallback)
        ? fallback
        : MAX_VERTEX_MODEL;
  const cleaned = requestedId?.trim();
  if (!cleaned) return safeFallback;

  const lower = cleaned.toLowerCase();
  if (lower === "gemini-4-live") return "gemini-4-live";

  if (
    DISALLOWED_HIGHER_TIER_PATTERN.test(lower) ||
    !ALLOWED_CHAT_VERTEX_MODELS.has(lower)
  ) {
    const warnKey = `${lower}->${safeFallback}`;
    const now = Date.now();
    const lastWarnedAt = recentCeilingWarnings.get(warnKey) ?? 0;
    if (now - lastWarnedAt > CEILING_WARN_COOLDOWN_MS) {
      recentCeilingWarnings.set(warnKey, now);
      console.warn(
        JSON.stringify({
          level: "WARN",
          event: "model_ceiling_clamped",
          requestedModel: cleaned,
          clampedTo: safeFallback,
        }),
      );
    }
    return safeFallback;
  }
  return lower;
}

/** Gatekeeper invoked before every streamText / generateText / ADK call. */
export function assertAllowedModel(modelId: string): string {
  return resolveCappedModel(modelId, MAX_VERTEX_MODEL);
}

/** Ensures disallowed or deprecated models are never selected at runtime. */
export function sanitizeGeminiModelId(
  raw: string | undefined,
  fallback: string,
): string {
  return resolveCappedModel(raw, fallback);
}

export function getScoutModelConfig(
  env: NodeJS.ProcessEnv = process.env,
): ScoutModelConfig {
  const vertexProject = sanitizeApiKey(
    env.GOOGLE_VERTEX_PROJECT ?? env.GOOGLE_CLOUD_PROJECT,
    env.GOOGLE_VERTEX_PROJECT
      ? "GOOGLE_VERTEX_PROJECT"
      : "GOOGLE_CLOUD_PROJECT",
  );
  const clientEmail = sanitizeApiKey(
    env.GOOGLE_CLIENT_EMAIL,
    "GOOGLE_CLIENT_EMAIL",
  );
  const privateKey = sanitizeApiKey(
    env.GOOGLE_PRIVATE_KEY,
    "GOOGLE_PRIVATE_KEY",
    { allowNewlines: true },
  );
  const nvidiaKey = sanitizeApiKey(env.NVIDIA_API_KEY, "NVIDIA_API_KEY");
  for (const res of [vertexProject, clientEmail, privateKey, nvidiaKey]) {
    if (res.warning) {
      console.warn(`[ai-config] ${res.warning}`);
    }
  }

  const liteModel = sanitizeGeminiModelId(
    env.INDI_MODEL_LITE,
    "gemini-3.5-flash-lite",
  );
  const fastModel = sanitizeGeminiModelId(
    env.INDI_MODEL_FAST,
    "gemini-3.8-flash",
  );
  const smartModel = sanitizeGeminiModelId(
    env.INDI_MODEL_SMART,
    "gemini-4-hydrogen",
  );
  const auditModel = sanitizeGeminiModelId(
    env.INDI_MODEL_AUDIT,
    "gemini-4-hydrogen",
  );
  const liveModel = sanitizeGeminiModelId(env.INDI_MODEL_LIVE, "gemini-4-live");
  const fallbackModel =
    sanitizeApiKey(env.INDI_MODEL_FALLBACK, "INDI_MODEL_FALLBACK").value ?? "";
  const embeddingModel = (
    env.INDI_EMBEDDING_MODEL ?? "text-embedding-004"
  ).trim();

  // Default to Vertex `global` endpoint for Gemini 4 (10% pricing savings vs regional);
  // embeddings stay on regional asia-south1 (Mumbai).
  const configuredLoc = (env.GOOGLE_VERTEX_LOCATION ?? "").trim();
  const chatLocation =
    env.INDI_VERTEX_CHAT_LOCATION?.trim() ||
    (/gemini-[34]/i.test(fastModel) || /gemini-[34]/i.test(smartModel)
      ? "global"
      : configuredLoc || "global");
  const embeddingLocation =
    env.INDI_VERTEX_EMBEDDING_LOCATION?.trim() || "asia-south1";

  return {
    liteModel,
    fastModel,
    smartModel,
    auditModel,
    liveModel,
    fallbackModel,
    embeddingModel,
    vertexProject: vertexProject.value ?? "",
    chatLocation,
    embeddingLocation,
    vertexConfigured: Boolean(
      vertexProject.value && clientEmail.value && privateKey.value,
    ),
    nvidiaConfigured: Boolean(nvidiaKey.value),
    contextCacheEnabled:
      env.INDI_VERTEX_CACHE_ENABLED === "true" && !cachedExplicitCacheDisabled,
  };
}

/** Acquires and caches a Google Cloud Vertex RS256 OAuth2 access token (50-minute TTL). */
export async function getVertexAccessToken(
  forceRefresh = false,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const customEnv = env !== process.env || fetchImpl !== fetch;
  const now = Date.now();
  if (
    !customEnv &&
    !forceRefresh &&
    cachedToken &&
    cachedToken.expiresAtMs > now + 300_000
  ) {
    return cachedToken.accessToken;
  }
  if (!customEnv && !forceRefresh && inflightTokenPromise) {
    return inflightTokenPromise;
  }

  const clientEmail = sanitizeApiKey(
    env.GOOGLE_CLIENT_EMAIL,
    "GOOGLE_CLIENT_EMAIL",
  );
  const privateKey = sanitizeApiKey(
    env.GOOGLE_PRIVATE_KEY,
    "GOOGLE_PRIVATE_KEY",
    { allowNewlines: true },
  );
  if (!clientEmail.value || !privateKey.value) {
    throw new Error(
      clientEmail.warning ||
        privateKey.warning ||
        "Vertex service account credentials are not configured.",
    );
  }

  const acquire = async (): Promise<string> => {
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + 3600;
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64Url(
      JSON.stringify({
        iss: clientEmail.value,
        sub: clientEmail.value,
        aud: "https://oauth2.googleapis.com/token",
        scope: "https://www.googleapis.com/auth/cloud-platform",
        iat,
        exp,
      }),
    );
    const signingInput = `${header}.${claims}`;
    const { createSign } = await getCrypto();
    const signer = createSign("RSA-SHA256");
    signer.update(signingInput);
    signer.end();
    const signature = base64Url(signer.sign(privateKey.value!));
    const assertion = `${signingInput}.${signature}`;

    const sanitizedFetch = createHeaderSanitizingFetch(fetchImpl);
    const res = await sanitizedFetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      const errText = redactSensitiveForLogs(await res.text().catch(() => ""));
      throw new Error(
        `Vertex OAuth HTTP ${res.status}: ${errText.slice(0, 140)}`,
      );
    }

    const json = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!json.access_token) {
      throw new Error("Vertex OAuth response omitted access_token.");
    }
    if (!customEnv) {
      cachedToken = {
        accessToken: json.access_token,
        expiresAtMs: Date.now() + (json.expires_in ?? 3600) * 1000,
      };
    }
    return json.access_token;
  };

  if (customEnv) {
    return acquire();
  }

  inflightTokenPromise = acquire();
  try {
    return await inflightTokenPromise;
  } finally {
    inflightTokenPromise = null;
  }
}

/** Pre-warms Vertex OAuth token asynchronously so first user message avoids cold JWT exchange. */
export async function warmVertexAuth(): Promise<void> {
  const cfg = getScoutModelConfig();
  if (!cfg.vertexConfigured) return;
  await getVertexAccessToken().catch(() => {
    // Non-fatal; failover handles runtime errors cleanly
  });
}

function buildVertexBaseUrl(project: string, location: string): string {
  const host =
    location === "global"
      ? "aiplatform.googleapis.com"
      : `${location}-aiplatform.googleapis.com`;
  return `https://${host}/v1beta1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/publishers/google`;
}

type VertexProvider = ReturnType<
  Awaited<ReturnType<typeof getGoogleVertex>>["createVertex"]
>;
type OpenAICompatProvider = ReturnType<
  Awaited<ReturnType<typeof getOpenAICompatible>>["createOpenAICompatible"]
>;

let singletonChatVertex: VertexProvider | null = null;
let singletonChatKey = "";
let singletonEmbedVertex: VertexProvider | null = null;
let singletonEmbedKey = "";
let singletonNvidia: OpenAICompatProvider | null = null;

function createVertexAuthClientOptions(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  // Uses modern authClient adapter on GoogleAuthOptions instead of deprecated `credentials`
  return {
    authClient: {
      getAccessToken: async () => ({
        token: await getVertexAccessToken(false, env, fetchImpl),
        res: null,
      }),
      getRequestHeaders: async () => ({
        Authorization: sanitizeHttpHeaderValue(
          `Bearer ${await getVertexAccessToken(false, env, fetchImpl)}`,
        ),
      }),
    } as never,
  };
}

async function getVertexChatProvider(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const cfg = getScoutModelConfig(env);
  if (!cfg.vertexConfigured) return null;
  const sanitizedFetch = createHeaderSanitizingFetch(fetchImpl);
  if (fetchImpl || env !== process.env) {
    const { createVertex } = await getGoogleVertex();
    return createVertex({
      project: cfg.vertexProject,
      location: cfg.chatLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.chatLocation),
      googleAuthOptions: createVertexAuthClientOptions(env, sanitizedFetch),
      fetch: sanitizedFetch,
    });
  }
  const key = `${cfg.vertexProject}|${cfg.chatLocation}`;
  if (!singletonChatVertex || singletonChatKey !== key) {
    const { createVertex } = await getGoogleVertex();
    singletonChatVertex = createVertex({
      project: cfg.vertexProject,
      location: cfg.chatLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.chatLocation),
      googleAuthOptions: createVertexAuthClientOptions(env, sanitizedFetch),
      fetch: sanitizedFetch,
    });
    singletonChatKey = key;
  }
  return singletonChatVertex;
}

async function getVertexEmbeddingProvider(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const cfg = getScoutModelConfig(env);
  if (!cfg.vertexConfigured) return null;
  const sanitizedFetch = createHeaderSanitizingFetch(fetchImpl);
  if (fetchImpl || env !== process.env) {
    const { createVertex } = await getGoogleVertex();
    return createVertex({
      project: cfg.vertexProject,
      location: cfg.embeddingLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.embeddingLocation),
      googleAuthOptions: createVertexAuthClientOptions(env, sanitizedFetch),
      fetch: sanitizedFetch,
    });
  }
  const key = `${cfg.vertexProject}|${cfg.embeddingLocation}`;
  if (!singletonEmbedVertex || singletonEmbedKey !== key) {
    const { createVertex } = await getGoogleVertex();
    singletonEmbedVertex = createVertex({
      project: cfg.vertexProject,
      location: cfg.embeddingLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.embeddingLocation),
      googleAuthOptions: createVertexAuthClientOptions(env, sanitizedFetch),
      fetch: sanitizedFetch,
    });
    singletonEmbedKey = key;
  }
  return singletonEmbedVertex;
}

const FALLBACK_MODELS_CACHE_TTL_MS = 60 * 60 * 1000;
const nvidiaModelsCache = new Map<
  string,
  { models: Set<string>; expiresAtMs: number }
>();
const warnedMissingFallbackKeys = new Set<string>();

export function resetFallbackCacheForTests(): void {
  nvidiaModelsCache.clear();
  warnedMissingFallbackKeys.clear();
  singletonNvidia = null;
}

export interface ResolvedModelTarget {
  tier: ScoutModelTier;
  providerLabel: "vertex" | "nvidia";
  modelId: string;
  model: LanguageModel;
  thinkingLevel?: AiSdkThinkingLevel;
  maxOutputTokens: number;
  omitSamplingOverrides: boolean;
  providerOptions?: Record<string, Record<string, unknown>>;
}

/**
 * Resolves the optional NVIDIA NIM fallback provider only when both `NVIDIA_API_KEY`
 * and `INDI_MODEL_FALLBACK` are configured AND the model ID appears in NVIDIA's live `/v1/models` list (cached 1h).
 */
export async function resolveFallbackProvider(options?: {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  workload?: ScoutWorkloadKind;
}): Promise<ResolvedModelTarget | null> {
  const env = options?.env ?? process.env;
  const maxOutputTokens = getMaxOutputTokensForWorkload(
    options?.workload ?? "copilot",
  );
  const apiKeyRes = sanitizeApiKey(env.NVIDIA_API_KEY, "NVIDIA_API_KEY");
  const fallbackModel =
    sanitizeApiKey(env.INDI_MODEL_FALLBACK, "INDI_MODEL_FALLBACK").value ?? "";

  if (apiKeyRes.warning) {
    throw new Error(apiKeyRes.warning);
  }
  if (!apiKeyRes.value || !fallbackModel) {
    return null;
  }

  if (isCircuitOpen("nvidia", fallbackModel, env)) {
    return null;
  }

  const keyFp = getProviderEnvFingerprint(env);
  const cached = nvidiaModelsCache.get(keyFp);
  let liveModels: Set<string> | null =
    cached && cached.expiresAtMs > Date.now() ? cached.models : null;

  const sanitizedFetch = createHeaderSanitizingFetch(options?.fetchImpl);

  if (!liveModels) {
    try {
      const res = await sanitizedFetch(
        "https://integrate.api.nvidia.com/v1/models",
        {
          method: "GET",
          headers: {
            Authorization: sanitizeHttpHeaderValue(`Bearer ${apiKeyRes.value}`),
          },
          signal: AbortSignal.timeout(4_000),
        },
      );
      if (!res.ok) {
        const warnKey = `${keyFp}|fetch_${res.status}`;
        if (!warnedMissingFallbackKeys.has(warnKey)) {
          warnedMissingFallbackKeys.add(warnKey);
          console.warn(
            `[ai-fallback] Could not verify NVIDIA NIM models (HTTP ${res.status}); fallback disabled.`,
          );
        }
        return null;
      }
      const json = (await res.json()) as {
        data?: Array<{ id?: string }>;
      };
      liveModels = new Set(
        (json.data ?? [])
          .map((m) => (typeof m.id === "string" ? m.id.trim() : ""))
          .filter(Boolean),
      );
      nvidiaModelsCache.set(keyFp, {
        models: liveModels,
        expiresAtMs: Date.now() + FALLBACK_MODELS_CACHE_TTL_MS,
      });
    } catch {
      const warnKey = `${keyFp}|fetch_err`;
      if (!warnedMissingFallbackKeys.has(warnKey)) {
        warnedMissingFallbackKeys.add(warnKey);
        console.warn(
          "[ai-fallback] NVIDIA NIM /v1/models lookup failed; fallback disabled.",
        );
      }
      return null;
    }
  }

  if (!liveModels.has(fallbackModel)) {
    const warnKey = `${keyFp}|missing|${fallbackModel}`;
    if (!warnedMissingFallbackKeys.has(warnKey)) {
      warnedMissingFallbackKeys.add(warnKey);
      console.warn(
        `[ai-fallback] Configured INDI_MODEL_FALLBACK="${fallbackModel}" was not found in NVIDIA NIM /v1/models; fallback disabled.`,
      );
    }
    return null;
  }

  const { createOpenAICompatible } = await getOpenAICompatible();
  const provider =
    options?.fetchImpl || env !== process.env
      ? createOpenAICompatible({
          name: "nvidia",
          baseURL: "https://integrate.api.nvidia.com/v1",
          apiKey: apiKeyRes.value,
          fetch: sanitizedFetch,
        })
      : (singletonNvidia ??= createOpenAICompatible({
          name: "nvidia",
          baseURL: "https://integrate.api.nvidia.com/v1",
          apiKey: apiKeyRes.value,
          fetch: sanitizedFetch,
        }));

  return {
    tier: "fallback",
    providerLabel: "nvidia",
    modelId: fallbackModel,
    model: provider(fallbackModel),
    maxOutputTokens,
    omitSamplingOverrides: false,
  };
}

/**
 * Resolves the requested tier into an AI SDK `LanguageModel` + schema-valid
 * lowercase `thinkingLevel` (`low|medium|high|xhigh`) for `@ai-sdk/google-vertex`.
 */
export async function resolveScoutModel(
  tier: ScoutModelTier = "fast",
  cachedContent?: string,
  options?: {
    enableThoughts?: boolean;
    thinkingLevel?: ScoutThinkingLevel | AiSdkThinkingLevel;
    workload?: ScoutWorkloadKind;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  },
): Promise<ResolvedModelTarget | null> {
  const env = options?.env ?? process.env;
  if (tier !== "fallback") {
    assertValidAiEnvKeys(env, [
      "GOOGLE_VERTEX_PROJECT",
      "GOOGLE_CLOUD_PROJECT",
      "GOOGLE_CLIENT_EMAIL",
      "GOOGLE_PRIVATE_KEY",
      "GEMINI_API_KEY",
    ]);
  }
  const cfg = getScoutModelConfig(env);
  const maxOutputTokens = getMaxOutputTokensForWorkload(
    options?.workload ?? (tier === "audit" ? "audit" : "copilot"),
  );

  if (
    tier === "lite" ||
    tier === "fast" ||
    tier === "smart" ||
    tier === "audit" ||
    tier === "live"
  ) {
    const rawModelId =
      tier === "audit"
        ? cfg.auditModel
        : tier === "smart"
          ? cfg.smartModel
          : tier === "live"
            ? cfg.liveModel
            : tier === "lite"
              ? cfg.liteModel
              : cfg.fastModel;
    const modelId =
      tier === "live" ? rawModelId : assertAllowedModel(rawModelId);
    if (!isCircuitOpen("vertex", modelId, env)) {
      const vertex = await getVertexChatProvider(env, options?.fetchImpl);
      if (vertex) {
        const isHydrogen = isGeminiHydrogenModel(modelId);
        const requestedLevel =
          options?.thinkingLevel ??
          (tier === "audit"
            ? "HIGH"
            : tier === "smart"
              ? "MEDIUM"
              : tier === "lite"
                ? "MINIMAL"
                : "LOW");
        const thinkingLevel = normalizeThinkingLevel(modelId, requestedLevel);
        const includeThoughts =
          options?.enableThoughts ??
          (thinkingLevel !== "low" &&
            thinkingLevel !== "minimal" &&
            tier !== "lite");
        const thinkingConfig = {
          thinkingLevel,
          includeThoughts,
        };
        // Hydrogen uses automatic implicit caching; never attach explicit cachedContents.
        const effectiveCachedContent = isHydrogen ? undefined : cachedContent;

        return {
          tier,
          providerLabel: "vertex",
          modelId,
          model: vertex(modelId),
          thinkingLevel,
          maxOutputTokens,
          omitSamplingOverrides: isHydrogen,
          providerOptions: {
            vertex: {
              thinkingConfig,
              ...(effectiveCachedContent
                ? { cachedContent: effectiveCachedContent }
                : {}),
            },
            google: {
              thinkingConfig,
              ...(effectiveCachedContent
                ? { cachedContent: effectiveCachedContent }
                : {}),
            },
          },
        };
      }
    }
  }

  return resolveFallbackProvider({
    env,
    fetchImpl: options?.fetchImpl,
    workload: options?.workload ?? (tier === "audit" ? "audit" : "copilot"),
  });
}

/** Resolves the Vertex AI text-embedding model in asia-south1 (Mumbai) when configured. */
export async function resolveScoutEmbeddingModel(options?: {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<EmbeddingModel | null> {
  const env = options?.env ?? process.env;
  assertValidAiEnvKeys(env, [
    "GOOGLE_VERTEX_PROJECT",
    "GOOGLE_CLOUD_PROJECT",
    "GOOGLE_CLIENT_EMAIL",
    "GOOGLE_PRIVATE_KEY",
  ]);
  const cfg = getScoutModelConfig(env);
  if (isCircuitOpen("vertex", cfg.embeddingModel, env)) return null;
  const vertex = await getVertexEmbeddingProvider(env, options?.fetchImpl);
  if (!vertex) return null;
  return vertex.embeddingModel(cfg.embeddingModel);
}

/**
 * Attempts to create/reuse an explicit Vertex Context Cache for non-Hydrogen models.
 * Returns `undefined` immediately for `gemini-4-hydrogen`, which uses automatic implicit prefix caching.
 */
export async function maybeGetVertexContextCache(
  cacheKey: string,
  systemText: string,
  modelId?: string,
): Promise<string | undefined> {
  const cfg = getScoutModelConfig();
  const targetModel = modelId ?? cfg.smartModel;
  if (isGeminiHydrogenModel(targetModel)) return undefined;
  if (!cfg.contextCacheEnabled || !cfg.vertexConfigured) return undefined;
  if (systemText.length < 4000) return undefined; // below ~1024 token threshold

  const existing = contextCacheMap.get(cacheKey);
  if (existing && existing.expiresAtMs > Date.now() + 30_000) {
    return existing.name;
  }

  try {
    const token = await getVertexAccessToken();
    const targetModel = modelId ?? cfg.fastModel;
    const host =
      cfg.chatLocation === "global"
        ? "aiplatform.googleapis.com"
        : `${cfg.chatLocation}-aiplatform.googleapis.com`;
    const url = `https://${host}/v1beta1/projects/${encodeURIComponent(cfg.vertexProject)}/locations/${encodeURIComponent(cfg.chatLocation)}/cachedContents`;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: sanitizeHttpHeaderValue(`Bearer ${token}`),
      },
      body: JSON.stringify({
        model: `projects/${cfg.vertexProject}/locations/${cfg.chatLocation}/publishers/google/models/${targetModel}`,
        systemInstruction: { parts: [{ text: systemText }] },
        ttl: "900s",
      }),
      signal: AbortSignal.timeout(2_500),
    });

    if (res.status === 403 || res.status === 404) {
      cachedExplicitCacheDisabled = true;
      return undefined;
    }
    if (!res.ok) return undefined;
    const body = (await res.json()) as { name?: string };
    if (body.name) {
      contextCacheMap.set(cacheKey, {
        name: body.name,
        expiresAtMs: Date.now() + 840_000,
      });
      return body.name;
    }
  } catch {
    // non-fatal
  }
  return undefined;
}

/** Enforces per-tenant requests-per-minute and monthly token budget. */
export function checkTenantQuota(
  companyId: string,
  options?: { rpmLimit?: number; monthlyTokenBudget?: number },
):
  | { allowed: true }
  | { allowed: false; reason: "rpm_exceeded" | "budget_exceeded" } {
  const now = Date.now();
  const rpmLimit = options?.rpmLimit ?? DEFAULT_TENANT_RPM_LIMIT;
  const monthlyBudget =
    options?.monthlyTokenBudget ?? DEFAULT_MONTHLY_TOKEN_BUDGET;

  const recent = (tenantRpmTimestamps.get(companyId) ?? []).filter(
    (ts) => now - ts < 60_000,
  );
  if (recent.length >= rpmLimit) {
    return { allowed: false, reason: "rpm_exceeded" };
  }
  recent.push(now);
  tenantRpmTimestamps.set(companyId, recent);

  const monthKey = getMonthKey();
  const usage = tenantMonthlyTokens.get(companyId);
  if (usage && usage.monthKey === monthKey && usage.tokens >= monthlyBudget) {
    return { allowed: false, reason: "budget_exceeded" };
  }
  return { allowed: true };
}

/** Records tokens consumed by a tenant in memory (alongside DB persistence). */
export function recordTenantTokenUsage(
  companyId: string,
  tokens: number,
): void {
  if (!Number.isFinite(tokens) || tokens <= 0) return;
  const monthKey = getMonthKey();
  const prev = tenantMonthlyTokens.get(companyId);
  if (!prev || prev.monthKey !== monthKey) {
    tenantMonthlyTokens.set(companyId, { monthKey, tokens });
  } else {
    prev.tokens += tokens;
  }
}

export function getTenantMonthlyUsage(companyId: string): {
  monthKey: string;
  tokens: number;
  budget: number;
} {
  const monthKey = getMonthKey();
  const prev = tenantMonthlyTokens.get(companyId);
  return {
    monthKey,
    tokens: prev && prev.monthKey === monthKey ? prev.tokens : 0,
    budget: DEFAULT_MONTHLY_TOKEN_BUDGET,
  };
}

/**
 * Cost- and latency-optimal multi-tier router (strictly capped at `gemini-4-hydrogen`):
 * - `fast` (`gemini-3.8-flash`): standard CRUD staging, stock items, parties, simple invoices, fast ledger/report lookups.
 * - `smart` (`gemini-4-hydrogen` @ `medium` thinking): multi-step accounting workflows, GST/GSTR-3B/2B reconciliation, Tally/BUSY/Vyapar migrations, CPC allocations, multi-voucher staging.
 * - `audit` (`gemini-4-hydrogen` @ `high` / gated `xhigh` thinking): deep forensic reconciliation or multi-period anomaly investigations.
 */
export function selectScoutRouteTier(
  question: string,
  hasAttachments = false,
  effortLevel: ScoutEffortLevel = "auto",
): "fast" | "smart" | "audit" {
  if (effortLevel === "fast") return "fast";
  const q = question.toLowerCase();
  if (
    /\b(forensic\s+reconcil|multi[- ]?document\s+(?:forensic|audit|reconcil)|statutory\s+forensic|hash\s+chain\s+tamper|multi[- ]?period\s+anomal)/i.test(
      q,
    )
  ) {
    return "audit";
  }
  if (effortLevel === "smart") return "smart";
  if (hasAttachments) return "smart";
  if (
    /\b(reconcil|anomaly|anomalies|audit|discrepancy|why\s+did\s+profit|deep\s+dive|multi[- ]?month|tax\s+audit|gstr[- ]?(?:2b|3b)|compare|forecast|breakdown|strategy|sub[- ]?agent|tds|rcm|tally\s+(?:xml|migration|import)|busy\s+(?:migration|import)|vyapar|cost\s+cent(?:er|re)|profit\s+cent(?:er|re)|unallocated\s+p&l|close\s+(?:november|month|books)|multi[- ]?voucher|\b10\s+(?:historical|draft|sales|invoices?))\b/i.test(
      q,
    )
  ) {
    return "smart";
  }
  return "fast";
}

/**
 * Granular Task-to-Thinking Escalation Policy:
 * 1. Background / Scaffolding (`lite`): `minimal`
 * 2. Simple Read / Single-Entity Staging (`fast`): `low`
 * 3. Standard Agentic Co-Pilot (`smart` / `Auto`): `medium` (explicit, never unset)
 * 4. Complex Accounting & Validator Self-Repair (`audit` or repair): `high`
 * 5. Deep Forensic Opt-In (capped 1 `xhigh` turn per request): `xhigh`
 */
export function selectThinkingLevelForTask(
  question: string,
  tier: "lite" | "fast" | "smart" | "audit",
  effortLevel: ScoutEffortLevel = "auto",
  options?: { isValidatorRepair?: boolean; deepForensicOptIn?: boolean },
): AiSdkThinkingLevel {
  if (tier === "lite") return "minimal";
  if (tier === "fast") return "low";
  if (options?.deepForensicOptIn && tier === "audit") {
    return "xhigh";
  }
  if (options?.isValidatorRepair || tier === "audit") {
    return "high";
  }
  if (
    effortLevel === "smart" ||
    /\b(gstr[- ]?(?:2b|3b)\s*(?:mismatch|reconcil)|tally\s+(?:xml|migration|audit)|busy\s+migration|vyapar\s+migration)\b/i.test(
      question.toLowerCase(),
    )
  ) {
    return "high";
  }
  return "medium";
}

/**
 * Selects the model tier considering user effort choice (`auto` | `fast` | `smart`),
 * task complexity, and cost efficiency.
 */
export function selectTierForQuestion(
  question: string,
  hasAttachments = false,
  effortLevel: ScoutEffortLevel = "auto",
): "fast" | "smart" {
  const routed = selectScoutRouteTier(question, hasAttachments, effortLevel);
  return routed === "audit" ? "smart" : routed;
}

/** Diagnostic stream probe helper for `pnpm indi:doctor`. */
export async function probeScoutModelStream(
  tier: ScoutModelTier,
  prompt: string,
): Promise<{
  modelId: string;
  ttftMs: number;
  totalMs: number;
  chars: number;
}> {
  const target = await resolveScoutModel(tier);
  if (!target) {
    throw new Error(`Model tier "${tier}" is not configured.`);
  }
  const t0 = Date.now();
  let ttftMs = -1;
  let chars = 0;
  const res = streamText({
    model: target.model,
    prompt,
    providerOptions: target.providerOptions as never,
  });
  for await (const delta of res.textStream) {
    if (ttftMs === -1) ttftMs = Date.now() - t0;
    chars += delta.length;
  }
  return {
    modelId: target.modelId,
    ttftMs,
    totalMs: Date.now() - t0,
    chars,
  };
}

/** Streams a prompt with system context for benchmark evaluation (with immediate 429 failover). */
export async function streamScoutBenchmarkTurn(
  tier: ScoutModelTier,
  system: string,
  prompt: string,
): Promise<{
  modelId: string;
  ttftMs: number;
  totalMs: number;
  text: string;
  totalTokens: number;
}> {
  const primary = await resolveScoutModel(tier);
  const fallback =
    tier !== "fallback" ? await resolveScoutModel("fallback") : null;
  const candidates = [primary, fallback].filter((c): c is ResolvedModelTarget =>
    Boolean(c),
  );
  if (candidates.length === 0) {
    throw new Error(`Model tier "${tier}" is not configured.`);
  }

  let lastError: unknown;
  for (const candidate of candidates) {
    const t0 = performance.now();
    let ttftMs = -1;
    let text = "";
    try {
      const res = streamText({
        model: candidate.model,
        system,
        prompt,
        ...(candidate.omitSamplingOverrides ? {} : { temperature: 0.2 }),
        maxOutputTokens: candidate.maxOutputTokens,
        maxRetries: 0,
        providerOptions: candidate.providerOptions as never,
      });
      for await (const part of res.fullStream) {
        if (part.type === "text-delta") {
          if (ttftMs === -1) ttftMs = Math.round(performance.now() - t0);
          text += part.text;
        } else if (part.type === "error") {
          throw part.error instanceof Error
            ? part.error
            : new Error(String(part.error));
        }
      }
      if (!text.trim()) {
        throw new Error(`Empty benchmark stream from ${candidate.modelId}`);
      }
      const totalMs = Math.round(performance.now() - t0);
      if (ttftMs === -1) ttftMs = totalMs;
      let totalTokens = 0;
      try {
        const usage = await res.totalUsage;
        totalTokens = usage.totalTokens ?? 0;
      } catch {
        totalTokens = 0;
      }
      return {
        modelId: candidate.modelId,
        ttftMs,
        totalMs,
        text,
        totalTokens,
      };
    } catch (err) {
      lastError = err;
      continue;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("All benchmark models failed.");
}

/** Diagnostic embedding probe helper for `pnpm indi:doctor`. */
export async function probeScoutEmbedding(
  text: string,
): Promise<{ dims: number; elapsedMs: number }> {
  const model = await resolveScoutEmbeddingModel();
  if (!model) {
    throw new Error("Vertex embedding model is not configured.");
  }
  const t0 = Date.now();
  const res = await embed({ model, value: text });
  return { dims: res.embedding.length, elapsedMs: Date.now() - t0 };
}
