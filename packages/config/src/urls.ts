import { z } from "zod";

const resolvedAppInput =
  process.env.APP_ORIGIN ?? process.env.APP_URL ?? "http://localhost:3000";
const resolvedAccountsInput =
  process.env.ACCOUNTS_ORIGIN ??
  process.env.ACCOUNTS_URL ??
  "http://localhost:3001";

const envSchema = z.object({
  APP_URL: z.string().url("APP_URL must be a valid URL"),
  ACCOUNTS_URL: z.string().url("ACCOUNTS_URL must be a valid URL"),
});

const env = envSchema.parse({
  APP_URL: resolvedAppInput,
  ACCOUNTS_URL: resolvedAccountsInput,
});

export const APP_URL = env.APP_URL;
export const ACCOUNTS_URL = env.ACCOUNTS_URL;
export const APP_ORIGIN = new URL(APP_URL).origin;
export const ACCOUNTS_ORIGIN = new URL(ACCOUNTS_URL).origin;

export function getAllowedOrigins(
  envObj: NodeJS.ProcessEnv = process.env,
): Set<string> {
  const appBase = envObj.APP_ORIGIN ?? envObj.APP_URL ?? APP_URL;
  const accountsBase =
    envObj.ACCOUNTS_ORIGIN ?? envObj.ACCOUNTS_URL ?? ACCOUNTS_URL;
  const origins = new Set<string>([
    new URL(appBase).origin,
    new URL(accountsBase).origin,
  ]);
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

export function isAllowedOrigin(
  requestOrigin: string | null,
  expectedUrl: string,
): boolean {
  if (!requestOrigin) return false;
  return requestOrigin === new URL(expectedUrl).origin;
}

export function appUrl(path: string = ""): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base =
    process.env.APP_ORIGIN ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    APP_URL;
  return new URL(normalizedPath, base).toString();
}

export function accountsUrl(path: string = ""): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base =
    process.env.ACCOUNTS_ORIGIN || process.env.ACCOUNTS_URL || ACCOUNTS_URL;
  return new URL(normalizedPath, base).toString();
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
