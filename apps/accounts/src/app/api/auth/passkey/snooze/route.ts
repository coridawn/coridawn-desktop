import { NextResponse } from "next/server";
import {
  assertSameOriginRequest,
  getActiveSessionFromHeaders,
  snoozePasskeyNudge,
} from "@indisoftpro/auth";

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

  await snoozePasskeyNudge(session.userId);
  return NextResponse.json({ ok: true });
}
