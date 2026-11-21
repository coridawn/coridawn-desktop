import { NextResponse } from "next/server";
import {
  assertSameOriginRequest,
  generatePasskeyRegistrationChallenge,
  getActiveSessionFromHeaders,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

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

  const origin = request.headers.get("origin") ?? new URL(ACCOUNTS_URL).origin;
  const options = await generatePasskeyRegistrationChallenge({
    userId: session.userId,
    email: session.email,
    name: session.name,
    origin,
  });

  return NextResponse.json({ ok: true, options });
}
