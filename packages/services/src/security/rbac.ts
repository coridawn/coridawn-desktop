import Decimal from "decimal.js";

export type AppRole =
  | "owner"
  | "admin"
  | "accountant"
  | "staff"
  | "member"
  | "ca_auditor"
  | "viewer";

export type Permission =
  | "report:view"
  | "audit:view"
  | "voucher:draft"
  | "voucher:post"
  | "voucher:reverse"
  | "master:write"
  | "gst:export"
  | "fiscal_year:close"
  | "team:manage"
  | "settings:manage"
  | "approval:override"
  | "cc.view"
  | "cc.manage"
  | "pc.view"
  | "pc.manage"
  | "analysis.reclassify"
  | "allocation.run"
  | "budget.manage"
  | "budget.approve"
  | "budget.override"
  | "analysis.report.view"
  | "duplicates.override"
  | "imports.override_duplicates";

export interface RoleDefinition {
  role: "owner" | "admin" | "staff" | "ca_auditor" | "viewer";
  label: string;
  description: string;
  permissions: Permission[];
}

export const ROLE_MATRIX: RoleDefinition[] = [
  {
    role: "owner",
    label: "Owner",
    description:
      "Full business control including team roles, statutory closing, and high-value approval overrides.",
    permissions: [
      "report:view",
      "audit:view",
      "voucher:draft",
      "voucher:post",
      "voucher:reverse",
      "master:write",
      "gst:export",
      "fiscal_year:close",
      "team:manage",
      "settings:manage",
      "approval:override",
      "cc.view",
      "cc.manage",
      "pc.view",
      "pc.manage",
      "analysis.reclassify",
      "allocation.run",
      "budget.manage",
      "budget.approve",
      "budget.override",
      "analysis.report.view",
      "duplicates.override",
      "imports.override_duplicates",
    ],
  },
  {
    role: "admin",
    label: "Accountant / Admin",
    description:
      "Manage books, post/reverse entries, close financial years, and export GST returns.",
    permissions: [
      "report:view",
      "audit:view",
      "voucher:draft",
      "voucher:post",
      "voucher:reverse",
      "master:write",
      "gst:export",
      "fiscal_year:close",
      "settings:manage",
      "cc.view",
      "cc.manage",
      "pc.view",
      "pc.manage",
      "analysis.reclassify",
      "allocation.run",
      "budget.manage",
      "budget.approve",
      "budget.override",
      "analysis.report.view",
      "duplicates.override",
      "imports.override_duplicates",
    ],
  },
  {
    role: "staff",
    label: "Staff / Clerk",
    description:
      "Create sales/purchase vouchers and maintain party/item masters within approval limits.",
    permissions: [
      "report:view",
      "voucher:draft",
      "voucher:post",
      "master:write",
      "cc.view",
      "pc.view",
    ],
  },
  {
    role: "ca_auditor",
    label: "External CA (Read-Only)",
    description:
      "Read-only Chartered Accountant access to Financial Statements, GST returns/2B, MSME tracker, and audit trail.",
    permissions: [
      "report:view",
      "audit:view",
      "gst:export",
      "cc.view",
      "pc.view",
      "analysis.report.view",
    ],
  },
  {
    role: "viewer",
    label: "Viewer (Read-Only)",
    description:
      "Inspect statements, statutory reports, and immutable audit trail with zero write access.",
    permissions: [
      "report:view",
      "audit:view",
      "cc.view",
      "pc.view",
      "analysis.report.view",
    ],
  },
];

export type RoleOverrides = Partial<
  Record<"admin" | "staff" | "ca_auditor" | "viewer", Permission[]>
>;

export interface AuthorizationResult {
  allowed: boolean;
  normalizedRole: "owner" | "admin" | "staff" | "ca_auditor" | "viewer";
  reason?: string;
}

export function normalizeRole(
  rawRole: string | null | undefined,
): "owner" | "admin" | "staff" | "ca_auditor" | "viewer" {
  const lower = (rawRole ?? "").trim().toLowerCase();
  if (lower === "owner") return "owner";
  if (lower === "admin" || lower === "accountant") return "admin";
  if (lower === "staff" || lower === "member") return "staff";
  if (lower === "ca_auditor" || lower === "ca" || lower === "auditor")
    return "ca_auditor";
  return "viewer";
}

export function getPermissionsForRole(
  role: string | null | undefined,
  overrides?: RoleOverrides,
): Set<Permission> {
  const normalized = normalizeRole(role);
  if (normalized === "owner") {
    return new Set(ROLE_MATRIX[0]!.permissions);
  }
  const custom = overrides?.[normalized];
  if (Array.isArray(custom)) {
    return new Set(custom);
  }
  const found = ROLE_MATRIX.find((r) => r.role === normalized);
  return new Set(found?.permissions ?? []);
}

export function authorize(
  role: string | null | undefined,
  permission: Permission,
  overrides?: RoleOverrides,
): AuthorizationResult {
  const normalizedRole = normalizeRole(role);
  const perms = getPermissionsForRole(normalizedRole, overrides);
  if (perms.has(permission)) {
    return { allowed: true, normalizedRole };
  }
  return {
    allowed: false,
    normalizedRole,
    reason: `Role '${normalizedRole}' does not have '${permission}' permission.`,
  };
}

export function assertAuthorized(
  role: string | null | undefined,
  permission: Permission,
  overrides?: RoleOverrides,
): void {
  const res = authorize(role, permission, overrides);
  if (!res.allowed) {
    throw new Error(res.reason ?? "Permission denied.");
  }
}

export interface CompanySecurityPolicy {
  makerCheckerEnabled: boolean;
  approvalThreshold: string;
  roleOverrides: RoleOverrides;
}

export function checkMakerCheckerRequired(
  policy: Pick<
    CompanySecurityPolicy,
    "makerCheckerEnabled" | "approvalThreshold"
  >,
  role: string | null | undefined,
  amount: string | number,
): boolean {
  if (!policy.makerCheckerEnabled) return false;
  if (authorize(role, "approval:override").allowed) return false;
  return new Decimal(amount || "0").gt(
    new Decimal(policy.approvalThreshold || "0"),
  );
}
