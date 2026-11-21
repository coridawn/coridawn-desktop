import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  getActiveSessionFromHeaders,
  verifyAndSavePasskeyRegistration,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

const Schema = z.object({
  name: z.string().max(80).optional(),
  credential: z.object({
    id: z.string(),
    response: z.object({
      clientDataJSON: z.string(),
      attestationObject: z.string(),
      transports: z.array(z.string()).optional(),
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

  const session = await getActiveSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const body = Schema.safeParse(await request.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid passkey registration payload." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  const origin = request.headers.get("origin") ?? new URL(ACCOUNTS_URL).origin;
  try {
    const passkey = await verifyAndSavePasskeyRegistration({
      userId: session.userId,
      email: session.email,
      origin,
      name: body.data.name,
      credential: body.data.credential,
      ipAddress,
      userAgent,
    });
    return NextResponse.json({ ok: true, passkey });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Could not register passkey.",
      },
      { status: 400 },
    );
  }
}
