import { describe, expect, it } from "vitest";
import {
  LANE_A_LOCAL_PORTS,
  buildAccountsSignInRedirectUrl,
  buildSessionCookieHandoffSpec,
  resolveCrossSubdomainHandoff,
} from "../handoff";
import {
  MUTATION_PERMISSIONS,
  READ_ONLY_PERMISSIONS,
  RbacForbiddenError,
  assertRolePermission,
  authorizeRole,
  getRolePermissions,
  hasPermission,
  isReadOnlyRole,
  normalizeCanonicalRole,
} from "../rbac";

const prodEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  ROOT_DOMAIN: "coridawn.com",
  APP_URL: "https://app.coridawn.com",
  ACCOUNTS_URL: "https://accounts.coridawn.com",
  COOKIE_DOMAIN: "coridawn.com",
  BETTER_AUTH_SECRET: "s".repeat(40),
};

const devEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  APP_URL: `http://localhost:${LANE_A_LOCAL_PORTS.app}`,
  ACCOUNTS_URL: `http://localhost:${LANE_A_LOCAL_PORTS.accounts}`,
  BETTER_AUTH_SECRET: "d".repeat(40),
};

describe("Cross-subdomain session handoff & redirect safety", () => {
  it("accepts allowlisted app.coridawn.com URLs and safe relative paths", () => {
    const abs = resolveCrossSubdomainHandoff(
      "https://app.coridawn.com/c/acme/vouchers?tab=pending",
      prodEnv,
    );
    expect(abs.ok).toBe(true);
    expect(abs.url).toBe(
      "https://app.coridawn.com/c/acme/vouchers?tab=pending",
    );

    const rel = resolveCrossSubdomainHandoff("/billing?plan=growth", prodEnv);
    expect(rel.ok).toBe(true);
    expect(rel.url).toBe("https://app.coridawn.com/billing?plan=growth");
  });

  it("supports clean local dev port handoff (3310 / 3311)", () => {
    const localApp = resolveCrossSubdomainHandoff(
      `http://localhost:${LANE_A_LOCAL_PORTS.app}/dashboard`,
      devEnv,
    );
    expect(localApp.ok).toBe(true);
    expect(localApp.url).toBe(
      `http://localhost:${LANE_A_LOCAL_PORTS.app}/dashboard`,
    );

    const localAccounts = resolveCrossSubdomainHandoff(
      `http://127.0.0.1:${LANE_A_LOCAL_PORTS.accounts}/account`,
      devEnv,
    );
    expect(localAccounts.ok).toBe(true);

    const evilLocalPort = resolveCrossSubdomainHandoff(
      "http://localhost:9999/phish",
      devEnv,
    );
    expect(evilLocalPort.ok).toBe(false);
    expect(evilLocalPort.url).toBe(
      `http://localhost:${LANE_A_LOCAL_PORTS.app}/`,
    );
  });

  it("rejects open-redirect and encoded bypass vectors", () => {
    const fallback = "https://app.coridawn.com/";
    const attacks = [
      "https://evil.com/steal",
      "//evil.com/phish",
      "/\\evil.com",
      "%2f%2fevil.com",
      "%252f%252fevil.com",
      "/path%5cevil.com",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://app.coridawn.com@evil.com/x",
      "/ok\r\nSet-Cookie: evil=1",
      "/ok%0d%0aSet-Cookie: evil=1",
    ];

    for (const attack of attacks) {
      const res = resolveCrossSubdomainHandoff(attack, prodEnv);
      expect(res.ok, `Expected rejection for ${attack}`).toBe(false);
      expect(res.url).toBe(fallback);
    }
  });

  it("builds safe accounts sign-in redirect URL with validated return_to", () => {
    const safeUrl = buildAccountsSignInRedirectUrl(
      "/settings/billing",
      prodEnv,
    );
    expect(safeUrl).toBe(
      "https://accounts.coridawn.com/sign-in?return_to=https%3A%2F%2Fapp.coridawn.com%2Fsettings%2Fbilling",
    );

    const blockedUrl = buildAccountsSignInRedirectUrl(
      "https://attacker.example/login",
      prodEnv,
    );
    expect(blockedUrl).toBe(
      "https://accounts.coridawn.com/sign-in?return_to=https%3A%2F%2Fapp.coridawn.com%2F",
    );
  });

  it("produces secure parent-domain cookie handoff spec in production and host-only in dev", () => {
    const prodSpec = buildSessionCookieHandoffSpec(
      prodEnv,
      "https://app.coridawn.com",
      "https://accounts.coridawn.com",
    );
    expect(prodSpec.secure).toBe(true);
    expect(prodSpec.httpOnly).toBe(true);
    expect(prodSpec.sameSite).toBe("lax");
    expect(prodSpec.domain).toBe(".coridawn.com");

    const devSpec = buildSessionCookieHandoffSpec(
      devEnv,
      `http://localhost:${LANE_A_LOCAL_PORTS.app}`,
      `http://localhost:${LANE_A_LOCAL_PORTS.accounts}`,
    );
    expect(devSpec.secure).toBe(false);
    expect(devSpec.domain).toBeUndefined();
  });
});

describe("Canonical RBAC permission matrix & server guards", () => {
  it("normalizes legacy role aliases and fails closed to external_ca", () => {
    expect(normalizeCanonicalRole("owner")).toBe("owner");
    expect(normalizeCanonicalRole("admin")).toBe("accountant");
    expect(normalizeCanonicalRole("accountant")).toBe("accountant");
    expect(normalizeCanonicalRole("member")).toBe("staff");
    expect(normalizeCanonicalRole("staff")).toBe("staff");
    expect(normalizeCanonicalRole("ca_auditor")).toBe("external_ca");
    expect(normalizeCanonicalRole("viewer")).toBe("external_ca");
    expect(normalizeCanonicalRole("unknown_role")).toBe("external_ca");
    expect(normalizeCanonicalRole(null)).toBe("external_ca");
  });

  it("grants Owner full permissions including billing, team, and approval overrides", () => {
    expect(hasPermission("owner", "billing:manage")).toBe(true);
    expect(hasPermission("owner", "team:manage")).toBe(true);
    expect(hasPermission("owner", "approval:override")).toBe(true);
    expect(hasPermission("owner", "voucher:delete")).toBe(true);
    expect(isReadOnlyRole("owner")).toBe(false);
  });

  it("grants Accountant accounting/approval review rights without team/billing/override", () => {
    expect(hasPermission("accountant", "voucher:post")).toBe(true);
    expect(hasPermission("accountant", "voucher:reverse")).toBe(true);
    expect(hasPermission("accountant", "approval:approve")).toBe(true);
    expect(hasPermission("accountant", "fiscal_year:close")).toBe(true);
    expect(hasPermission("accountant", "duplicates.override")).toBe(true);
    expect(hasPermission("accountant", "imports.override_duplicates")).toBe(
      true,
    );
    expect(hasPermission("accountant", "team:manage")).toBe(false);
    expect(hasPermission("accountant", "billing:manage")).toBe(false);
    expect(hasPermission("accountant", "approval:override")).toBe(false);
  });

  it("restricts Staff from reverse/delete/approve/billing/team permissions", () => {
    expect(hasPermission("staff", "voucher:draft")).toBe(true);
    expect(hasPermission("staff", "voucher:post")).toBe(true);
    expect(hasPermission("staff", "approval:submit")).toBe(true);
    expect(hasPermission("staff", "voucher:reverse")).toBe(false);
    expect(hasPermission("staff", "voucher:delete")).toBe(false);
    expect(hasPermission("staff", "approval:approve")).toBe(false);
    expect(hasPermission("staff", "billing:manage")).toBe(false);
    expect(hasPermission("staff", "team:manage")).toBe(false);
    expect(hasPermission("staff", "duplicates.override")).toBe(false);
    expect(hasPermission("staff", "imports.override_duplicates")).toBe(false);
  });

  it("enforces strictly read-only + audit/export access for External CA even with overrides", () => {
    expect(isReadOnlyRole("external_ca")).toBe(true);

    for (const perm of READ_ONLY_PERMISSIONS) {
      expect(
        hasPermission("external_ca", perm),
        `External CA should have ${perm}`,
      ).toBe(true);
    }

    for (const perm of MUTATION_PERMISSIONS) {
      const decision = authorizeRole("external_ca", perm, {
        external_ca: [perm],
      });
      expect(
        decision.allowed,
        `External CA MUST be denied ${perm} even with override`,
      ).toBe(false);
      expect(decision.readOnly).toBe(true);
    }

    const permsWithAttemptedOverride = getRolePermissions("external_ca", {
      external_ca: [
        "voucher:post",
        "voucher:delete",
        "approval:approve",
        "audit:export",
      ],
    });
    expect(permsWithAttemptedOverride.has("audit:export")).toBe(true);
    expect(permsWithAttemptedOverride.has("voucher:post")).toBe(false);
    expect(permsWithAttemptedOverride.has("voucher:delete")).toBe(false);
    expect(permsWithAttemptedOverride.has("approval:approve")).toBe(false);

    expect(() => assertRolePermission("external_ca", "voucher:post")).toThrow(
      RbacForbiddenError,
    );
  });
});
