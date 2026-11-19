import {
  financialYearOf,
  systemClock,
  type IsoDate,
  type Period,
  type ReportScope,
} from "@indisoftpro/contracts";
import { reportScope, resolveTenant, type Tenant } from "./tenant-context";
import { authorize, type Permission } from "@indisoftpro/services/security";

/** This financial year up to today — the window masters and stock are read on. */
export function thisFy(): Period {
  const today = systemClock.today();
  const fy = financialYearOf(today);
  return {
    key: "this_fy",
    from: fy.from,
    to: today as IsoDate,
    compareFrom: null,
    compareTo: null,
  };
}

export type Gate =
  | { ok: true; tenant: Tenant; scope: ReportScope }
  | { ok: false; error: string; code: string };

const BLOCK_MESSAGES: Record<
  "signed-out" | "no-company" | "not-a-member",
  string
> = {
  "signed-out": "You are signed out. Sign in to continue.",
  "no-company": "No company is attached to this account.",
  "not-a-member": "You are not a member of this company.",
};

/** Read gate: a signed-in member of one company, with the scope built from the session. */
export async function readGate(): Promise<Gate> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: BLOCK_MESSAGES[resolved.block],
      code: resolved.block.toUpperCase(),
    };
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, thisFy()),
  };
}

/** Write gate: enforces viewer read-only lock plus optional granular RBAC permission check. */
export async function writeGate(
  requiredPermission?: Permission,
): Promise<Gate> {
  const gate = await readGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role === "viewer" || gate.tenant.role === "ca_auditor") {
    return {
      ok: false,
      error: "Read-only role cannot change masters or transactions.",
      code: "ROLE_FORBIDDEN",
    };
  }
  if (requiredPermission) {
    const authz = authorize(gate.tenant.role, requiredPermission);
    if (!authz.allowed) {
      return {
        ok: false,
        error: authz.reason ?? "You do not have permission for this action.",
        code: "ROLE_FORBIDDEN",
      };
    }
  }
  return gate;
}

/** The shape every lane action returns: data, or a message the screen can show. */
export type GateResult<T> =
  { ok: true; data: T } | { ok: false; error: string; code: string };

/** Runs one service call under a passed gate, turning throws into readable errors. */
export async function attempt<T>(
  gate: Gate,
  what: string,
  work: (scope: ReportScope, tenant: Tenant) => Promise<T>,
): Promise<GateResult<T>> {
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    return { ok: true, data: await work(gate.scope, gate.tenant) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `Could not ${what}.`,
      code: "ACTION_FAILED",
    };
  }
}
