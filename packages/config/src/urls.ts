import { z } from "zod";

// Environment variable validation schema
const envSchema = z.object({
  APP_URL: z
    .string()
    .url("APP_URL must be a valid URL")
    .default("http://localhost:3000"),
  ACCOUNTS_URL: z
    .string()
    .url("ACCOUNTS_URL must be a valid URL")
    .default("http://localhost:3001"),
});

// Parse and validate environment variables
const env = envSchema.parse({
  APP_URL: process.env.APP_URL,
  ACCOUNTS_URL: process.env.ACCOUNTS_URL,
});

// Export validated URLs
export const APP_URL = env.APP_URL;
export const ACCOUNTS_URL = env.ACCOUNTS_URL;

export function isAllowedOrigin(
  requestOrigin: string | null,
  expectedUrl: string,
): boolean {
  return requestOrigin === new URL(expectedUrl).origin;
}

// URL helpers
export function appUrl(path: string = ""): string {
  // Ensure path starts with /
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base =
    process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || APP_URL;
  return new URL(normalizedPath, base).toString();
}

export function accountsUrl(path: string = ""): string {
  // Ensure path starts with /
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base = process.env.ACCOUNTS_URL || ACCOUNTS_URL;
  return new URL(normalizedPath, base).toString();
}

// Safe redirect: only allow relative paths or allow-listed origins
const ALLOWED_ORIGINS = new Set([APP_URL, ACCOUNTS_URL]);

export function safeRedirect(
  target: string | null | undefined,
  fallback: string,
): string {
  if (!target) {
    return fallback;
  }

  try {
    const url = new URL(target);

    // Check if origin is in allow-list
    if (ALLOWED_ORIGINS.has(url.origin)) {
      return target;
    }

    // Reject external origins
    return fallback;
  } catch {
    // If URL parsing fails, check if it's a relative path
    if (target.startsWith("/")) {
      return target;
    }

    // Reject protocol-relative URLs (//example.com) and other invalid formats
    return fallback;
  }
}
