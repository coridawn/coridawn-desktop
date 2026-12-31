import {
  financialYearOf,
  systemClock,
  type IsoDate,
  type Period,
  type ReportScope,
} from "@coridawn/contracts";
import type { PlanFeatureKey } from "@coridawn/config/plans";
import { reportScope, resolveTenant, type Tenant } from "./tenant-context";
import { authorize, type Permission } from "@coridawn/services/security";
import {
  assertCompanyWriteAllowed,
  assertPlanFeature,
} from "@coridawn/services";
import {
  DuplicateGuardError,
  DuplicateOverrideForbiddenError,
  type DuplicateMatch,
} from "@coridawn/services/duplicates";
import { sanitizeActionError } from "./safe-error";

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

export interface WriteGateOptions {
  /** Allow billing recovery / plan renewal mutations while company subscription is locked. */
  allowWhenLocked?: boolean;
  /** Optional feature entitlement key enforced server-side. */
  requiredFeature?: PlanFeatureKey;
}

/** Write gate: enforces viewer read-only lock, granular RBAC permission, and subscription entitlements. */
export async function writeGate(
  requiredPermission?: Permission,
  options?: WriteGateOptions,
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
  if (!options?.allowWhenLocked) {
    try {
      await assertCompanyWriteAllowed(gate.tenant.companyId);
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Subscription locked. Renew your plan to edit records.",
        code: "SUBSCRIPTION_LOCKED",
      };
    }
  }
  if (options?.requiredFeature) {
    try {
      await assertPlanFeature(gate.tenant.companyId, options.requiredFeature);
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Upgrade your plan to unlock this feature.",
        code: "UPGRADE_REQUIRED",
      };
    }
  }
  return gate;
}

/** The shape every lane action returns: data, or a message the screen can show. */
export type GateResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code: string;
      duplicateMatches?: DuplicateMatch[];
    };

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
    if (err instanceof DuplicateOverrideForbiddenError) {
      return {
        ok: false,
        error: err.message,
        code: "ROLE_FORBIDDEN",
      };
    }
    if (err instanceof DuplicateGuardError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        duplicateMatches: err.matches,
      };
    }
    return {
      ok: false,
      error: sanitizeActionError(
        err,
        `Could not ${what}. Please try again.`,
        what,
      ),
      code: "ACTION_FAILED",
    };
  }
}
