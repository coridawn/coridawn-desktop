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
