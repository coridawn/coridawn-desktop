import { NextResponse } from "next/server";
import { enterLiveDemoSandboxSession } from "@coridawn/auth";
import {
  buildDemoCookieOptions,
  createDemoSandboxSession,
  isDemoSandboxAllowed,
  resolveDemoWorkspace,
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

  const workspace = resolveDemoWorkspace(workspaceKey);

  let authDemo: Awaited<ReturnType<typeof enterLiveDemoSandboxSession>>;
  try {
    authDemo = await enterLiveDemoSandboxSession(
      workspace.slug,
      workspace.legalName,
    );
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const message =
      err instanceof Error
        ? err.message
        : "Could not start the live demo sandbox.";
    return NextResponse.json(
      { ok: false, error: message, code: code ?? "DEMO_ENTER_FAILED" },
      {
        status: code === "DEMO_NOT_SEEDED" ? 409 : 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const session = createDemoSandboxSession({ workspaceKey: workspace.key });
  const cookie = buildDemoCookieOptions(session);
  const redirectTo = `/c/${authDemo.companyHandle}`;
  const res = NextResponse.json(
    {
      ok: true,
      redirectTo,
      session: {
        sessionId: session.sessionId,
        activeCompanyId: authDemo.companyId,
        activeCompanyHandle: authDemo.companyHandle,
        activeWorkspaceKey: session.activeWorkspaceKey,
        expiresAtIso: session.expiresAtIso,
        nextResetAtIso: session.nextResetAtIso,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  // Set metadata cookie via res.cookies FIRST because NextResponse.cookies.set()
  // replaces any raw Set-Cookie headers appended earlier.
  res.cookies.set(cookie.name, cookie.value, {
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    secure: cookie.secure,
    path: cookie.path,
    maxAge: cookie.maxAgeSeconds,
  });
  res.headers.append("Set-Cookie", authDemo.setCookie);
  return res;
}
