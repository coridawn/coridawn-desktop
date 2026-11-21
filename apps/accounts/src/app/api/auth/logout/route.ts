import { NextResponse } from "next/server";
import {
  assertSameOriginRequest,
  buildClearSessionCookies,
  extractClientMeta,
  getActiveSessionFromHeaders,
  revokeSessionToken,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Forbidden" },
      { status: 403 },
    );
  }

  const session = await getActiveSessionFromHeaders(request.headers);
  if (session) {
    const { ipAddress, userAgent } = extractClientMeta(request);
    await revokeSessionToken({
      token: session.sessionToken,
      userId: session.userId,
      ipAddress,
      userAgent,
    });
  }

  const clearCookies = await buildClearSessionCookies();
  const res = NextResponse.json(
    { ok: true, signInUrl: new URL("/sign-in", ACCOUNTS_URL).toString() },
    {
      headers: {
        "Cache-Control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    },
  );
  for (const c of clearCookies) {
    res.headers.append("Set-Cookie", c);
  }
  return res;
}
