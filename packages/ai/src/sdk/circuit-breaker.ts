import { createHash } from "node:crypto";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const TWO_MINUTES_MS = 2 * 60 * 1000;

export interface ProviderCircuitState {
  key: string;
  openUntilMs: number | null;
  openUntilEnvChange: boolean;
  envFingerprint: string | null;
  transientCount: number;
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
export function isCodeBugError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return typeof err === "string" && /invalid .*provider options/i.test(err);
  }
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
  return e.cause ? isCodeBugError(e.cause) : false;
}

export function extractHttpStatusFromError(err: unknown): number | null {
  if (!err || typeof err !== "object") {
    const s = String(err ?? "");
    const m = /\b(400|401|402|403|404|410|429|500|502|503|504)\b/.exec(s);
    return m ? Number(m[1]) : null;
  }
  const e = err as {
    statusCode?: unknown;
    status?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  if (typeof e.statusCode === "number") return e.statusCode;
  if (typeof e.status === "number") return e.status;
  if (typeof e.message === "string") {
    const m = /\b(400|401|402|403|404|410|429|500|502|503|504)\b/.exec(
      e.message,
    );
    if (m) return Number(m[1]);
    if (/\bGone\b/i.test(e.message)) return 410;
  }
  return e.cause ? extractHttpStatusFromError(e.cause) : null;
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
      circuits.delete(key);
      return false;
    }
    return true;
  }

  return false;
}

export function recordProviderSuccess(provider: string, modelId: string): void {
  circuits.delete(circuitKey(provider, modelId));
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
      lastStatus: status,
    });
    return { opened: true, retryableOnce: false };
  }

  // Transient rate-limit / server error: allow 1 retry, then open for 2 minutes
  if (status === 429 || (status !== null && status >= 500)) {
    const prev = circuits.get(key);
    const nextCount = (prev?.transientCount ?? 0) + 1;
    if (nextCount === 1) {
      circuits.set(key, {
        key,
        openUntilMs: null,
        openUntilEnvChange: false,
        envFingerprint: null,
        transientCount: 1,
        lastStatus: status,
      });
      return { opened: false, retryableOnce: true };
    }
    circuits.set(key, {
      key,
      openUntilMs: now + TWO_MINUTES_MS,
      openUntilEnvChange: false,
      envFingerprint: null,
      transientCount: nextCount,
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
