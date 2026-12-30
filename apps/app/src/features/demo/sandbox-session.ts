import { createHash, randomBytes } from "node:crypto";
import { DEMO_WORKSPACE_CATALOG, resolveDemoWorkspace } from "./catalog";
import type {
  DemoCookieConfig,
  DemoSandboxSession,
  DemoWorkspaceKey,
} from "./types";

export const DEMO_SESSION_COOKIE_NAME = "coridawn_demo_session";
export const DEMO_SESSION_TTL_SECONDS = 60 * 60; // 1 hour (matches QStash reset cadence)

/**
 * Computes the top of the next UTC hour so visitors always see an accurate
 * countdown to the next scheduled QStash sandbox reset.
 */
export function computeNextHourlyResetIso(now = new Date()): string {
  const next = new Date(now.getTime());
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return next.toISOString();
}

export function isDemoSandboxAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const explicitFlag = (env.ENABLE_LIVE_DEMO ?? "").trim().toLowerCase();
  if (explicitFlag === "false" || explicitFlag === "0") return false;
  if (explicitFlag === "true" || explicitFlag === "1") return true;
  // Default on outside strict production unless explicitly enabled.
  return (env.NODE_ENV ?? "").trim().toLowerCase() !== "production";
}

/**
 * Creates a zero-signup sandboxed demo session scoped strictly to the 3
 * synthetic Indian demo companies (never accesses real customer tenants).
 */
export function createDemoSandboxSession(params?: {
  workspaceKey?: DemoWorkspaceKey | string | null;
  now?: Date;
  ttlSeconds?: number;
}): DemoSandboxSession {
  const now = params?.now ?? new Date();
  const ttlSeconds = params?.ttlSeconds ?? DEMO_SESSION_TTL_SECONDS;
  const workspace = resolveDemoWorkspace(params?.workspaceKey);

  const sessionId = `demo_${randomBytes(12).toString("hex")}`;
  const rawToken = randomBytes(24).toString("base64url");
  const shortHash = createHash("sha256")
    .update(sessionId)
    .digest("hex")
    .slice(0, 8);
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  return {
    sessionId,
    token: rawToken,
    userId: `demo-visitor-${shortHash}`,
    email: `visitor-${shortHash}@sandbox.coridawn.example`,
    activeCompanyId: workspace.companyId,
    activeWorkspaceKey: workspace.key,
    availableCompanyIds: DEMO_WORKSPACE_CATALOG.map((w) => w.companyId),
    isSandbox: true,
    createdAtIso: now.toISOString(),
    expiresAtIso: expiresAt.toISOString(),
    nextResetAtIso: computeNextHourlyResetIso(now),
  };
}

export function isDemoSessionExpired(
  session: Pick<DemoSandboxSession, "expiresAtIso">,
  now = new Date(),
): boolean {
  return new Date(session.expiresAtIso).getTime() <= now.getTime();
}

export function buildDemoCookieOptions(
  session: Pick<DemoSandboxSession, "token">,
  options?: { isProd?: boolean; maxAgeSeconds?: number },
): DemoCookieConfig {
  return {
    name: DEMO_SESSION_COOKIE_NAME,
    value: session.token,
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(options?.isProd ?? process.env.NODE_ENV === "production"),
    path: "/",
    maxAgeSeconds: options?.maxAgeSeconds ?? DEMO_SESSION_TTL_SECONDS,
  };
}
