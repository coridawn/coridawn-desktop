/**
 * Boot-time environment variable validation.
 * Lists missing variable NAMES without printing or logging secret values.
 */

import { normalizeRootDomain, resolveUrls } from "./urls";

export interface EnvValidationResult {
  valid: boolean;
  missing: string[];
}

export const REQUIRED_BOOT_ENV_VARS = [
  "DATABASE_URL",
  "APP_URL",
  "ACCOUNTS_URL",
  "BETTER_AUTH_SECRET",
] as const;

export const PRODUCTION_AUTH_ENV_VARS = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;

export const BILLING_SUBSCRIPTION_ENV_VARS = [
  "BILLING_ENABLED",
  "BILLING_PROVIDER",
  "CASHFREE_ENV",
  "CASHFREE_APP_ID",
  "CASHFREE_SECRET_KEY",
  "CASHFREE_SUBSCRIPTIONS_ENV",
  "CASHFREE_SUBSCRIPTIONS_CLIENT_ID",
  "CASHFREE_SUBSCRIPTIONS_CLIENT_SECRET",
  "CASHFREE_WEBHOOK_SECRET",
  "CASHFREE_ALLOW_MOCK",
] as const;

export function validateBootEnv(
  env: Record<string, string | undefined> = process.env,
): EnvValidationResult {
  const missing: string[] = [];

  for (const name of REQUIRED_BOOT_ENV_VARS) {
    const val = env[name];
    if (!val || val.trim() === "") {
      missing.push(name);
    }
  }

  // In production (when not running in test/QA harness), Google OAuth credentials are required
  const isProduction =
    env.NODE_ENV === "production" &&
    env.QA_MODE !== "1" &&
    env.QA_MODE !== "true";

  if (isProduction) {
    for (const name of PRODUCTION_AUTH_ENV_VARS) {
      const val = env[name];
      if (!val || val.trim() === "") {
        missing.push(name);
      }
    }
  }

  return {
    valid: missing.length === 0,
    missing,
  };
}

export function assertBootEnv(
  env: Record<string, string | undefined> = process.env,
): void {
  const { valid, missing } = validateBootEnv(env);
  if (!valid) {
    throw new Error(
      `Boot-time environment validation failed: missing required variable name(s): ${missing.join(", ")}`,
    );
  }
}

export type SignupMode = "invite_only" | "open";

export function getSignupMode(
  env: Record<string, string | undefined> = process.env,
): SignupMode {
  const raw = env.SIGNUP_MODE?.trim().toLowerCase();
  if (raw === "open") return "open";
  if (raw === "invite_only") return "invite_only";
  const isProd =
    env.NODE_ENV === "production" &&
    env.QA_MODE !== "1" &&
    env.QA_MODE !== "true";
  return isProd ? "invite_only" : "open";
}

export function isSignupEmailAllowed(
  email: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (getSignupMode(env) === "open") return true;
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0) return false;
  const domain = normalized.slice(atIndex + 1);

  const rawAllowlist = env.SIGNUP_ALLOWLIST ?? "";
  for (const rawEntry of rawAllowlist.split(",")) {
    const entry = rawEntry.trim().toLowerCase();
    if (!entry) continue;
    if (entry.startsWith("@")) {
      if (domain === entry.slice(1)) return true;
    } else if (entry.includes("@")) {
      if (normalized === entry) return true;
    } else {
      if (domain === entry) return true;
    }
  }
  return false;
}

export function isDemoCompanyEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.DEMO_COMPANY_ENABLED?.trim().toLowerCase();
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return env.NODE_ENV !== "production";
}

export const FORBIDDEN_PRODUCTION_FLAGS = [
  "QA_MODE",
  "QA_SESSION_SECRET",
  "QA_SESSION_ROUTE_ENABLED",
  "E2E_TEST_MODE",
  "ALLOW_DEV_ROUTES",
  "NEXT_PUBLIC_ENABLE_DEMO_SWITCHER",
] as const;

export interface AppEnvValidationResult {
  valid: boolean;
  missing: string[];
  invalid: string[];
  forbidden: string[];
}

export function validateAppEnv(
  env: Record<string, string | undefined> = process.env,
): AppEnvValidationResult {
  const missing: string[] = [];
  const invalid: string[] = [];
  const forbidden: string[] = [];

  if (!env.DATABASE_URL?.trim()) missing.push("DATABASE_URL");
  const authSecret = env.BETTER_AUTH_SECRET?.trim() ?? "";
  if (!authSecret) {
    missing.push("BETTER_AUTH_SECRET");
  } else if (authSecret.length < 32) {
    invalid.push("BETTER_AUTH_SECRET (must be at least 32 characters)");
  }

  if (!env.GOOGLE_CLIENT_ID?.trim()) missing.push("GOOGLE_CLIENT_ID");
  if (!env.GOOGLE_CLIENT_SECRET?.trim()) missing.push("GOOGLE_CLIENT_SECRET");

  const hasRoot = Boolean(env.ROOT_DOMAIN?.trim());
  const hasExplicitUrls = Boolean(env.APP_URL?.trim() && env.ACCOUNTS_URL?.trim());
  if (!hasRoot && !hasExplicitUrls) {
    missing.push("ROOT_DOMAIN (or APP_URL + ACCOUNTS_URL)");
  } else {
    try {
      const resolved = resolveUrls(env);
      const root = normalizeRootDomain(env.ROOT_DOMAIN ?? env.NEXT_PUBLIC_ROOT_DOMAIN);
      const isLocaltest =
        root === "localtest.me" ||
        (root ? root.endsWith(".localtest.me") : false);
      if (
        !isLocaltest &&
        env.NODE_ENV === "production" &&
        (!resolved.appOrigin.startsWith("https://") ||
          !resolved.accountsOrigin.startsWith("https://"))
      ) {
        invalid.push("APP_URL/ACCOUNTS_URL (must be https in production)");
      }
    } catch {
      invalid.push("ROOT_DOMAIN/APP_URL/ACCOUNTS_URL");
    }
  }

  if (env.QA_MODE === "1" || env.QA_MODE === "true") forbidden.push("QA_MODE");
  if (env.QA_SESSION_SECRET?.trim()) forbidden.push("QA_SESSION_SECRET");
  if (env.QA_SESSION_ROUTE_ENABLED === "1" || env.QA_SESSION_ROUTE_ENABLED === "true") {
    forbidden.push("QA_SESSION_ROUTE_ENABLED");
  }
  if (env.E2E_TEST_MODE === "1" || env.E2E_TEST_MODE === "true") {
    forbidden.push("E2E_TEST_MODE");
  }
  if (env.ALLOW_DEV_ROUTES === "1" || env.ALLOW_DEV_ROUTES === "true") {
    forbidden.push("ALLOW_DEV_ROUTES");
  }
  if (
    env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "true" ||
    env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "1"
  ) {
    forbidden.push("NEXT_PUBLIC_ENABLE_DEMO_SWITCHER");
  }

  return {
    valid: missing.length === 0 && invalid.length === 0 && forbidden.length === 0,
    missing,
    invalid,
    forbidden,
  };
}

export function assertProductionEnv(
  env: Record<string, string | undefined> = process.env,
): void {
  const res = validateAppEnv(env);
  if (!res.valid) {
    const parts: string[] = [];
    if (res.missing.length) parts.push(`missing=[${res.missing.join(", ")}]`);
    if (res.invalid.length) parts.push(`invalid=[${res.invalid.join(", ")}]`);
    if (res.forbidden.length) parts.push(`forbidden_in_prod=[${res.forbidden.join(", ")}]`);
    throw new Error(`Production environment safety check failed: ${parts.join(" ")}`);
  }
}

export function formatSafeBootStatus(
  service: "app" | "accounts" | "web",
  env: Record<string, string | undefined> = process.env,
): string {
  const mode = env.VERCEL_ENV ?? env.NODE_ENV ?? "development";
  const root = normalizeRootDomain(env.ROOT_DOMAIN) ?? "unset";
  const signup = getSignupMode(env);
  const demoCompany = isDemoCompanyEnabled(env);
  return `[boot:${service}] env=${mode} root=${root} signup=${signup} demo_company=${demoCompany} EINVOICE_LIVE=OFF EWAYBILL_LIVE=OFF GST_FILING_LIVE=OFF PROD_ENABLED=false`;
}
