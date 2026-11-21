import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  generatePasskeyLoginChallenge,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

const Schema = z.object({
  email: z.string().email().optional().or(z.literal("")),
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
  const origin = request.headers.get("origin") ?? new URL(ACCOUNTS_URL).origin;
  const result = await generatePasskeyLoginChallenge({
    email: body.success && body.data.email ? body.data.email : undefined,
    origin,
  });

  return NextResponse.json({ ok: true, ...result });
}
