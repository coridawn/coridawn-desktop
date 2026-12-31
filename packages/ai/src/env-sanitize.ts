import { redactSensitiveForLogs } from "./sdk/redaction";

export interface SanitizedKeyResult {
  value: string | null;
  warning: string | null;
}

export interface ProviderDiagnosticEntry {
  id:
    | "vertex"
    | "adk"
    | "memoryBank"
    | "modelArmor"
    | "cloudTrace"
    | "gemini"
    | "nvidia"
    | "openrouter"
    | "documentAi"
    | "googleMaps";
  label: string;
  status: "active" | "unconfigured" | "invalid";
  detail: string;
}

export interface AiProviderDiagnostics {
  anyChatProviderActive: boolean;
  warnings: string[];
  providers: ProviderDiagnosticEntry[];
}

/**
 * Normalizes a string so it is safe for HTTP headers (`ByteString` / ISO-8859-1).
 * Converts Unicode ellipsis (`…`), smart quotes, dashes, and NBSP to ASCII equivalents,
 * collapses control whitespace (`\r`, `\n`, `\t`), and strips any remaining characters
 * whose code point exceeds 255 or control bytes (`< 32`, `127`).
 */
export function sanitizeHttpHeaderValue(value: string): string {
  if (typeof value !== "string") return "";
  const normalized = value
    .replace(/\u2026/g, "...")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[\r\n\t]+/g, " ");

  let out = "";
  for (const ch of normalized) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (cp < 32 || cp === 127 || cp > 255) continue;
    out += ch;
  }
  return out.trim();
}

/**
 * Normalizes any `HeadersInit` or header record into a clean header dictionary
 * with ByteString-safe header names and values so `new Headers(...)` / `fetch()` never throws.
 */
export function sanitizeHttpHeaders(
  headers?: HeadersInit | Record<string, string | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;

  const setEntry = (rawKey: string, rawVal: string | undefined) => {
    if (rawVal === undefined) return;
    const key = sanitizeHttpHeaderValue(rawKey);
    if (!key) return;
    out[key] = sanitizeHttpHeaderValue(rawVal);
  };

  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    headers.forEach((v, k) => setEntry(k, v));
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      setEntry(k, v);
    }
    return out;
  }
  for (const [k, v] of Object.entries(headers)) {
    setEntry(k, v);
  }
  return out;
}

/**
 * Wraps `fetch` so all outgoing request header values are sanitized for ByteString safety
 * before Undici / Web Fetch `new Headers()` validates them.
 */
export function createHeaderSanitizingFetch(
  baseFetch: typeof fetch = fetch,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const mergedHeaders =
      init?.headers !== undefined
        ? sanitizeHttpHeaders(init.headers)
        : typeof Request !== "undefined" && input instanceof Request
          ? sanitizeHttpHeaders(input.headers)
          : undefined;

    if (mergedHeaders === undefined) {
      return baseFetch(input, init);
    }
    return baseFetch(input, {
      ...init,
      headers: mergedHeaders,
    });
  }) as typeof fetch;
}

export const AI_SENSITIVE_HEADER_ENV_KEYS = [
  "GOOGLE_VERTEX_PROJECT",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLIENT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "GEMINI_API_KEY",
  "NVIDIA_API_KEY",
  "OPENROUTER_API_KEY",
  "GROQ_API_KEY",
  "CEREBRAS_API_KEY",
  "MISTRAL_API_KEY",
  "INDI_MODEL_FALLBACK",
  "INDI_AGENT_ENGINE_RESOURCE",
  "VERTEX_MODEL_ARMOR_TEMPLATE",
  "GOOGLE_DOCUMENT_AI_PROCESSOR_ID",
] as const;

/**
 * Request/startup guard that checks AI & Vertex env vars for Unicode ellipsis (`…`)
 * or other non-ASCII / ByteString-incompatible characters and throws a clear error
 * instead of allowing an opaque `ByteString` `TypeError` inside downstream `fetch()`.
 */
export function assertValidAiEnvKeys(
  env: Record<string, string | undefined> = process.env,
  keys: readonly string[] = AI_SENSITIVE_HEADER_ENV_KEYS,
): void {
  const warnings: string[] = [];
  for (const key of keys) {
    const res = sanitizeApiKey(env[key], key, {
      allowNewlines: key === "GOOGLE_PRIVATE_KEY",
    });
    if (res.warning) {
      warnings.push(res.warning);
    }
  }
  if (warnings.length > 0) {
    throw new Error(
      `Invalid AI environment configuration: ${warnings.join(" ")}`,
    );
  }
}

/**
 * Sanitizes API keys / service-account fields read from environment variables.
 * Rejects non-ASCII / ByteString-incompatible characters (e.g. Unicode ellipsis `…`)
 * so `fetch()` header serialization never throws `TypeError: Cannot convert argument to a ByteString`.
 * Never logs or returns the secret value itself—only `envName`.
 */
export function sanitizeApiKey(
  raw: string | undefined | null,
  envName: string,
  options?: { allowNewlines?: boolean },
): SanitizedKeyResult {
  if (raw == null) {
    return { value: null, warning: null };
  }

  let cleaned = String(raw).trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'") && cleaned.length >= 2)
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (options?.allowNewlines) {
    cleaned = cleaned.replace(/\\n/g, "\n").trim();
  }

  if (!cleaned) {
    return { value: null, warning: null };
  }

  for (let i = 0; i < cleaned.length; i++) {
    const code = cleaned.charCodeAt(i);
    if (code > 255) {
      return {
        value: null,
        warning: `${envName} contains invalid non-ASCII character (code ${code}, likely a truncated copy-paste such as '…'). Paste the full ASCII key.`,
      };
    }
    const isAllowedControl =
      options?.allowNewlines === true && (code === 10 || code === 13);
    if (code < 32 && !isAllowedControl) {
      return {
        value: null,
        warning: `${envName} contains unexpected control characters (code ${code}).`,
      };
    }
  }

  return { value: cleaned, warning: null };
}

export type AiErrorCategory =
  | "provider_unavailable"
  | "rate_limited"
  | "transient_overload"
  | "budget_exceeded"
  | "not_configured"
  | "code_bug"
  | "unknown";

export interface CategorizedAiError {
  category: AiErrorCategory;
  message: string;
  requestId?: string;
}

function parseNumericStatus(val: unknown): number | null {
  if (
    typeof val === "number" &&
    Number.isFinite(val) &&
    val >= 100 &&
    val <= 599
  ) {
    return Math.trunc(val);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d{3}$/.test(trimmed)) {
      const n = Number(trimmed);
      if (n >= 100 && n <= 599) return n;
    }
    if (/RESOURCE_EXHAUSTED|TOO_MANY_REQUESTS|RATE_LIMIT/i.test(trimmed)) {
      return 429;
    }
    if (/UNAVAILABLE|OVERLOADED/i.test(trimmed)) {
      return 503;
    }
    if (/NOT_FOUND/i.test(trimmed)) {
      return 404;
    }
  }
  return null;
}

/**
 * Extracts HTTP status codes across AI SDK `AI_APICallError`, Fetch `Response`,
 * Google Vertex/GenAI JSON error payloads, and nested `cause` chains.
 */
export function extractHttpStatusFromError(
  err: unknown,
  visited = new Set<unknown>(),
): number | null {
  if (!err || typeof err !== "object") {
    const s = String(err ?? "");
    const m = /\b(400|401|402|403|404|410|429|500|502|503|504)\b/.exec(s);
    if (m) return Number(m[1]);
    if (
      /RESOURCE_EXHAUSTED|resource\s+exhausted|too\s+many\s+requests|rate\s*limit/i.test(
        s,
      )
    ) {
      return 429;
    }
    if (/UNAVAILABLE|service\s+unavailable|temporarily\s+overloaded/i.test(s)) {
      return 503;
    }
    return null;
  }
  if (visited.has(err)) return null;
  visited.add(err);

  const e = err as {
    statusCode?: unknown;
    status?: unknown;
    code?: unknown;
    message?: unknown;
    responseBody?: unknown;
    response?: { status?: unknown; statusCode?: unknown };
    data?: { error?: { code?: unknown; status?: unknown } };
    error?: { code?: unknown; status?: unknown };
    cause?: unknown;
  };

  const direct =
    parseNumericStatus(e.statusCode) ??
    parseNumericStatus(e.status) ??
    parseNumericStatus(e.response?.status) ??
    parseNumericStatus(e.response?.statusCode) ??
    parseNumericStatus(e.data?.error?.code) ??
    parseNumericStatus(e.data?.error?.status) ??
    parseNumericStatus(e.error?.code) ??
    parseNumericStatus(e.error?.status) ??
    parseNumericStatus(e.code);
  if (direct !== null) return direct;

  if (typeof e.responseBody === "string") {
    const bodyStatus = extractHttpStatusFromError(e.responseBody, visited);
    if (bodyStatus !== null) return bodyStatus;
  }

  if (typeof e.message === "string") {
    const m = /\b(400|401|402|403|404|410|429|500|502|503|504)\b/.exec(
      e.message,
    );
    if (m) return Number(m[1]);
    if (
      /RESOURCE_EXHAUSTED|resource\s+exhausted|too\s+many\s+requests|rate\s*limit/i.test(
        e.message,
      )
    ) {
      return 429;
    }
    if (
      /UNAVAILABLE|service\s+unavailable|temporarily\s+overloaded/i.test(
        e.message,
      )
    ) {
      return 503;
    }
    if (
      /NOT_FOUND|model.*not\s+found|is\s+not\s+found\s+for/i.test(e.message)
    ) {
      return 404;
    }
    if (/\bGone\b/i.test(e.message)) return 410;
  }
  return e.cause ? extractHttpStatusFromError(e.cause, visited) : null;
}

export function extractRetryAfterMs(
  err: unknown,
  now = Date.now(),
  visited = new Set<unknown>(),
): number | null {
  if (!err || typeof err !== "object") return null;
  if (visited.has(err)) return null;
  visited.add(err);

  const e = err as {
    responseHeaders?: Record<string, string | undefined>;
    headers?: Record<string, string | undefined> | Headers;
    response?: { headers?: Record<string, string | undefined> | Headers };
    cause?: unknown;
  };

  const readHeader = (
    bag: Record<string, string | undefined> | Headers | undefined,
  ): string | null => {
    if (!bag) return null;
    if (typeof (bag as Headers).get === "function") {
      return (bag as Headers).get("retry-after");
    }
    for (const [k, v] of Object.entries(bag)) {
      if (k.toLowerCase() === "retry-after" && typeof v === "string") {
        return v;
      }
    }
    return null;
  };

  const raw =
    readHeader(e.responseHeaders) ??
    readHeader(e.headers) ??
    readHeader(e.response?.headers);

  if (raw) {
    const trimmed = raw.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const ms = Math.round(Number(trimmed) * 1000);
      return Math.min(10_000, Math.max(100, ms));
    }
    const targetMs = Date.parse(trimmed);
    if (Number.isFinite(targetMs)) {
      const delta = targetMs - now;
      if (delta > 0) return Math.min(10_000, Math.max(100, delta));
    }
  }

  return e.cause ? extractRetryAfterMs(e.cause, now, visited) : null;
}

/**
 * Classifies an AI runtime or HTTP error into a safe user-facing category and message.
 * Never returns raw generic `"An error occurred"` or exposes secrets/prompts.
 */
export function categorizeAiError(
  err: unknown,
  options?: { isAdmin?: boolean; requestId?: string },
): CategorizedAiError {
  const errObj =
    err && typeof err === "object"
      ? (err as { name?: unknown; code?: unknown; message?: unknown })
      : null;
  const name = typeof errObj?.name === "string" ? errObj.name : "";
  const code = typeof errObj?.code === "string" ? errObj.code : "";
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const safe = redactSensitiveForLogs(raw);
  const requestId = options?.requestId;
  const status = extractHttpStatusFromError(err);

  if (
    name === "AI_InvalidArgumentError" ||
    name === "AI_TypeValidationError" ||
    name === "ZodError" ||
    /AI_InvalidArgumentError|AI_TypeValidationError/i.test(code) ||
    /AI_InvalidArgumentError|AI_TypeValidationError|invalid .*provider options/i.test(
      safe,
    )
  ) {
    return {
      category: "code_bug",
      message: "Scout is temporarily unavailable. Try again in a minute.",
      requestId,
    };
  }

  if (
    /monthly AI usage budget|budget_exceeded|monthly (?:indi|scout) ai token budget/i.test(
      safe,
    )
  ) {
    return {
      category: "budget_exceeded",
      message: "This workspace has reached its monthly AI usage budget.",
      requestId,
    };
  }

  if (
    status === 429 ||
    /429|rate\s*limit|resource[_\s]+exhausted|quota|rpm_exceeded|Too many requests/i.test(
      safe,
    )
  ) {
    return {
      category: "rate_limited",
      message:
        "Scout is handling high demand right now. Try again in a few seconds.",
      requestId,
    };
  }

  if (
    status === 503 ||
    /503|service\s+unavailable|temporarily\s+overloaded/i.test(safe)
  ) {
    return {
      category: "transient_overload",
      message:
        "Scout is experiencing temporary peak load. Please try again in a few seconds.",
      requestId,
    };
  }

  if (
    /contains invalid non-ASCII character|unexpected control characters|Invalid AI environment configuration/i.test(
      safe,
    )
  ) {
    return {
      category: "not_configured",
      message: options?.isAdmin
        ? "An AI provider API key contains invalid/non-ASCII characters (for example a copied '...'). Re-paste the full ASCII key in Vercel Environment Variables."
        : "Scout AI configuration error: an API key contains invalid characters. Ask a workspace admin to re-save the AI provider keys.",
      requestId,
    };
  }

  if (
    /not configured|No AI provider is configured|not enabled for this workspace/i.test(
      safe,
    )
  ) {
    return {
      category: "not_configured",
      message: options?.isAdmin
        ? "AI is not configured for this workspace."
        : "Scout is not enabled for this workspace yet.",
      requestId,
    };
  }

  if (
    status !== null ||
    /400|401|402|403|404|410|500|502|503|504|Gone|ByteString|billing|free trial|welcome credit|model.*not found|provider|fetch|network|timeout|abort|temporarily unavailable|An error occurred/i.test(
      safe,
    )
  ) {
    return {
      category: "provider_unavailable",
      message: "Scout is temporarily unavailable. Try again in a minute.",
      requestId,
    };
  }

  return {
    category: "unknown",
    message: "Scout is temporarily unavailable. Try again in a minute.",
    requestId,
  };
}

export function formatUserFacingAiError(
  err: unknown,
  options?: { isAdmin?: boolean; requestId?: string },
): string {
  const cat = categorizeAiError(err, options);
  return options?.requestId
    ? `${cat.message} [ref: ${options.requestId}]`
    : cat.message;
}

export type UserFacingAiErrorCode =
  | "not_configured"
  | "rate_limited"
  | "quota_exceeded"
  | "network"
  | "timeout"
  | "unauthorized"
  | "context_too_large"
  | "service_unavailable"
  | "unknown";

export interface UserFacingAiError {
  code: UserFacingAiErrorCode;
  title: string;
  message: string;
  requestId: string | null;
  retryable: boolean;
  action?: {
    label: string;
    kind: "retry" | "settings" | "refresh" | "new_chat";
  };
}

export function parseUserFacingAiError(
  rawMessage: string | undefined | null,
): UserFacingAiError {
  const text = (rawMessage ?? "").trim();
  let wireText = text;
  let wireRequestId: string | null = null;

  if (text.startsWith("{")) {
    try {
      const payload = JSON.parse(text) as Record<string, unknown>;
      const nestedError =
        payload.error && typeof payload.error === "object"
          ? (payload.error as Record<string, unknown>)
          : null;
      const candidate =
        typeof payload.errorText === "string"
          ? payload.errorText
          : typeof payload.message === "string"
            ? payload.message
            : typeof payload.error === "string"
              ? payload.error
              : typeof nestedError?.message === "string"
                ? nestedError.message
                : null;
      if (candidate) wireText = candidate;
      for (const key of ["requestId", "request_id", "ref"]) {
        const value = payload[key] ?? nestedError?.[key];
        if (typeof value === "string" && value.trim()) {
          wireRequestId = value.trim();
          break;
        }
      }
    } catch {
      wireText = text;
    }
  }

  const refMatch = /\[ref:\s*([a-zA-Z0-9_-]+)\]\s*$/.exec(wireText);
  const rawCandidateRef =
    refMatch?.[1] ??
    wireRequestId ??
    /(?:^|[\s,{])(?:requestId|request_id|ref)["']?\s*[:=]\s*["']?(req_[a-zA-Z0-9_-]+)/.exec(
      text,
    )?.[1] ??
    null;
  // Never expose a raw entity/chat/company UUID inside the support error ref; keep compact req_* refs only.
  const requestId =
    rawCandidateRef &&
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(rawCandidateRef) &&
    !/^[0-9a-f]{32}$/i.test(rawCandidateRef)
      ? rawCandidateRef
      : null;
  const cleaned = refMatch
    ? wireText.slice(0, refMatch.index).trim()
    : wireText.trim();
  const safe = cleaned.toLowerCase();

  if (
    /not configured|not enabled|no ai provider|missing (api|provider)|api key|provider key/i.test(
      cleaned,
    )
  ) {
    return {
      code: "not_configured",
      title: "Coridawn Scout isn’t set up yet",
      message:
        "AI hasn’t been enabled for this workspace yet. Ask your workspace admin to turn on Scout in Settings to start chatting.",
      requestId,
      retryable: false,
      action: { label: "Open AI settings", kind: "settings" },
    };
  }
  if (
    /402|billing|free trial|quota exceeded|insufficient_quota|payment required|welcome credit/i.test(
      cleaned,
    )
  ) {
    return {
      code: "quota_exceeded",
      title: "Scout is taking a quick breather",
      message:
        "Too many requests came in at once. Wait a few seconds and try again—your books weren’t changed.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  if (
    /429|rate limit|too many requests|rpm_exceeded|resource exhausted/i.test(
      cleaned,
    )
  ) {
    return {
      code: "rate_limited",
      title: "Scout is taking a quick breather",
      message:
        "Too many requests came in at once. Wait a few seconds and try again—your books weren’t changed.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  if (/timeout|timed out|deadline exceeded|aborted/i.test(cleaned)) {
    return {
      code: "timeout",
      title: "Connection interrupted",
      message:
        "We couldn’t reach Scout right now. Check your connection and try again—nothing was lost.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  if (
    /network|fetch failed|failed to fetch|connection|offline/i.test(cleaned)
  ) {
    return {
      code: "network",
      title: "Connection interrupted",
      message:
        "We couldn’t reach Scout right now. Check your connection and try again—nothing was lost.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  if (
    /401|403|unauthorized|unauthenticated|session expired|sign in|invalid api key|permission denied/i.test(
      cleaned,
    )
  ) {
    return {
      code: "unauthorized",
      title: "Your session expired",
      message:
        "Refresh the page or sign in again to continue your conversation with Scout.",
      requestId,
      retryable: false,
      action: { label: "Refresh page", kind: "refresh" },
    };
  }
  if (
    /context length|context window|too many tokens|token limit|maximum context/i.test(
      cleaned,
    )
  ) {
    return {
      code: "context_too_large",
      title: "This conversation got too long",
      message:
        "Start a fresh chat so Scout can respond clearly without hitting context limits.",
      requestId,
      retryable: false,
      action: { label: "Start new chat", kind: "new_chat" },
    };
  }
  if (
    /503|service unavailable|temporarily overloaded|temporarily unavailable/i.test(
      cleaned,
    )
  ) {
    return {
      code: "service_unavailable",
      title: "Scout ran into a snag",
      message:
        "Something went wrong while preparing your reply. Nothing in your books was changed—please try again.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  if (!cleaned || /^an error occurred\.?$/.test(safe)) {
    return {
      code: "unknown",
      title: "Scout ran into a snag",
      message:
        "Something went wrong while preparing your reply. Nothing in your books was changed—please try again.",
      requestId,
      retryable: true,
      action: { label: "Try again", kind: "retry" },
    };
  }
  return {
    code: "unknown",
    title: "Scout ran into a snag",
    message:
      "Something went wrong while preparing your reply. Nothing in your books was changed—please try again.",
    requestId,
    retryable: true,
    action: { label: "Try again", kind: "retry" },
  };
}

/**
 * Maps raw LLM / HTTP provider failures into concise, actionable admin/diagnostic strings
 * without leaking secret values or stack traces.
 */
export function classifyAiProviderError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const safe = redactSensitiveForLogs(raw);

  if (
    /ByteString|non-ASCII|invalid character.*header|unexpected control characters|Invalid AI environment configuration/i.test(
      safe,
    )
  ) {
    return "An AI provider API key contains invalid/non-ASCII characters (for example a copied '…'). Re-paste the full key in Vercel Environment Variables.";
  }
  if (
    /402|payment required|billing|free trial|welcome credit|trial credit|insufficient_quota|BILLING_DISABLED/i.test(
      safe,
    )
  ) {
    return "Google Cloud Gemini Platform / AI provider requires an active paid billing account (free trial credits no longer apply) or sufficient credits. Verify billing or rely on the NVIDIA NIM fallback.";
  }
  if (
    /401|unauthorized|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED|invalid_grant/i.test(
      safe,
    )
  ) {
    return "AI provider authentication failed. Check the configured API key or Google service account credentials in Settings → AI & Integrations.";
  }
  if (
    /404|model.*not found|not found for api version|unknown model/i.test(safe)
  ) {
    return "The configured AI model ID was not found (404). Update the model override or remove invalid model suffixes in Vercel Environment Variables.";
  }
  if (/429|rate\s*limit|resource_exhausted|quota/i.test(safe)) {
    return "Scout is handling high AI request volume right now (rate limit). Please retry in a few seconds.";
  }
  if (/not configured|No AI provider is configured/i.test(safe)) {
    return "No live AI provider is active yet. Configure Vertex AI, GEMINI_API_KEY, or NVIDIA_API_KEY in Vercel Environment Variables.";
  }
  return "Scout couldn't complete that request cleanly. Please try again.";
}

/** Inspects environment variables and returns safe non-secret diagnostics for Settings UI & health routes. */
export function getAiProviderDiagnostics(
  env: Record<string, string | undefined> = process.env,
): AiProviderDiagnostics {
  const warnings: string[] = [];

  const vertexProjectName = env.GOOGLE_VERTEX_PROJECT
    ? "GOOGLE_VERTEX_PROJECT"
    : "GOOGLE_CLOUD_PROJECT";
  const vertexProject = sanitizeApiKey(
    env.GOOGLE_VERTEX_PROJECT ?? env.GOOGLE_CLOUD_PROJECT,
    vertexProjectName,
  );
  const clientEmail = sanitizeApiKey(
    env.GOOGLE_CLIENT_EMAIL,
    "GOOGLE_CLIENT_EMAIL",
  );
  const privateKey = sanitizeApiKey(
    env.GOOGLE_PRIVATE_KEY,
    "GOOGLE_PRIVATE_KEY",
    {
      allowNewlines: true,
    },
  );
  const gemini = sanitizeApiKey(env.GEMINI_API_KEY, "GEMINI_API_KEY");
  const nvidia = sanitizeApiKey(env.NVIDIA_API_KEY, "NVIDIA_API_KEY");
  const openrouter = sanitizeApiKey(
    env.OPENROUTER_API_KEY,
    "OPENROUTER_API_KEY",
  );
  const docAiProc = sanitizeApiKey(
    env.GOOGLE_DOCUMENT_AI_PROCESSOR_ID,
    "GOOGLE_DOCUMENT_AI_PROCESSOR_ID",
  );
  const agentEngine = sanitizeApiKey(
    env.INDI_AGENT_ENGINE_RESOURCE,
    "INDI_AGENT_ENGINE_RESOURCE",
  );
  const armorTemplate = sanitizeApiKey(
    env.VERTEX_MODEL_ARMOR_TEMPLATE,
    "VERTEX_MODEL_ARMOR_TEMPLATE",
  );
  const mapsServer = sanitizeApiKey(
    env.GOOGLE_MAPS_SERVER_API_KEY,
    "GOOGLE_MAPS_SERVER_API_KEY",
  );

  for (const r of [
    vertexProject,
    clientEmail,
    privateKey,
    gemini,
    nvidia,
    openrouter,
    docAiProc,
    agentEngine,
    armorTemplate,
    mapsServer,
  ]) {
    if (r.warning) warnings.push(r.warning);
  }

  const vertexWarning =
    vertexProject.warning || clientEmail.warning || privateKey.warning;
  const vertexActive = Boolean(
    vertexProject.value && clientEmail.value && privateKey.value,
  );
  const vertexPartial = Boolean(
    vertexProject.value || clientEmail.value || privateKey.value,
  );
  const adkEnabled = env.INDI_ADK_ENABLED !== "false";
  const adkActive = adkEnabled && (vertexActive || Boolean(gemini.value));
  const cloudTraceEnabled = env.INDI_CLOUD_TRACE_ENABLED === "true";

  const providers: ProviderDiagnosticEntry[] = [
    {
      id: "vertex",
      label: "Gemini 4 Hydrogen (Global ADC)",
      status: vertexWarning
        ? "invalid"
        : vertexActive
          ? "active"
          : vertexPartial
            ? "invalid"
            : "unconfigured",
      detail: vertexWarning
        ? vertexWarning
        : vertexActive
          ? `Project ${vertexProject.value} · Endpoint ${env.INDI_VERTEX_CHAT_LOCATION?.trim() || "global"} · Primary ${env.INDI_MODEL_SMART?.trim() || "gemini-4-hydrogen"} (audit ${env.INDI_MODEL_AUDIT?.trim() || "gemini-4-hydrogen"}) · Implicit prefix caching`
          : vertexPartial
            ? "Incomplete Gemini Platform ADC config: set GOOGLE_CLOUD_PROJECT (or GOOGLE_VERTEX_PROJECT), GOOGLE_CLIENT_EMAIL, and GOOGLE_PRIVATE_KEY."
            : "Set GOOGLE_CLOUD_PROJECT, GOOGLE_CLIENT_EMAIL, and GOOGLE_PRIVATE_KEY (paid GCP billing required; org policies may disallow API keys).",
    },
    {
      id: "adk",
      label: "ADK Multi-Agent Runtime (@google/adk)",
      status: !adkEnabled
        ? "unconfigured"
        : adkActive
          ? "active"
          : "unconfigured",
      detail: !adkEnabled
        ? "Disabled via INDI_ADK_ENABLED=false (using Vercel AI SDK failover)."
        : adkActive
          ? "IndiOrchestratorAgent -> LedgerVoucher, GstStatutory, InventoryStock, ReportStudio subagents active."
          : "Standby (falls back to Vercel AI SDK / NVIDIA NIM until Vertex ADC or GEMINI_API_KEY is set).",
    },
    {
      id: "memoryBank",
      label: "Gemini Platform Memory Bank",
      status: agentEngine.warning
        ? "invalid"
        : agentEngine.value && vertexActive
          ? "active"
          : "unconfigured",
      detail:
        agentEngine.warning ??
        (agentEngine.value && vertexActive
          ? "Vertex Agent Engine Sessions & Memory Bank synced per companyId."
          : "Optional: set INDI_AGENT_ENGINE_RESOURCE (local tenant-isolated memory fallback active)."),
    },
    {
      id: "modelArmor",
      label: "Google Cloud Model Armor",
      status: armorTemplate.warning
        ? "invalid"
        : armorTemplate.value && vertexActive
          ? "active"
          : "unconfigured",
      detail:
        armorTemplate.warning ??
        (armorTemplate.value && vertexActive
          ? "Managed prompt & OCR safety screening enabled."
          : "Optional: set VERTEX_MODEL_ARMOR_TEMPLATE (local guardrail fallback active)."),
    },
    {
      id: "cloudTrace",
      label: "Cloud Trace Observability",
      status:
        cloudTraceEnabled && vertexActive
          ? "active"
          : cloudTraceEnabled
            ? "invalid"
            : "unconfigured",
      detail:
        cloudTraceEnabled && vertexActive
          ? "Exporting ADK & agent spans to Google Cloud Trace."
          : cloudTraceEnabled
            ? "INDI_CLOUD_TRACE_ENABLED=true requires Vertex ADC credentials."
            : "Optional: set INDI_CLOUD_TRACE_ENABLED=true for GCP Trace spans.",
    },
    {
      id: "gemini",
      label: "Google Gemini API",
      status: gemini.warning
        ? "invalid"
        : gemini.value
          ? "active"
          : "unconfigured",
      detail:
        gemini.warning ??
        (gemini.value
          ? "Configured for Smart Capture, SQL Refiner, and autofill."
          : "Optional: set GEMINI_API_KEY."),
    },
    {
      id: "nvidia",
      label: "NVIDIA NIM",
      status: nvidia.warning
        ? "invalid"
        : nvidia.value
          ? "active"
          : "unconfigured",
      detail:
        nvidia.warning ??
        (nvidia.value
          ? "Configured for fast search, Sidekick Pal, and Indigo failover."
          : "Optional: set NVIDIA_API_KEY."),
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      status: openrouter.warning
        ? "invalid"
        : openrouter.value
          ? "active"
          : "unconfigured",
      detail:
        openrouter.warning ??
        (openrouter.value
          ? "Configured as extra fallback tier."
          : "Optional: set OPENROUTER_API_KEY."),
    },
    {
      id: "documentAi",
      label: "Google Cloud Document AI",
      status:
        docAiProc.warning || vertexWarning
          ? "invalid"
          : docAiProc.value && vertexActive
            ? "active"
            : "unconfigured",
      detail:
        docAiProc.warning ??
        (docAiProc.value && vertexActive
          ? `Invoice Parser active (${env.GOOGLE_DOCUMENT_AI_LOCATION?.trim() || "us"}).`
          : docAiProc.value
            ? "Requires Vertex service account credentials to mint access tokens."
            : "Optional: set GOOGLE_DOCUMENT_AI_PROCESSOR_ID for high-precision OCR."),
    },
    {
      id: "googleMaps",
      label: "Google Maps Platform",
      status: mapsServer.warning
        ? "invalid"
        : mapsServer.value
          ? "active"
          : "unconfigured",
      detail:
        mapsServer.warning ??
        (mapsServer.value
          ? "Places Autocomplete, PIN -> GST State mapping, and E-Way Routes distance active."
          : "Optional: set GOOGLE_MAPS_SERVER_API_KEY."),
    },
  ];

  const anyChatProviderActive = Boolean(
    vertexActive || gemini.value || nvidia.value || openrouter.value,
  );

  return { anyChatProviderActive, warnings, providers };
}
