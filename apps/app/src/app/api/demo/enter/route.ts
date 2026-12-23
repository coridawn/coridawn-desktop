import { NextResponse } from "next/server";
import {
  buildDemoCookieOptions,
  createDemoSandboxSession,
  isDemoSandboxAllowed,
} from "@/features/demo";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  if (!isDemoSandboxAllowed()) {
    return NextResponse.json(
      { ok: false, error: "Live demo sandbox is disabled." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let workspaceKey: string | null = null;
  try {
    const body = (await req.json()) as { workspaceKey?: unknown };
    if (typeof body.workspaceKey === "string") {
      workspaceKey = body.workspaceKey;
    }
  } catch {
    // Allow empty POST body to fall back to default demo company.
  }

  const session = createDemoSandboxSession({ workspaceKey });
  const cookie = buildDemoCookieOptions(session);
  const res = NextResponse.json(
    {
      ok: true,
      session: {
        sessionId: session.sessionId,
        activeCompanyId: session.activeCompanyId,
        activeWorkspaceKey: session.activeWorkspaceKey,
        expiresAtIso: session.expiresAtIso,
        nextResetAtIso: session.nextResetAtIso,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(cookie.name, cookie.value, {
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    secure: cookie.secure,
    path: cookie.path,
    maxAge: cookie.maxAgeSeconds,
  });
  return res;
}
