import type { AppRole, EnvLike } from "./urls";

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
].join("; ");

export function buildHstsHeaderValue(
  env: EnvLike = process.env,
): string | null {
  if (env.VERCEL !== "1" && env.FORCE_HSTS !== "1") {
    return null;
  }
  const parsedAge = Number.parseInt(env.HSTS_MAX_AGE ?? "300", 10);
  const maxAge = Number.isFinite(parsedAge) && parsedAge >= 0 ? parsedAge : 300;
  let value = `max-age=${maxAge}`;
  if (env.HSTS_INCLUDE_SUBDOMAINS === "1") {
    value += "; includeSubDomains";
    if (env.HSTS_PRELOAD === "1" && maxAge >= 31536000) {
      value += "; preload";
    }
  }
  return value;
}

export function buildSecurityHeaders(
  role: AppRole,
  env: EnvLike = process.env,
): SecurityHeaderEntry[] {
  const headers: SecurityHeaderEntry[] = [
    {
      key: "Content-Security-Policy",
      value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
    },
    {
      key: "Content-Security-Policy-Report-Only",
      value: CSP_REPORT_ONLY,
    },
    {
      key: "Permissions-Policy",
      value:
        role === "app"
          ? "camera=(self), geolocation=(), microphone=()"
          : "camera=(), geolocation=(), microphone=()",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
    {
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin",
    },
  ];

  const hsts = buildHstsHeaderValue(env);
  if (hsts) {
    headers.push({
      key: "Strict-Transport-Security",
      value: hsts,
    });
  }

  return headers;
}

function readHeaderValue(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string,
): string | null {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const rec = headers as Record<string, string | string[] | undefined>;
  const raw = rec[name] ?? rec[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? null;
  return raw ?? null;
}

function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || !/^[0-9a-fA-F:.]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Resolves the client IP address safely:
 * - Only trusts Cloudflare's `CF-Connecting-IP` when `TRUST_CLOUDFLARE_PROXY=1`.
 * - Falls back to `X-Real-IP` / first hop of `X-Forwarded-For`.
 */
export function getTrustedClientIp(
  headers: Headers | Record<string, string | string[] | undefined>,
  env: EnvLike = process.env,
): string | null {
  const trustCf =
    env.TRUST_CLOUDFLARE_PROXY === "1" || env.TRUST_CLOUDFLARE_PROXY === "true";
  if (trustCf) {
    const cfIp = sanitizeIp(readHeaderValue(headers, "cf-connecting-ip"));
    if (cfIp) return cfIp;
  }

  const fwd = readHeaderValue(headers, "x-forwarded-for");
  if (fwd) {
    const first = sanitizeIp(fwd.split(",")[0]);
    if (first) return first;
  }

  return sanitizeIp(readHeaderValue(headers, "x-real-ip"));
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkInMemoryRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000,
  now = Date.now(),
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  if (rateBuckets.size > 1024) {
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, limit - 1),
    };
  }
  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      ),
      remaining: 0,
    };
  }
  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, limit - existing.count),
  };
}

const SENSITIVE_KEY_PATTERN =
  /^(?:password|pass|passwd|secret|token|api[-_]?key|authorization|cookie|set[-_]?cookie|private[-_]?key|client[-_]?secret|session[-_]?token|refresh[-_]?token|webhook[-_]?secret|cron[-_]?secret)$/i;

export function redactSensitiveText(input: string): string {
  return input
    .replace(/(postgres(?:ql)?:\/\/[^:\s/]+:)([^@\s]+)(@)/gi, "$1[REDACTED]$3")
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}\b/gi, "$1[REDACTED]")
    .replace(/\b(?:re|sk|whsec|AIza)[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(
      /((?:indisoftpro\.session_token|__Secure-indisoftpro\.session_token)=)([^;\s]+)/g,
      "$1[REDACTED]",
    );
}

export function redactLogValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[TRUNCATED]";
  if (typeof value === "string") return redactSensitiveText(value);
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveText(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactLogValue(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = redactLogValue(v, depth + 1);
    }
  }
  return out;
}
