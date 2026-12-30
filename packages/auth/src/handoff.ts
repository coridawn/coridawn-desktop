import {
  type EnvLike,
  getAllowedOrigins,
  resolveUrls,
  validateReturnTo,
} from "@coridawn/config/urls";
import { getAuthRuntimeConfig, type AuthRuntimeConfig } from "./config";

export const LANE_A_LOCAL_PORTS = {
  app: 3310,
  accounts: 3311,
  postgres: 54341,
} as const;

export interface HandoffValidationResult {
  ok: boolean;
  url: string;
  reason?: string;
}

export interface SessionCookieHandoffSpec {
  runtime: AuthRuntimeConfig;
  cookieNamePrefix: string;
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  domain?: string;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    LOOPBACK_HOSTS.has(lower) ||
    lower === "localtest.me" ||
    lower.endsWith(".localtest.me")
  );
}

/**
 * Computes the allowlisted origins for cross-subdomain auth handoff.
 * In non-production / local dev, explicitly supports the configured app/accounts
 * origins and optional local dev ports without permitting arbitrary external hosts.
 */
export function getHandoffAllowedOrigins(
  env: EnvLike = process.env,
): Set<string> {
  const allowed = getAllowedOrigins(env);
  const resolved = resolveUrls(env);
  const isStrictProduction =
    env.NODE_ENV === "production" &&
    env.QA_MODE !== "1" &&
    env.QA_MODE !== "true" &&
    env.E2E_TEST_MODE !== "1" &&
    !isLoopbackHost(new URL(resolved.appOrigin).hostname) &&
    !isLoopbackHost(new URL(resolved.accountsOrigin).hostname);

  if (!isStrictProduction) {
    for (const port of [
      LANE_A_LOCAL_PORTS.app,
      LANE_A_LOCAL_PORTS.accounts,
      3000,
      3001,
    ]) {
      allowed.add(`http://localhost:${port}`);
      allowed.add(`http://127.0.0.1:${port}`);
    }
  }

  return allowed;
}

function containsEncodedRedirectBypass(value: string): boolean {
  if (/[\r\n\0]/.test(value)) return true;

  // Reject single- or double-encoded slashes, backslashes, or CRLF vectors
  const lower = value.toLowerCase();
  if (
    lower.includes("%0d") ||
    lower.includes("%0a") ||
    lower.includes("%00") ||
    lower.includes("%5c")
  ) {
    return true;
  }

  let decoded = value;
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return true;
    }
    if (
      /[\r\n\0]/.test(decoded) ||
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      decoded.includes("\\")
    ) {
      return true;
    }
    if (/^(?:javascript|data|vbscript):/i.test(decoded.trim())) {
      return true;
    }
  }

  return false;
}

/**
 * Validates cross-subdomain return_to / next redirects between `apps/accounts`
 * (`accounts.coridawn.com`) and `apps/app` (`app.coridawn.com`).
 * Fails closed to the safe fallback URL whenever validation fails.
 */
export function resolveCrossSubdomainHandoff(
  candidate: string | null | undefined,
  env: EnvLike = process.env,
  options?: {
    fallbackUrl?: string;
    relativeBaseUrl?: string;
    allowedOrigins?: Set<string>;
  },
): HandoffValidationResult {
  const resolved = resolveUrls(env);
  const relativeBase = options?.relativeBaseUrl ?? resolved.appUrl;
  const fallback =
    options?.fallbackUrl ?? new URL("/", resolved.appUrl).toString();
  const allowedOrigins =
    options?.allowedOrigins ?? getHandoffAllowedOrigins(env);

  if (
    candidate === null ||
    candidate === undefined ||
    candidate.trim() === ""
  ) {
    return { ok: true, url: fallback };
  }

  const trimmed = candidate.trim();

  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) {
    return {
      ok: false,
      url: fallback,
      reason: "Dangerous URI scheme rejected.",
    };
  }

  if (containsEncodedRedirectBypass(trimmed)) {
    return {
      ok: false,
      url: fallback,
      reason: "Encoded or control-character redirect vector rejected.",
    };
  }

  // Enforce strict origin match when absolute URL is provided
  if (!trimmed.startsWith("/")) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        ok: false,
        url: fallback,
        reason: "Malformed redirect URL rejected.",
      };
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        url: fallback,
        reason: "Non-HTTP(S) redirect protocol rejected.",
      };
    }
    if (parsed.username || parsed.password) {
      return {
        ok: false,
        url: fallback,
        reason: "Redirect URL with embedded credentials rejected.",
      };
    }
    if (!allowedOrigins.has(parsed.origin)) {
      return {
        ok: false,
        url: fallback,
        reason: `Redirect origin '${parsed.origin}' is not allowlisted.`,
      };
    }
  }

  const validated = validateReturnTo(
    trimmed,
    fallback,
    allowedOrigins,
    relativeBase,
  );
  if (!validated.valid) {
    return {
      ok: false,
      url: fallback,
      reason: "Redirect target failed allowlist validation.",
    };
  }

  return { ok: true, url: validated.url };
}

/**
 * Builds a safe accounts sign-in redirect URL carrying a validated `return_to` target.
 */
export function buildAccountsSignInRedirectUrl(
  returnTo: string | null | undefined,
  env: EnvLike = process.env,
): string {
  const resolved = resolveUrls(env);
  const handoff = resolveCrossSubdomainHandoff(returnTo, env, {
    fallbackUrl: new URL("/", resolved.appUrl).toString(),
    relativeBaseUrl: resolved.appUrl,
  });

  const signInUrl = new URL("/sign-in", resolved.accountsUrl);
  signInUrl.searchParams.set("return_to", handoff.url);
  return signInUrl.toString();
}

/**
 * Builds the canonical cross-subdomain cookie handoff specification
 * shared by `apps/accounts` and `apps/app`.
 */
export function buildSessionCookieHandoffSpec(
  env: NodeJS.ProcessEnv,
  appUrlValue: string,
  accountsUrlValue: string,
): SessionCookieHandoffSpec {
  const runtime = getAuthRuntimeConfig(env, appUrlValue, accountsUrlValue);
  return {
    runtime,
    cookieNamePrefix: "indisoftpro",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: runtime.useSecureCookies,
    ...(runtime.crossSubDomainCookies.enabled &&
    runtime.crossSubDomainCookies.domain
      ? { domain: `.${runtime.crossSubDomainCookies.domain}` }
      : {}),
  };
}
