import { describe, expect, it } from "vitest";
import {
  assertBootEnv,
  assertProductionEnv,
  formatSafeBootStatus,
  getSignupMode,
  isDemoCompanyEnabled,
  isSignupEmailAllowed,
  validateAppEnv,
  validateBootEnv,
} from "../env";

describe("Boot-time environment validation", () => {
  it("identifies missing required environment variable names without printing values", () => {
    const result = validateBootEnv({});
    expect(result.valid).toBe(false);
    expect(result.missing).toContain("DATABASE_URL");
    expect(result.missing).toContain("APP_URL");
    expect(result.missing).toContain("ACCOUNTS_URL");
    expect(result.missing).toContain("BETTER_AUTH_SECRET");
  });

  it("passes when all core variables are present", () => {
    const result = validateBootEnv({
      DATABASE_URL: "postgres://localhost/hisab_qa",
      APP_URL: "http://localhost:3000",
      ACCOUNTS_URL: "http://localhost:3001",
      BETTER_AUTH_SECRET: "secret-token",
    });
    expect(result.valid).toBe(true);
    expect(result.missing).toHaveLength(0);
  });

  it("requires Google credentials in production outside QA mode", () => {
    const result = validateBootEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://localhost/hisab_qa",
      APP_URL: "https://app.indisoftpro.com",
      ACCOUNTS_URL: "https://accounts.indisoftpro.com",
      BETTER_AUTH_SECRET: "secret-token",
    });
    expect(result.valid).toBe(false);
    expect(result.missing).toEqual([
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ]);
  });

  it("throws an error naming only variable names on assertBootEnv", () => {
    expect(() =>
      assertBootEnv({
        DATABASE_URL: "postgres://secret-credentials@localhost/hisab_qa",
      }),
    ).toThrowError(
      /missing required variable name\(s\): APP_URL, ACCOUNTS_URL, BETTER_AUTH_SECRET/,
    );
  });

  it("enforces production safety guards and rejects dev/QA flags without printing secrets", () => {
    const validProd = {
      NODE_ENV: "production",
      DATABASE_URL:
        "postgres://u:s3cr3t@db.example.test/postgres?sslmode=require",
      BETTER_AUTH_SECRET: "super-secret-value-at-least-32-chars!!",
      GOOGLE_CLIENT_ID: "gid",
      GOOGLE_CLIENT_SECRET: "gsecret",
      ROOT_DOMAIN: "example.test",
    };
    expect(validateAppEnv(validProd).valid).toBe(true);
    expect(() => assertProductionEnv(validProd)).not.toThrow();

    const poisoned = {
      ...validProd,
      QA_MODE: "1",
      E2E_TEST_MODE: "1",
      ALLOW_DEV_ROUTES: "true",
      QA_SESSION_SECRET: "qa-secret-never-print-me",
      NEXT_PUBLIC_ENABLE_DEMO_SWITCHER: "true",
    };
    const res = validateAppEnv(poisoned);
    expect(res.valid).toBe(false);
    expect(res.forbidden).toEqual([
      "QA_MODE",
      "QA_SESSION_SECRET",
      "E2E_TEST_MODE",
      "ALLOW_DEV_ROUTES",
      "NEXT_PUBLIC_ENABLE_DEMO_SWITCHER",
    ]);
    try {
      assertProductionEnv(poisoned);
      throw new Error("should throw");
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).not.toContain("qa-secret-never-print-me");
      expect(msg).not.toContain("s3cr3t");
    }

    const status = formatSafeBootStatus("app", validProd);
    expect(status).toContain("EINVOICE_LIVE=OFF");
    expect(status).toContain("PROD_ENABLED=false");
    expect(status).not.toContain("s3cr3t");
  });

  it("enforces invite_only signup allowlist and disables demo company in prod by default", () => {
    expect(getSignupMode({ NODE_ENV: "production" })).toBe("invite_only");
    expect(isDemoCompanyEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(
      isDemoCompanyEnabled({
        NODE_ENV: "production",
        DEMO_COMPANY_ENABLED: "true",
      }),
    ).toBe(true);

    const env = {
      NODE_ENV: "production",
      SIGNUP_MODE: "invite_only",
      SIGNUP_ALLOWLIST: "founder@example.test, @trusted.in",
    };
    expect(isSignupEmailAllowed("founder@example.test", env)).toBe(true);
    expect(isSignupEmailAllowed("ca@trusted.in", env)).toBe(true);
    expect(isSignupEmailAllowed("stranger@gmail.com", env)).toBe(false);
  });
});
