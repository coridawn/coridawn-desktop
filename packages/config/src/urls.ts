export type AppRole = "web" | "accounts" | "app";

export interface ResolvedUrls {
  rootDomain: string | null;
  wwwUrl: string;
  accountsUrl: string;
  appUrl: string;
  wwwOrigin: string;
  accountsOrigin: string;
  appOrigin: string;
}

export type EnvLike = Record<string, string | undefined>;

const DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export function normalizeRootDomain(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  let clean = raw.trim().toLowerCase();
  if (!clean) return null;
  clean = clean.replace(/^https?:\/\//, "");
  clean = clean.replace(/\/.*$/, "");
  clean = clean.replace(/:\d+$/, "");
  clean = clean.replace(/^\*?\./, "");
  if (!clean) return null;
  if (clean === "localhost" || DOMAIN_REGEX.test(clean)) {
    return clean;
  }
  throw new Error(
    `Invalid ROOT_DOMAIN "${raw}": must be a bare domain like example.test (no scheme, path, or port).`,
  );
}

function pickScheme(rootDomain: string, envObj: EnvLike): "http" | "https" {
  const override = envObj.URL_SCHEME?.trim().toLowerCase();
  if (override === "http" || override === "https") return override;
  if (
    rootDomain === "localhost" ||
    rootDomain === "localtest.me" ||
    rootDomain.endsWith(".localtest.me")
  ) {
    return "http";
  }
  return "https";
}

function cleanBaseUrl(raw: string, label: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("invalid protocol");
    }
    return trimmed;
  } catch {
    throw new Error(`${label} must be a valid URL (received "${raw}").`);
  }
}

export function resolveUrls(envObj: EnvLike = process.env): ResolvedUrls {
  const rootDomain = normalizeRootDomain(
    envObj.ROOT_DOMAIN ?? envObj.NEXT_PUBLIC_ROOT_DOMAIN,
  );
  const scheme = rootDomain ? pickScheme(rootDomain, envObj) : "http";

  const rawWww =
    envObj.WWW_ORIGIN ??
    envObj.WWW_URL ??
    envObj.NEXT_PUBLIC_WWW_URL ??
    (rootDomain ? `${scheme}://www.${rootDomain}` : "http://localhost:3002");

  const rawAccounts =
    envObj.ACCOUNTS_ORIGIN ??
    envObj.ACCOUNTS_URL ??
    envObj.NEXT_PUBLIC_ACCOUNTS_URL ??
    (rootDomain
      ? `${scheme}://accounts.${rootDomain}`
      : "http://localhost:3001");

  const rawApp =
    envObj.APP_ORIGIN ??
    envObj.APP_URL ??
    envObj.NEXT_PUBLIC_APP_URL ??
    (rootDomain ? `${scheme}://app.${rootDomain}` : "http://localhost:3000");

  const wwwBase = cleanBaseUrl(rawWww, "WWW_URL");
  const accountsBase = cleanBaseUrl(rawAccounts, "ACCOUNTS_URL");
  const appBase = cleanBaseUrl(rawApp, "APP_URL");

  return {
    rootDomain,
    wwwUrl: wwwBase,
    accountsUrl: accountsBase,
    appUrl: appBase,
    wwwOrigin: new URL(wwwBase).origin,
    accountsOrigin: new URL(accountsBase).origin,
    appOrigin: new URL(appBase).origin,
  };
}

const initialUrls = resolveUrls(process.env);

export const ROOT_DOMAIN = initialUrls.rootDomain;
export const WWW_URL = initialUrls.wwwUrl;
export const ACCOUNTS_URL = initialUrls.accountsUrl;
export const APP_URL = initialUrls.appUrl;
export const WWW_ORIGIN = initialUrls.wwwOrigin;
export const ACCOUNTS_ORIGIN = initialUrls.accountsOrigin;
export const APP_ORIGIN = initialUrls.appOrigin;

export function getAllowedOrigins(envObj: EnvLike = process.env): Set<string> {
  const resolved = resolveUrls(envObj);
  const origins = new Set<string>([
    resolved.wwwOrigin,
    resolved.accountsOrigin,
    resolved.appOrigin,
  ]);
  if (resolved.rootDomain) {
    const scheme = new URL(resolved.wwwOrigin).protocol;
    origins.add(`${scheme}//${resolved.rootDomain}`);
  }
  const extra = envObj.TRUSTED_ORIGINS ?? "";
  for (const part of extra.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // ignore invalid origin entries
    }
  }
  return origins;
}

export function extractHostname(
  hostHeader: string | null | undefined,
): string | null {
  if (!hostHeader) return null;
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed || /[\s/\\@?]/.test(trimmed)) return null;
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    if (end <= 1) return null;
    const after = trimmed.slice(end + 1);
    if (after && !/^:\d+$/.test(after)) return null;
    return trimmed.slice(1, end);
  }
  const parts = trimmed.split(":");
  if (parts.length > 2) return null;
  if (parts.length === 2 && !/^\d+$/.test(parts[1] ?? "")) return null;
  const host = parts[0]?.replace(/\.$/, "") ?? "";
  return host || null;
}

export function isAllowedHost(
  hostHeader: string | null | undefined,
  role: AppRole,
  envObj: EnvLike = process.env,
): boolean {
  const hostname = extractHostname(hostHeader);
  if (!hostname) return false;

  const resolved = resolveUrls(envObj);
  const expected = new Set<string>();

  if (role === "web") {
    expected.add(new URL(resolved.wwwOrigin).hostname.toLowerCase());
    if (resolved.rootDomain) expected.add(resolved.rootDomain);
  } else if (role === "accounts") {
    expected.add(new URL(resolved.accountsOrigin).hostname.toLowerCase());
  } else {
    expected.add(new URL(resolved.appOrigin).hostname.toLowerCase());
  }

  for (const extra of (envObj.EXTRA_ALLOWED_HOSTS ?? "").split(",")) {
    const h = extractHostname(extra);
    if (h) expected.add(h);
  }

  if (expected.has(hostname)) {
    return true;
  }

  const isNonProd =
    envObj.NODE_ENV !== "production" ||
    envObj.QA_MODE === "1" ||
    envObj.QA_MODE === "true" ||
    envObj.E2E_TEST_MODE === "1";

  if (
    isNonProd &&
    (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1")
  ) {
    return true;
  }

  if (
    envObj.ALLOW_PREVIEW_HOSTS === "1" &&
    hostname.endsWith(".vercel.app") &&
    hostname.length > ".vercel.app".length
  ) {
    return true;
  }

  return false;
}

export function isAllowedOrigin(
  requestOrigin: string | null,
  expectedUrl: string,
): boolean {
  if (!requestOrigin) return false;
  return requestOrigin === new URL(expectedUrl).origin;
}

export function wwwUrl(
  path: string = "",
  envObj: EnvLike = process.env,
): string {
  const normalizedPath = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const resolved = resolveUrls(envObj);
  return normalizedPath
    ? new URL(normalizedPath, resolved.wwwUrl).toString()
    : resolved.wwwUrl;
}

export function appUrl(
  path: string = "",
  envObj: EnvLike = process.env,
): string {
  const normalizedPath = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const resolved = resolveUrls(envObj);
  return normalizedPath
    ? new URL(normalizedPath, resolved.appUrl).toString()
    : resolved.appUrl;
}

export function accountsUrl(
  path: string = "",
  envObj: EnvLike = process.env,
): string {
  const normalizedPath = path ? (path.startsWith("/") ? path : `/${path}`) : "";
  const resolved = resolveUrls(envObj);
  return normalizedPath
    ? new URL(normalizedPath, resolved.accountsUrl).toString()
    : resolved.accountsUrl;
}

function getClientPublicEnv(): EnvLike {
  if (typeof window !== "undefined") {
    const publicEnv: EnvLike = {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_ROOT_DOMAIN: process.env.NEXT_PUBLIC_ROOT_DOMAIN,
      NEXT_PUBLIC_WWW_URL: process.env.NEXT_PUBLIC_WWW_URL,
      NEXT_PUBLIC_ACCOUNTS_URL: process.env.NEXT_PUBLIC_ACCOUNTS_URL,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    };
    if (
      !publicEnv.NEXT_PUBLIC_ROOT_DOMAIN &&
      !publicEnv.NEXT_PUBLIC_ACCOUNTS_URL &&
      !publicEnv.NEXT_PUBLIC_APP_URL
    ) {
      const host = window.location.hostname.toLowerCase();
      const matchedPrefix = ["app.", "accounts.", "www."].find((p) =>
        host.startsWith(p),
      );
      if (matchedPrefix) {
        const inferredRoot = host.slice(matchedPrefix.length);
        const portSuffix = window.location.port
          ? `:${window.location.port}`
          : "";
        publicEnv.NEXT_PUBLIC_ROOT_DOMAIN = inferredRoot;
        publicEnv.NEXT_PUBLIC_WWW_URL = `${window.location.protocol}//www.${inferredRoot}${portSuffix}`;
        publicEnv.NEXT_PUBLIC_ACCOUNTS_URL = `${window.location.protocol}//accounts.${inferredRoot}${portSuffix}`;
        publicEnv.NEXT_PUBLIC_APP_URL = `${window.location.protocol}//app.${inferredRoot}${portSuffix}`;
      }
    }
    return publicEnv;
  }
  return {
    ...process.env,
    NEXT_PUBLIC_ROOT_DOMAIN: process.env.NEXT_PUBLIC_ROOT_DOMAIN,
    NEXT_PUBLIC_WWW_URL: process.env.NEXT_PUBLIC_WWW_URL,
    NEXT_PUBLIC_ACCOUNTS_URL: process.env.NEXT_PUBLIC_ACCOUNTS_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  };
}

export function getClientAccountsUrl(path: string = ""): string {
  const base = resolveUrls(getClientPublicEnv()).accountsUrl;
  if (!path) return base;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalizedPath, base).toString();
}

export function getClientAppUrl(path: string = ""): string {
  const base = resolveUrls(getClientPublicEnv()).appUrl;
  if (!path) return base;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalizedPath, base).toString();
}

export function getClientWwwUrl(path: string = ""): string {
  const base = resolveUrls(getClientPublicEnv()).wwwUrl;
  if (!path) return base;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(normalizedPath, base).toString();
}

export function getDefaultFromEmail(
  envObj: EnvLike = process.env,
  localPart: "auth" | "billing" | "noreply" = "auth",
): string {
  if (localPart === "auth" && envObj.AUTH_FROM_EMAIL?.trim()) {
    return envObj.AUTH_FROM_EMAIL.trim();
  }
  if (localPart === "billing" && envObj.RESEND_FROM_DOMAIN?.trim()) {
    const val = envObj.RESEND_FROM_DOMAIN.trim();
    return val.includes("@") ? val : `${localPart}@${val}`;
  }
  const rootDomain = normalizeRootDomain(envObj.ROOT_DOMAIN) ?? "example.test";
  return `${localPart}@${rootDomain}`;
}

/**
 * Validates any redirect / `return_to` / `next` parameter against open-redirect vectors.
 * Accepts:
 * - Safe relative paths starting with a single `/` (never `//`, `/\`, control chars)
 * - Absolute http/https URLs whose origin is explicitly allowlisted
 */
export function validateReturnTo(
  target: string | null | undefined,
  fallback: string,
  allowedOrigins: Set<string> = getAllowedOrigins(),
  relativeBaseUrl?: string,
): { url: string; valid: boolean } {
  if (!target) {
    return { url: fallback, valid: true };
  }

  const trimmed = target.trim();
  if (
    !trimmed ||
    /[\r\n\0]/.test(trimmed) ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\")
  ) {
    return { url: fallback, valid: false };
  }

  // Safe relative path -> resolve against relativeBaseUrl if given, or return relative path
  if (trimmed.startsWith("/")) {
    if (trimmed.includes("@")) {
      return { url: fallback, valid: false };
    }
    if (relativeBaseUrl) {
      return { url: new URL(trimmed, relativeBaseUrl).toString(), valid: true };
    }
    return { url: trimmed, valid: true };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { url: fallback, valid: false };
    }
    if (parsed.username || parsed.password) {
      return { url: fallback, valid: false };
    }
    if (allowedOrigins.has(parsed.origin)) {
      return { url: parsed.toString(), valid: true };
    }
  } catch {
    return { url: fallback, valid: false };
  }

  return { url: fallback, valid: false };
}

export function safeRedirect(
  target: string | null | undefined,
  fallback: string,
): string {
  return validateReturnTo(target, fallback).url;
}
