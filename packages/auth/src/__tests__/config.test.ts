import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthRuntimeConfig } from "../config";
import {
  buildClearSessionCookies,
  emitAuthEmail,
  sendEmailOtp,
} from "../security-service";

const developmentEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  BETTER_AUTH_SECRET: "a".repeat(32),
};

describe("Better Auth runtime configuration", () => {
  it("requires a strong shared secret", () => {
    expect(() =>
      getAuthRuntimeConfig(
        { ...developmentEnv, BETTER_AUTH_SECRET: undefined },
        "http://localhost:3000",
        "http://localhost:3001",
      ),
    ).toThrow("BETTER_AUTH_SECRET");

    expect(() =>
      getAuthRuntimeConfig(
        { ...developmentEnv, BETTER_AUTH_SECRET: "too-short" },
        "http://localhost:3000",
        "http://localhost:3001",
      ),
    ).toThrow("BETTER_AUTH_SECRET");
  });

  it("uses the same host-scoped cookie configuration for local ports", () => {
    expect(
      getAuthRuntimeConfig(
        developmentEnv,
        "http://localhost:3000",
        "http://localhost:3001",
      ),
    ).toEqual({
      secret: "a".repeat(32),
      useSecureCookies: false,
      crossSubDomainCookies: { enabled: false },
    });
  });

  it("requires HTTPS and a common cookie parent in production", () => {
    const productionEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "a".repeat(32),
      COOKIE_DOMAIN: "example.com",
    };

    expect(
      getAuthRuntimeConfig(
        productionEnv,
        "https://app.example.com",
        "https://accounts.example.com",
      ),
    ).toEqual({
      secret: "a".repeat(32),
      useSecureCookies: true,
      crossSubDomainCookies: {
        enabled: true,
        domain: "example.com",
      },
    });

    expect(() =>
      getAuthRuntimeConfig(
        productionEnv,
        "http://app.example.com",
        "https://accounts.example.com",
      ),
    ).toThrow("HTTPS");

    expect(() =>
      getAuthRuntimeConfig(
        { ...productionEnv, COOKIE_DOMAIN: "unrelated.com" },
        "https://app.example.com",
        "https://accounts.example.com",
      ),
    ).toThrow("COOKIE_DOMAIN");
  });

  it("derives shared cookie domain from ROOT_DOMAIN in production and localtest.me", () => {
    expect(
      getAuthRuntimeConfig(
        {
          NODE_ENV: "production",
          BETTER_AUTH_SECRET: "a".repeat(32),
          ROOT_DOMAIN: "example.test",
        },
        "https://app.example.test",
        "https://accounts.example.test",
      ),
    ).toEqual({
      secret: "a".repeat(32),
      useSecureCookies: true,
      crossSubDomainCookies: {
        enabled: true,
        domain: "example.test",
      },
    });

    expect(
      getAuthRuntimeConfig(
        {
          NODE_ENV: "production",
          BETTER_AUTH_SECRET: "a".repeat(32),
          ROOT_DOMAIN: "localtest.me",
        },
        "http://app.localtest.me:3302",
        "http://accounts.localtest.me:3303",
      ),
    ).toEqual({
      secret: "a".repeat(32),
      useSecureCookies: false,
      crossSubDomainCookies: {
        enabled: true,
        domain: "localtest.me",
      },
    });
  });
});

describe("Cross-subdomain logout & OTP email delivery guards", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("clears both host-only and domain cookies on logout", async () => {
    vi.stubEnv("ROOT_DOMAIN", "example.test");
    vi.stubEnv("COOKIE_DOMAIN", "example.test");
    vi.stubEnv("APP_URL", "https://app.example.test");
    vi.stubEnv("ACCOUNTS_URL", "https://accounts.example.test");
    vi.stubEnv("APP_ORIGIN", "https://app.example.test");
    vi.stubEnv("ACCOUNTS_ORIGIN", "https://accounts.example.test");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    vi.stubEnv("NEXT_PUBLIC_ACCOUNTS_URL", "https://accounts.example.test");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("QA_MODE", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "a".repeat(32));

    const headers = await buildClearSessionCookies();
    expect(
      headers.some((h) => h.includes("Max-Age=0") && !h.includes("Domain=")),
    ).toBe(true);
    expect(headers.some((h) => h.includes("Domain=.example.test"))).toBe(true);
  });

  it("requires RESEND_API_KEY in production and sends via AUTH_FROM_EMAIL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("QA_MODE", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("ROOT_DOMAIN", "example.test");

    await expect(
      emitAuthEmail({
        to: "user@example.test",
        subject: "OTP",
        text: "123456",
        html: "<p>123456</p>",
        kind: "otp",
      }),
    ).rejects.toThrow("RESEND_API_KEY");

    vi.stubEnv("RESEND_API_KEY", "re_test_dummy_key");
    vi.stubEnv("AUTH_FROM_EMAIL", "Coridawn Auth <auth@example.test>");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await emitAuthEmail({
      to: "user@example.test",
      subject: "OTP",
      text: "123456",
      html: "<p>123456</p>",
      kind: "otp",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? "{}"));
    expect(body.from).toBe("Coridawn Auth <auth@example.test>");
    expect(body.to).toEqual(["user@example.test"]);
  });

  it("blocks new account OTP requests when SIGNUP_MODE=invite_only and email is not allowlisted", async () => {
    vi.stubEnv("SIGNUP_MODE", "invite_only");
    vi.stubEnv("SIGNUP_ALLOWLIST", "@invited-firm.in");

    await expect(
      sendEmailOtp({
        email: `uninvited-${Date.now()}@random.test`,
        purpose: "login",
      }),
    ).rejects.toThrow("invite-only");
  });
});
