import { describe, expect, it } from "vitest";
import {
  buildHstsHeaderValue,
  buildSecurityHeaders,
  checkInMemoryRateLimit,
  getTrustedClientIp,
  redactLogValue,
  redactSensitiveText,
} from "../http";

describe("HTTP security headers and Cloudflare IP extraction", () => {
  it("defaults HSTS on Vercel to max-age=300 without includeSubDomains/preload", () => {
    expect(buildHstsHeaderValue({ NODE_ENV: "production" })).toBeNull();
    expect(buildHstsHeaderValue({ VERCEL: "1" })).toBe("max-age=300");
    expect(
      buildHstsHeaderValue({
        VERCEL: "1",
        HSTS_MAX_AGE: "31536000",
        HSTS_INCLUDE_SUBDOMAINS: "1",
      }),
    ).toBe("max-age=31536000; includeSubDomains");
  });

  it("emits CSP-Report-Only with wasm-unsafe-eval and COOP same-origin", () => {
    const headers = buildSecurityHeaders("app", { VERCEL: "1" });
    const map = new Map(headers.map((h) => [h.key, h.value]));
    expect(map.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(map.get("X-Frame-Options")).toBe("DENY");
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Strict-Transport-Security")).toBe("max-age=300");
    const cspRo = map.get("Content-Security-Policy-Report-Only") ?? "";
    expect(cspRo).toContain("'wasm-unsafe-eval'");
    expect(cspRo).toContain("frame-ancestors 'none'");
  });

  it("ignores spoofed CF-Connecting-IP unless TRUST_CLOUDFLARE_PROXY=1", () => {
    const headers = new Headers({
      "cf-connecting-ip": "203.0.113.99",
      "x-forwarded-for": "198.51.100.10, 10.0.0.1",
    });
    expect(getTrustedClientIp(headers, {})).toBe("198.51.100.10");
    expect(getTrustedClientIp(headers, { TRUST_CLOUDFLARE_PROXY: "1" })).toBe(
      "203.0.113.99",
    );
  });

  it("redacts DB URLs, bearer tokens, session cookies, and sensitive keys", () => {
    const raw =
      "postgres://app_user:MySuperPass99@db.host:5432/postgres Bearer eyJhbGciOiJIUzI1NiJ9 Cookie indisoftpro.session_token=secretTok123";
    const cleaned = redactSensitiveText(raw);
    expect(cleaned).not.toContain("MySuperPass99");
    expect(cleaned).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(cleaned).not.toContain("secretTok123");

    const redacted = redactLogValue({
      ok: true,
      password: "raw-password",
      apiKey: "AIzaNotARealKey12345",
      nested: {
        url: "postgresql://u:p4ssw0rd@pooler.supabase.com:6543/postgres",
      },
    }) as Record<string, unknown>;
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(JSON.stringify(redacted)).not.toContain("p4ssw0rd");
  });

  it("rate limits health readiness bursts cleanly", () => {
    const key = `test-ready-${Date.now()}`;
    expect(checkInMemoryRateLimit(key, 2, 60_000, 1000).allowed).toBe(true);
    expect(checkInMemoryRateLimit(key, 2, 60_000, 1001).allowed).toBe(true);
    const blocked = checkInMemoryRateLimit(key, 2, 60_000, 1002);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});
