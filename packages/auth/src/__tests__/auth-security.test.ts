import { describe, expect, it } from "vitest";
import {
  validateReturnTo,
  safeRedirect,
  getAllowedOrigins,
} from "@indisoftpro/config/urls";
import {
  hashPassword,
  verifyPasswordHash,
  parseUserAgentSummary,
} from "../security-service";

describe("Phase 1 Auth & Security Core Guards", () => {
  const allowed = getAllowedOrigins({
    APP_ORIGIN: "https://app.indisoftpro.in",
    ACCOUNTS_ORIGIN: "https://accounts.indisoftpro.in",
    TRUSTED_ORIGINS: "https://staging.indisoftpro.in",
  } as unknown as NodeJS.ProcessEnv);

  it("blocks open-redirect attack vectors and accepts allowlisted targets", () => {
    const fallback = "https://app.indisoftpro.in/";

    // Malicious external / protocol-relative / backslash / javascript URIs
    expect(
      validateReturnTo("https://evil.com/phish", fallback, allowed).valid,
    ).toBe(false);
    expect(validateReturnTo("//evil.com/phish", fallback, allowed).valid).toBe(
      false,
    );
    expect(validateReturnTo("/\\evil.com", fallback, allowed).valid).toBe(
      false,
    );
    expect(
      validateReturnTo("javascript:alert(1)", fallback, allowed).valid,
    ).toBe(false);
    expect(
      validateReturnTo("https://app.indisoftpro.in@evil.com", fallback, allowed)
        .valid,
    ).toBe(false);
    expect(safeRedirect("//evil.com", fallback)).toBe(fallback);

    // Valid relative paths & allowlisted origins
    expect(
      validateReturnTo(
        "/sales?status=overdue",
        fallback,
        allowed,
        "https://app.indisoftpro.in",
      ),
    ).toEqual({
      url: "https://app.indisoftpro.in/sales?status=overdue",
      valid: true,
    });
    expect(
      validateReturnTo(
        "https://app.indisoftpro.in/c/aranya-crafts/vouchers",
        fallback,
        allowed,
      ),
    ).toEqual({
      url: "https://app.indisoftpro.in/c/aranya-crafts/vouchers",
      valid: true,
    });
    expect(
      validateReturnTo("https://staging.indisoftpro.in/home", fallback, allowed)
        .valid,
    ).toBe(true);
  });

  it("hashes and verifies passwords with per-user scrypt salt", () => {
    const h1 = hashPassword("CorrectHorse!99");
    const h2 = hashPassword("CorrectHorse!99");
    expect(h1).not.toBe(h2);
    expect(verifyPasswordHash("CorrectHorse!99", h1)).toBe(true);
    expect(verifyPasswordHash("WrongPassword!99", h1)).toBe(false);
  });

  it("parses browser and OS cleanly for Devices list", () => {
    expect(
      parseUserAgentSummary(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome on Windows");
    expect(
      parseUserAgentSummary(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
      ),
    ).toBe("Safari on macOS");
  });
});
