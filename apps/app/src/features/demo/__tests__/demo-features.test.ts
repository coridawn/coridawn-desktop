import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEMO_WORKSPACE_CATALOG,
  buildSwitcherRailState,
  getWorkspaceByShortcutDigit,
  resolveDemoWorkspace,
} from "../catalog";
import {
  computeQstashTestSignature,
  runHourlyDemoReset,
  verifyQstashResetSignature,
} from "../qstash-reset";
import {
  DEMO_SESSION_COOKIE_NAME,
  buildDemoCookieOptions,
  computeNextHourlyResetIso,
  createDemoSandboxSession,
  isDemoSandboxAllowed,
  isDemoSessionExpired,
} from "../sandbox-session";

describe("P2-02 Zero-Signup Live Demo & Workspace Switcher Helpers", () => {
  it("resolves all 3 seeded demo workspaces and builds active switcher state", () => {
    assert.equal(DEMO_WORKSPACE_CATALOG.length, 3);

    const picked = resolveDemoWorkspace("kora-components");
    assert.equal(picked.key, "manufacturing_sme");
    assert.equal(picked.shortcutDigit, "2");

    const rail = buildSwitcherRailState(DEMO_WORKSPACE_CATALOG, picked.key);
    assert.equal(rail.filter((w) => w.isActive).length, 1);
    assert.equal(rail.find((w) => w.isActive)?.key, "manufacturing_sme");

    const byKey = getWorkspaceByShortcutDigit(rail, "3");
    assert.equal(byKey?.slug, "verma-advisory");
  });

  it("creates an ephemeral sandbox session scoped to the 3 demo companies", () => {
    const fixedNow = new Date("2026-11-21T10:15:00.000Z");
    const session = createDemoSandboxSession({
      workspaceKey: "services_agency",
      now: fixedNow,
    });

    assert.equal(session.isSandbox, true);
    assert.equal(session.activeWorkspaceKey, "services_agency");
    assert.equal(session.availableCompanyIds.length, 3);
    assert.equal(session.nextResetAtIso, "2026-11-21T11:00:00.000Z");
    assert.equal(isDemoSessionExpired(session, fixedNow), false);
    assert.equal(
      isDemoSessionExpired(session, new Date("2026-11-21T11:16:00.000Z")),
      true,
    );

    const cookie = buildDemoCookieOptions(session, { isProd: false });
    assert.equal(cookie.name, DEMO_SESSION_COOKIE_NAME);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, "lax");
    assert.equal(cookie.secure, false);
  });

  it("respects ENABLE_LIVE_DEMO and NODE_ENV guards", () => {
    assert.equal(isDemoSandboxAllowed({ NODE_ENV: "development" }), true);
    assert.equal(isDemoSandboxAllowed({ NODE_ENV: "production" }), false);
    assert.equal(
      isDemoSandboxAllowed({
        NODE_ENV: "production",
        ENABLE_LIVE_DEMO: "true",
      }),
      true,
    );
    assert.equal(
      isDemoSandboxAllowed({
        NODE_ENV: "development",
        ENABLE_LIVE_DEMO: "false",
      }),
      false,
    );
    assert.equal(
      computeNextHourlyResetIso(new Date("2026-11-21T23:59:59.000Z")),
      "2026-11-22T00:00:00.000Z",
    );
  });

  it("verifies QStash HMAC signatures and executes hourly reset safely", async () => {
    const key = "test-qstash-signing-key";
    const body = JSON.stringify({ trigger: "hourly-reset" });
    const sig = computeQstashTestSignature(body, key);

    assert.equal(
      verifyQstashResetSignature({
        signatureHeader: sig,
        rawBody: body,
        signingKey: key,
      }),
      true,
    );
    assert.equal(
      verifyQstashResetSignature({
        signatureHeader: "deadbeef",
        rawBody: body,
        signingKey: key,
      }),
      false,
    );

    // Rejects invalid signature
    const rejected = await runHourlyDemoReset(
      {
        signatureHeader: "invalid",
        rawBody: body,
        currentSigningKey: key,
      },
      async () => 3,
      { NODE_ENV: "test" },
    );
    assert.equal(rejected.status, 401);
    assert.equal(rejected.body.ok, false);

    // Succeeds with valid signature
    const ok = await runHourlyDemoReset(
      {
        signatureHeader: sig,
        rawBody: body,
        currentSigningKey: key,
        now: new Date("2026-11-21T10:00:00.000Z"),
      },
      async (ids) => ids.length,
      { NODE_ENV: "test" },
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, true);
    assert.equal(ok.body.skipped, false);
    assert.equal(ok.body.companiesReset, 3);

    // Skips in production unless ENABLE_LIVE_DEMO=true
    const skipped = await runHourlyDemoReset(
      {
        signatureHeader: sig,
        rawBody: body,
        currentSigningKey: key,
      },
      async () => 3,
      { NODE_ENV: "production" },
    );
    assert.equal(skipped.status, 200);
    assert.equal(skipped.body.skipped, true);
    assert.equal(skipped.body.companiesReset, 0);
  });
});
