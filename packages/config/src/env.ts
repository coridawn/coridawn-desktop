/**
 * Boot-time environment variable validation.
 * Lists missing variable NAMES without printing or logging secret values.
 */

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
