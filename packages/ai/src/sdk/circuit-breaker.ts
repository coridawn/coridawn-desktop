import { createHash } from "node:crypto";
export {
  extractHttpStatusFromError,
  extractRetryAfterMs,
} from "../env-sanitize";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const SHORT_CIRCUIT_OPEN_MS = 45 * 1000;
const LONG_CIRCUIT_OPEN_MS = 2 * 60 * 1000;
const TRANSIENT_WINDOW_MS = 30 * 1000;
const MAX_TRANSIENT_RETRIES_IN_WINDOW = 2;

export interface ProviderCircuitState {
  key: string;
  openUntilMs: number | null;
  openUntilEnvChange: boolean;
  envFingerprint: string | null;
  transientCount: number;
  transientTimestamps: number[];
  tripCount: number;
  lastStatus: number | null;
}

const circuits = new Map<string, ProviderCircuitState>();

export function getProviderEnvFingerprint(
  env: Record<string, string | undefined> = process.env,
): string {
  const material = [
    env.GOOGLE_CLOUD_PROJECT ?? env.GOOGLE_VERTEX_PROJECT ?? "",
    env.GOOGLE_CLIENT_EMAIL ?? "",
    env.GOOGLE_PRIVATE_KEY ?? "",
    env.NVIDIA_API_KEY ?? "",
    env.INDI_MODEL_FALLBACK ?? "",
    env.GEMINI_API_KEY ?? "",
  ].join("|");
  return createHash("sha256").update(material).digest("hex").slice(0, 16);
}

/**
 * Identifies code/schema validation bugs that must fail fast without retrying or falling back.
 */
export function isCodeBugError(
  err: unknown,
  visited = new Set<unknown>(),
): boolean {
  if (!err || typeof err !== "object") {
    return typeof err === "string" && /invalid .*provider options/i.test(err);
  }
  if (visited.has(err)) return false;
  visited.add(err);
  const e = err as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  const name = typeof e.name === "string" ? e.name : "";
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message : "";
  if (
    name === "AI_InvalidArgumentError" ||
    name === "AI_TypeValidationError" ||
    name === "ZodError" ||
    /AI_InvalidArgumentError|AI_TypeValidationError/.test(code) ||
    /invalid .*provider options/i.test(msg)
  ) {
    return true;
  }
  return e.cause ? isCodeBugError(e.cause, visited) : false;
}

function circuitKey(provider: string, modelId: string): string {
  return `${provider}:${modelId}`;
}

export function isCircuitOpen(
  provider: string,
  modelId: string,
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
): boolean {
  const key = circuitKey(provider, modelId);
  const state = circuits.get(key);
  if (!state) return false;

  if (state.openUntilEnvChange) {
    const currentFp = getProviderEnvFingerprint(env);
    if (state.envFingerprint && state.envFingerprint !== currentFp) {
      circuits.delete(key);
      return false;
    }
    return true;
  }

  if (state.openUntilMs !== null) {
    if (now >= state.openUntilMs) {
      circuits.set(key, {
        ...state,
        openUntilMs: null,
        transientTimestamps: [],
        transientCount: 0,
      });
      return false;
    }
    return true;
  }

  return false;
}

export function recordProviderSuccess(provider: string, modelId: string): void {
  circuits.delete(circuitKey(provider, modelId));
}

export const SHORT_MODEL_COOLDOWN_MS = 25 * 1000;

/**
 * Immediately places a model in a short cooldown (default 25s) after a rate-limit
 * failover so subsequent steps in the same turn bypass it without hitting 429 twice.
 */
export function markModelCooldown(
  provider: string,
  modelId: string,
  cooldownMs: number = SHORT_MODEL_COOLDOWN_MS,
  status: number | null = 429,
  now = Date.now(),
): void {
  const key = circuitKey(provider, modelId);
  const prev = circuits.get(key);
  circuits.set(key, {
    key,
    openUntilMs: Math.max(prev?.openUntilMs ?? 0, now + cooldownMs),
    openUntilEnvChange: false,
    envFingerprint: null,
    transientCount: (prev?.transientCount ?? 0) + 1,
    transientTimestamps: prev?.transientTimestamps ?? [],
    tripCount: (prev?.tripCount ?? 0) + 1,
    lastStatus: status,
  });
}

export function recordProviderFailure(
  provider: string,
  modelId: string,
  status: number | null,
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
): { opened: boolean; retryableOnce: boolean } {
  const key = circuitKey(provider, modelId);

  // Permanent not-found / gone: open for 24h immediately, never retry
  if (status === 404 || status === 410) {
    circuits.set(key, {
      key,
      openUntilMs: now + TWENTY_FOUR_HOURS_MS,
      openUntilEnvChange: false,
      envFingerprint: null,
      transientCount: 0,
      transientTimestamps: [],
      tripCount: 1,
      lastStatus: status,
    });
    return { opened: true, retryableOnce: false };
  }

  // Permanent auth/permission failure: open until env changes, never retry
  if (status === 401 || status === 403) {
    circuits.set(key, {
      key,
      openUntilMs: null,
      openUntilEnvChange: true,
      envFingerprint: getProviderEnvFingerprint(env),
      transientCount: 0,
      transientTimestamps: [],
      tripCount: 1,
      lastStatus: status,
    });
    return { opened: true, retryableOnce: false };
  }

  // Transient rate-limit / overload / server error: 30s sliding window, allow up to 2 retries then trip
  if (status === 429 || (status !== null && status >= 500)) {
    const prev = circuits.get(key);
    const windowHits = (prev?.transientTimestamps ?? []).filter(
      (ts) => now - ts <= TRANSIENT_WINDOW_MS,
    );
    windowHits.push(now);

    if (windowHits.length <= MAX_TRANSIENT_RETRIES_IN_WINDOW) {
      circuits.set(key, {
        key,
        openUntilMs: null,
        openUntilEnvChange: false,
        envFingerprint: null,
        transientCount: windowHits.length,
        transientTimestamps: windowHits,
        tripCount: prev?.tripCount ?? 0,
        lastStatus: status,
      });
      return { opened: false, retryableOnce: true };
    }

    const nextTripCount = (prev?.tripCount ?? 0) + 1;
    const openDurationMs =
      nextTripCount > 1 ? LONG_CIRCUIT_OPEN_MS : SHORT_CIRCUIT_OPEN_MS;
    circuits.set(key, {
      key,
      openUntilMs: now + openDurationMs,
      openUntilEnvChange: false,
      envFingerprint: null,
      transientCount: windowHits.length,
      transientTimestamps: windowHits,
      tripCount: nextTripCount,
      lastStatus: status,
    });
    return { opened: true, retryableOnce: false };
  }

  return { opened: false, retryableOnce: false };
}

export function getCircuitState(
  provider: string,
  modelId: string,
): ProviderCircuitState | null {
  return circuits.get(circuitKey(provider, modelId)) ?? null;
}

export function resetCircuitBreakersForTests(): void {
  circuits.clear();
}
