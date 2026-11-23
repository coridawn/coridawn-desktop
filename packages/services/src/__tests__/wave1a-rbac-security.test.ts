import { describe, expect, it } from "vitest";
import { assertAuthorized, authorize } from "../security/rbac";

describe("Wave 1A SEC-01/SEC-02: RBAC authorize() non-throwing contract", () => {
  it("returns { allowed: false } without throwing for viewer, ca_auditor, and staff on team:manage", () => {
    for (const role of ["viewer", "ca_auditor", "staff", "member", "auditor"]) {
      const res = authorize(role, "team:manage");
      expect(res.allowed).toBe(false);
      expect(res.reason).toBeTruthy();
      expect(() => assertAuthorized(role, "team:manage")).toThrow();
    }
  });

  it("allows owner to manage team and reverse/post vouchers", () => {
    expect(authorize("owner", "team:manage").allowed).toBe(true);
    expect(authorize("owner", "voucher:reverse").allowed).toBe(true);
    expect(authorize("owner", "settings:manage").allowed).toBe(true);
  });

  it("blocks staff from voucher:reverse and settings:manage while allowing voucher:post", () => {
    expect(authorize("staff", "voucher:post").allowed).toBe(true);
    expect(authorize("staff", "voucher:draft").allowed).toBe(true);
    expect(authorize("staff", "voucher:reverse").allowed).toBe(false);
    expect(authorize("staff", "settings:manage").allowed).toBe(false);
  });

  it("blocks ca_auditor and viewer from all write permissions", () => {
    const writePerms = [
      "voucher:draft",
      "voucher:post",
      "voucher:reverse",
      "master:write",
      "settings:manage",
      "team:manage",
    ] as const;

    for (const role of ["ca_auditor", "viewer"]) {
      for (const perm of writePerms) {
        expect(authorize(role, perm).allowed).toBe(false);
      }
    }
  });
});
