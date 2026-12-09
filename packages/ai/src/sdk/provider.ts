import { embed, streamText, type EmbeddingModel, type LanguageModel } from "ai";
import { sanitizeApiKey } from "../env-sanitize";
import { redactSensitiveForLogs } from "./redaction";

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

export type IndiModelTier = "fast" | "smart" | "fallback";
export type IndiEffortLevel = "auto" | "fast" | "smart";

export interface IndiModelConfig {
  fastModel: string;
  smartModel: string;
  fallbackModel: string;
  embeddingModel: string;
  vertexProject: string;
  chatLocation: string;
  embeddingLocation: string;
  vertexConfigured: boolean;
  nvidiaConfigured: boolean;
  contextCacheEnabled: boolean;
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

export function getIndiModelConfig(
  env: NodeJS.ProcessEnv = process.env,
): IndiModelConfig {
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

  const fastModel = (env.INDI_MODEL_FAST ?? "gemini-3.5-flash-lite").trim();
  const smartModel = (env.INDI_MODEL_SMART ?? "gemini-4-neon").trim();
  const fallbackModel = (
    env.INDI_MODEL_FALLBACK ?? "meta/llama-3.3-70b-instruct"
  ).trim();
  const embeddingModel = (
    env.INDI_EMBEDDING_MODEL ?? "text-embedding-004"
  ).trim();

  // Gemini endpoints live at global or configured regional location; embeddings default to asia-south1 (Mumbai)
  const configuredLoc = (env.GOOGLE_VERTEX_LOCATION ?? "asia-south1").trim();
  const chatLocation =
    env.INDI_VERTEX_CHAT_LOCATION?.trim() ||
    (/gemini-[34]/i.test(fastModel) ? "global" : configuredLoc || "asia-south1");
  const embeddingLocation =
    env.INDI_VERTEX_EMBEDDING_LOCATION?.trim() || "asia-south1";

  return {
    fastModel,
    smartModel,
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
): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedToken && cachedToken.expiresAtMs > now + 300_000) {
    return cachedToken.accessToken;
  }
  if (!forceRefresh && inflightTokenPromise) {
    return inflightTokenPromise;
  }

  const clientEmail = sanitizeApiKey(
    process.env.GOOGLE_CLIENT_EMAIL,
    "GOOGLE_CLIENT_EMAIL",
  );
  const privateKey = sanitizeApiKey(
    process.env.GOOGLE_PRIVATE_KEY,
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

  inflightTokenPromise = (async () => {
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

    const res = await fetch("https://oauth2.googleapis.com/token", {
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
    cachedToken = {
      accessToken: json.access_token,
      expiresAtMs: Date.now() + (json.expires_in ?? 3600) * 1000,
    };
    return json.access_token;
  })();

  try {
    return await inflightTokenPromise;
  } finally {
    inflightTokenPromise = null;
  }
}

/** Pre-warms Vertex OAuth token asynchronously so first user message avoids cold JWT exchange. */
export async function warmVertexAuth(): Promise<void> {
  const cfg = getIndiModelConfig();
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

function createVertexAuthClientOptions() {
  // Uses modern authClient adapter on GoogleAuthOptions instead of deprecated `credentials`
  return {
    authClient: {
      getAccessToken: async () => ({
        token: await getVertexAccessToken(),
        res: null,
      }),
      getRequestHeaders: async () => ({
        Authorization: `Bearer ${await getVertexAccessToken()}`,
      }),
    } as never,
  };
}

async function getVertexChatProvider() {
  const cfg = getIndiModelConfig();
  if (!cfg.vertexConfigured) return null;
  const key = `${cfg.vertexProject}|${cfg.chatLocation}`;
  if (!singletonChatVertex || singletonChatKey !== key) {
    const { createVertex } = await getGoogleVertex();
    singletonChatVertex = createVertex({
      project: cfg.vertexProject,
      location: cfg.chatLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.chatLocation),
      googleAuthOptions: createVertexAuthClientOptions(),
    });
    singletonChatKey = key;
  }
  return singletonChatVertex;
}

async function getVertexEmbeddingProvider() {
  const cfg = getIndiModelConfig();
  if (!cfg.vertexConfigured) return null;
  const key = `${cfg.vertexProject}|${cfg.embeddingLocation}`;
  if (!singletonEmbedVertex || singletonEmbedKey !== key) {
    const { createVertex } = await getGoogleVertex();
    singletonEmbedVertex = createVertex({
      project: cfg.vertexProject,
      location: cfg.embeddingLocation,
      baseURL: buildVertexBaseUrl(cfg.vertexProject, cfg.embeddingLocation),
      googleAuthOptions: createVertexAuthClientOptions(),
    });
    singletonEmbedKey = key;
  }
  return singletonEmbedVertex;
}

async function getNvidiaProvider() {
  const apiKey = sanitizeApiKey(process.env.NVIDIA_API_KEY, "NVIDIA_API_KEY");
  if (!apiKey.value) {
    if (apiKey.warning) console.warn(`[ai-config] ${apiKey.warning}`);
    return null;
  }
  if (!singletonNvidia) {
    const { createOpenAICompatible } = await getOpenAICompatible();
    singletonNvidia = createOpenAICompatible({
      name: "nvidia",
      baseURL: "https://integrate.api.nvidia.com/v1",
      apiKey: apiKey.value,
    });
  }
  return singletonNvidia;
}

export interface ResolvedModelTarget {
  tier: IndiModelTier;
  providerLabel: "vertex" | "nvidia";
  modelId: string;
  model: LanguageModel;
  providerOptions?: Record<string, Record<string, unknown>>;
}

/**
 * Resolves the requested tier into an AI SDK `LanguageModel` + safe zero-leak providerOptions.
 */
export async function resolveIndiModel(
  tier: IndiModelTier = "fast",
  cachedContent?: string,
  options?: { enableThoughts?: boolean },
): Promise<ResolvedModelTarget | null> {
  const cfg = getIndiModelConfig();

  if (tier === "fast" || tier === "smart") {
    const vertex = await getVertexChatProvider();
    if (vertex) {
      const modelId = tier === "smart" ? cfg.smartModel : cfg.fastModel;
      const includeThoughts = options?.enableThoughts ?? tier === "smart";
      const thinkingConfig = includeThoughts
        ? {
            includeThoughts: true,
            thinkingBudget: tier === "smart" ? 2048 : 1024,
          }
        : { thinkingBudget: 0, includeThoughts: false };

      return {
        tier,
        providerLabel: "vertex",
        modelId,
        model: vertex(modelId),
        providerOptions: {
          vertex: {
            thinkingConfig,
            ...(cachedContent ? { cachedContent } : {}),
          },
          google: {
            thinkingConfig,
            ...(cachedContent ? { cachedContent } : {}),
          },
        },
      };
    }
  }

  const nvidia = await getNvidiaProvider();
  if (nvidia) {
    return {
      tier: "fallback",
      providerLabel: "nvidia",
      modelId: cfg.fallbackModel,
      model: nvidia(cfg.fallbackModel),
    };
  }

  return null;
}

/** Resolves the Vertex AI text-embedding model in asia-south1 (Mumbai) when configured. */
export async function resolveIndiEmbeddingModel(): Promise<EmbeddingModel | null> {
  const cfg = getIndiModelConfig();
  const vertex = await getVertexEmbeddingProvider();
  if (!vertex) return null;
  return vertex.embeddingModel(cfg.embeddingModel);
}

/**
 * Attempts to create/reuse an explicit Vertex Context Cache for stable long prompts (>= 1024 tokens).
 * Degrades cleanly if the service account lacks `cachedContents.create` permission.
 */
export async function maybeGetVertexContextCache(
  cacheKey: string,
  systemText: string,
  modelId?: string,
): Promise<string | undefined> {
  const cfg = getIndiModelConfig();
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
        Authorization: `Bearer ${token}`,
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
 * Selects the model tier considering user effort choice (`auto` | `fast` | `smart`),
 * task complexity, and cost efficiency.
 */
export function selectTierForQuestion(
  question: string,
  hasAttachments = false,
  effortLevel: IndiEffortLevel = "auto",
): "fast" | "smart" {
  if (effortLevel === "fast") return "fast";
  if (effortLevel === "smart") return "smart";

  const q = question.toLowerCase();
  if (hasAttachments) return "smart";
  if (
    /\b(reconcil|anomaly|anomalies|audit|discrepancy|why\s+did\s+profit|deep\s+dive|multi[- ]?month|year[- ]?end\s+closing|tax\s+audit|gstr[- ]?2b\s+mismatch|compare|forecast|breakdown|strategy|sub[- ]?agent)\b/i.test(
      q,
    )
  ) {
    return "smart";
  }
  return "fast";
}

/** Diagnostic stream probe helper for `pnpm indi:doctor`. */
export async function probeIndiModelStream(
  tier: IndiModelTier,
  prompt: string,
): Promise<{
  modelId: string;
  ttftMs: number;
  totalMs: number;
  chars: number;
}> {
  const target = await resolveIndiModel(tier);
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
export async function streamIndiBenchmarkTurn(
  tier: IndiModelTier,
  system: string,
  prompt: string,
): Promise<{
  modelId: string;
  ttftMs: number;
  totalMs: number;
  text: string;
  totalTokens: number;
}> {
  const primary = await resolveIndiModel(tier);
  const fallback =
    tier !== "fallback" ? await resolveIndiModel("fallback") : null;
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
        temperature: 0.2,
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
export async function probeIndiEmbedding(
  text: string,
): Promise<{ dims: number; elapsedMs: number }> {
  const model = await resolveIndiEmbeddingModel();
  if (!model) {
    throw new Error("Vertex embedding model is not configured.");
  }
  const t0 = Date.now();
  const res = await embed({ model, value: text });
  return { dims: res.embedding.length, elapsedMs: Date.now() - t0 };
}
