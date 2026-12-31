import { requireMembership } from "./guards";

/**
 * Canonical Phase 1 / Lane A RBAC roles.
 * Legacy DB values (`admin`, `member`, `ca_auditor`, `ca`, `auditor`, `viewer`)
 * are normalized deterministically into these 4 canonical roles + strict read-only fallback.
 */
export type CanonicalRole = "owner" | "accountant" | "staff" | "external_ca";

export type RbacPermission =
  // Read & Audit
  | "report:view"
  | "audit:view"
  | "audit:export"
  | "gst:export"
  | "approval:view"
  | "ca_portal:access"
  // Voucher & Master Writes
  | "voucher:draft"
  | "voucher:post"
  | "voucher:reverse"
  | "voucher:delete"
  | "master:write"
  | "master:delete"
  // Statutory / Admin / Billing
  | "fiscal_year:close"
  | "team:manage"
  | "settings:manage"
  | "billing:manage"
  // Maker-Checker Approvals
  | "approval:submit"
  | "approval:review"
  | "approval:approve"
  | "approval:reject"
  | "approval:request_changes"
  | "approval:escalate"
  | "approval:override"
  | "approval:policy_manage"
  | "duplicates.override"
  | "imports.override_duplicates";

export const READ_ONLY_PERMISSIONS: ReadonlySet<RbacPermission> = new Set([
  "report:view",
  "audit:view",
  "audit:export",
  "gst:export",
  "approval:view",
  "ca_portal:access",
]);

export const MUTATION_PERMISSIONS: ReadonlySet<RbacPermission> = new Set([
  "voucher:draft",
  "voucher:post",
  "voucher:reverse",
  "voucher:delete",
  "master:write",
  "master:delete",
  "fiscal_year:close",
  "team:manage",
  "settings:manage",
  "billing:manage",
  "approval:submit",
  "approval:review",
  "approval:approve",
  "approval:reject",
  "approval:request_changes",
  "approval:escalate",
  "approval:override",
  "approval:policy_manage",
  "duplicates.override",
  "imports.override_duplicates",
]);

export interface CanonicalRoleDefinition {
  role: CanonicalRole;
  label: string;
  description: string;
  readOnly: boolean;
  permissions: readonly RbacPermission[];
}

export const CANONICAL_ROLE_MATRIX: Record<
  CanonicalRole,
  CanonicalRoleDefinition
> = {
  owner: {
    role: "owner",
    label: "Owner",
    description:
      "Full control across books, billing, team roles, approval policies, and overrides.",
    readOnly: false,
    permissions: [
      "report:view",
      "audit:view",
      "audit:export",
      "gst:export",
      "approval:view",
      "ca_portal:access",
      "voucher:draft",
      "voucher:post",
      "voucher:reverse",
      "voucher:delete",
      "master:write",
      "master:delete",
      "fiscal_year:close",
      "team:manage",
      "settings:manage",
      "billing:manage",
      "approval:submit",
      "approval:review",
      "approval:approve",
      "approval:reject",
      "approval:request_changes",
      "approval:escalate",
      "approval:override",
      "approval:policy_manage",
      "duplicates.override",
      "imports.override_duplicates",
    ],
  },
  accountant: {
    role: "accountant",
    label: "Accountant",
    description:
      "Manage books, post/reverse vouchers, close fiscal years, export GST, and review approval chains.",
    readOnly: false,
    permissions: [
      "report:view",
      "audit:view",
      "audit:export",
      "gst:export",
      "approval:view",
      "voucher:draft",
      "voucher:post",
      "voucher:reverse",
      "master:write",
      "fiscal_year:close",
      "settings:manage",
      "approval:submit",
      "approval:review",
      "approval:approve",
      "approval:reject",
      "approval:request_changes",
      "approval:escalate",
      "duplicates.override",
      "imports.override_duplicates",
    ],
  },
  staff: {
    role: "staff",
    label: "Staff",
    description:
      "Draft and submit vouchers and maintain party/item masters within approval limits.",
    readOnly: false,
    permissions: [
      "report:view",
      "approval:view",
      "voucher:draft",
      "voucher:post",
      "master:write",
      "approval:submit",
    ],
  },
  external_ca: {
    role: "external_ca",
    label: "External CA (Read-Audit)",
    description:
      "Strictly read-only Chartered Accountant access to statements, GST returns, approval chains, and audit exports.",
    readOnly: true,
    permissions: [
      "report:view",
      "audit:view",
      "audit:export",
      "gst:export",
      "approval:view",
      "ca_portal:access",
    ],
  },
};

export type RolePermissionOverrides = Partial<
  Record<Exclude<CanonicalRole, "owner">, readonly RbacPermission[]>
>;

export class RbacForbiddenError extends Error {
  readonly code = "ROLE_FORBIDDEN" as const;
  readonly statusCode = 403 as const;
  readonly role: CanonicalRole;
  readonly permission: RbacPermission;

  constructor(
    role: CanonicalRole,
    permission: RbacPermission,
    message?: string,
  ) {
    super(
      message ?? `Role '${role}' does not have '${permission}' permission.`,
    );
    this.name = "RbacForbiddenError";
    this.role = role;
    this.permission = permission;
  }
}

export interface RoleAuthorizationDecision {
  allowed: boolean;
  role: CanonicalRole;
  permission: RbacPermission;
  readOnly: boolean;
  reason?: string;
}

/**
 * Normalizes raw/legacy membership role strings to the 4 canonical roles.
 * Unknown or nullish roles fail closed to `external_ca` (strictly read-only).
 */
export function normalizeCanonicalRole(
  rawRole: string | null | undefined,
): CanonicalRole {
  const lower = (rawRole ?? "").trim().toLowerCase();
  if (lower === "owner") return "owner";
  if (lower === "accountant" || lower === "admin") return "accountant";
  if (lower === "staff" || lower === "member") return "staff";
  if (
    lower === "external_ca" ||
    lower === "ca_auditor" ||
    lower === "ca" ||
    lower === "auditor" ||
    lower === "viewer"
  ) {
    return "external_ca";
  }
  return "external_ca";
}

export function isReadOnlyRole(rawRole: string | null | undefined): boolean {
  const role = normalizeCanonicalRole(rawRole);
  return CANONICAL_ROLE_MATRIX[role].readOnly;
}

/**
 * Returns the effective permission set for a role.
 * Security invariant: `external_ca` can NEVER be granted any mutation permission,
 * even if present in tenant overrides.
 */
export function getRolePermissions(
  rawRole: string | null | undefined,
  overrides?: RolePermissionOverrides,
): ReadonlySet<RbacPermission> {
  const role = normalizeCanonicalRole(rawRole);
  if (role === "owner") {
    return new Set(CANONICAL_ROLE_MATRIX.owner.permissions);
  }

  const base = overrides?.[role] ?? CANONICAL_ROLE_MATRIX[role].permissions;
  const effective = new Set<RbacPermission>(base);

  if (role === "external_ca") {
    for (const perm of effective) {
      if (MUTATION_PERMISSIONS.has(perm)) {
        effective.delete(perm);
      }
    }
  }

  return effective;
}

export function hasPermission(
  rawRole: string | null | undefined,
  permission: RbacPermission,
  overrides?: RolePermissionOverrides,
): boolean {
  return getRolePermissions(rawRole, overrides).has(permission);
}

export function authorizeRole(
  rawRole: string | null | undefined,
  permission: RbacPermission,
  overrides?: RolePermissionOverrides,
): RoleAuthorizationDecision {
  const role = normalizeCanonicalRole(rawRole);
  const readOnly = CANONICAL_ROLE_MATRIX[role].readOnly;

  if (role === "external_ca" && MUTATION_PERMISSIONS.has(permission)) {
    return {
      allowed: false,
      role,
      permission,
      readOnly: true,
      reason: `External CA (Read-Audit) role is strictly read-only and cannot perform '${permission}'.`,
    };
  }

  const allowed = getRolePermissions(role, overrides).has(permission);
  if (allowed) {
    return { allowed: true, role, permission, readOnly };
  }

  return {
    allowed: false,
    role,
    permission,
    readOnly,
    reason: `Role '${role}' does not have '${permission}' permission.`,
  };
}

export function assertRolePermission(
  rawRole: string | null | undefined,
  permission: RbacPermission,
  overrides?: RolePermissionOverrides,
): RoleAuthorizationDecision {
  const decision = authorizeRole(rawRole, permission, overrides);
  if (!decision.allowed) {
    throw new RbacForbiddenError(decision.role, permission, decision.reason);
  }
  return decision;
}

/**
 * Server guard verifying active company membership and canonical RBAC permission.
 */
export async function requireRolePermission(
  userId: string,
  companyId: string,
  permission: RbacPermission,
  overrides?: RolePermissionOverrides,
) {
  const membership = await requireMembership(userId, companyId);
  assertRolePermission(membership.role, permission, overrides);
  return {
    membership,
    role: normalizeCanonicalRole(membership.role),
  };
}
