import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  verifyPasskeyLoginChallenge,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

const Schema = z.object({
  challengeId: z.string().uuid(),
  credential: z.object({
    id: z.string(),
    rawId: z.string().optional(),
    response: z.object({
      clientDataJSON: z.string(),
      authenticatorData: z.string(),
      signature: z.string(),
    }),
  }),
});

export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Forbidden" },
      { status: 403 },
    );
  }

  const body = Schema.safeParse(await request.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid passkey sign-in payload." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  const origin = request.headers.get("origin") ?? new URL(ACCOUNTS_URL).origin;
  try {
    const result = await verifyPasskeyLoginChallenge({
      challengeId: body.data.challengeId,
      origin,
      credential: body.data.credential,
      ipAddress,
      userAgent,
    });
    const res = NextResponse.json({
      ok: true,
      email: result.email,
      userId: result.userId,
    });
    res.headers.append("Set-Cookie", result.setCookie);
    res.headers.append(
      "Set-Cookie",
      "isp_last_auth_method=passkey; Path=/; Max-Age=15552000; SameSite=Lax",
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Passkey authentication failed.",
      },
      { status: 401 },
    );
  }
}
