import { describe, expect, it } from "vitest";
import {
  accountsUrl,
  appUrl,
  extractHostname,
  getAllowedOrigins,
  getDefaultFromEmail,
  isAllowedHost,
  isAllowedOrigin,
  resolveUrls,
  validateReturnTo,
  wwwUrl,
} from "./urls";

describe("@coridawn/config/urls", () => {
  it("accepts only the exact expected origin", () => {
    expect(
      isAllowedOrigin("http://localhost:3301", "http://localhost:3301"),
    ).toBe(true);
    expect(
      isAllowedOrigin("https://evil.example", "http://localhost:3301"),
    ).toBe(false);
    expect(isAllowedOrigin(null, "http://localhost:3301")).toBe(false);
  });

  it("derives www, accounts, and app URLs cleanly from ROOT_DOMAIN with optional overrides", () => {
    const derived = resolveUrls({
      ROOT_DOMAIN: "Example.Test",
    } as NodeJS.ProcessEnv);
    expect(derived.rootDomain).toBe("example.test");
    expect(derived.wwwUrl).toBe("https://www.example.test");
    expect(derived.accountsUrl).toBe("https://accounts.example.test");
    expect(derived.appUrl).toBe("https://app.example.test");
    expect(
      wwwUrl("/privacy", { ROOT_DOMAIN: "example.test" } as NodeJS.ProcessEnv),
    ).toBe("https://www.example.test/privacy");
    expect(
      appUrl("/c/acme", { ROOT_DOMAIN: "example.test" } as NodeJS.ProcessEnv),
    ).toBe("https://app.example.test/c/acme");
    expect(
      accountsUrl("/sign-in", {
        ROOT_DOMAIN: "example.test",
        ACCOUNTS_URL: "https://id.example.test",
      } as NodeJS.ProcessEnv),
    ).toBe("https://id.example.test/sign-in");
  });

  it("uses http scheme automatically for ROOT_DOMAIN=localtest.me", () => {
    const local = resolveUrls({
      ROOT_DOMAIN: "localtest.me",
    } as NodeJS.ProcessEnv);
    expect(local.wwwUrl).toBe("http://www.localtest.me");
    expect(local.accountsUrl).toBe("http://accounts.localtest.me");
    expect(local.appUrl).toBe("http://app.localtest.me");
    const origins = getAllowedOrigins({
      ROOT_DOMAIN: "localtest.me",
    } as NodeJS.ProcessEnv);
    expect(origins.has("http://accounts.localtest.me")).toBe(true);
    expect(origins.has("http://app.localtest.me")).toBe(true);
    expect(origins.has("http://localtest.me")).toBe(true);
  });

  it("enforces per-role host validation and gates *.vercel.app behind ALLOW_PREVIEW_HOSTS=1", () => {
    const prodEnv = {
      NODE_ENV: "production",
      ROOT_DOMAIN: "example.test",
    } as unknown as NodeJS.ProcessEnv;

    expect(extractHostname("APP.Example.Test:443")).toBe("app.example.test");
    expect(extractHostname("[::1]:3000")).toBe("::1");

    expect(isAllowedHost("app.example.test", "app", prodEnv)).toBe(true);
    expect(isAllowedHost("accounts.example.test", "app", prodEnv)).toBe(false);
    expect(isAllowedHost("localhost:3000", "app", prodEnv)).toBe(false);
    expect(isAllowedHost("example.test", "web", prodEnv)).toBe(true);
    expect(isAllowedHost("www.example.test", "web", prodEnv)).toBe(true);
    expect(
      isAllowedHost("evil.localtest.me", "app", {
        NODE_ENV: "test",
        ROOT_DOMAIN: "localtest.me",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);

    // Vercel previews denied by default in prod, permitted only when ALLOW_PREVIEW_HOSTS=1
    expect(isAllowedHost("indisoftpro-pr-42.vercel.app", "app", prodEnv)).toBe(
      false,
    );
    expect(
      isAllowedHost("indisoftpro-pr-42.vercel.app", "app", {
        ...prodEnv,
        ALLOW_PREVIEW_HOSTS: "1",
      }),
    ).toBe(true);
  });

  it("rejects open redirects and derives safe default sender email", () => {
    const allowed = getAllowedOrigins({
      ROOT_DOMAIN: "example.test",
    } as NodeJS.ProcessEnv);
    expect(
      validateReturnTo("https://app.example.test/dashboard", "/", allowed)
        .valid,
    ).toBe(true);
    expect(
      validateReturnTo("https://evil.example/phish", "/", allowed).valid,
    ).toBe(false);
    expect(validateReturnTo("//evil.example", "/", allowed).valid).toBe(false);
    expect(
      getDefaultFromEmail(
        { ROOT_DOMAIN: "example.test" } as NodeJS.ProcessEnv,
        "auth",
      ),
    ).toBe("auth@example.test");
  });
});
