import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  sendEmailOtp,
} from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

const Schema = z.object({
  email: z.string().email(),
  purpose: z.enum(["login", "step_up", "recovery"]).optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Forbidden request origin." },
      { status: 403 },
    );
  }

  const body = Schema.safeParse(await request.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json(
      { ok: false, error: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  try {
    const result = await sendEmailOtp({
      email: body.data.email,
      purpose: body.data.purpose,
      ipAddress,
      userAgent,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not send verification code.";
    const status = /too many|wait/i.test(msg) ? 429 : 400;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
