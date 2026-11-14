import { describe, expect, it } from "vitest";
import { getAuthRuntimeConfig } from "../config";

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
});
