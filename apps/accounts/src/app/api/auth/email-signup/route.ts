import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  completeEmailSignup,
  extractClientMeta,
} from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

const Schema = z.object({
  signupToken: z.string().min(10),
  name: z.string().min(2),
  phone: z.string().optional().nullable(),
  acceptTerms: z.boolean(),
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
      { ok: false, error: "Complete all required fields." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  try {
    const result = await completeEmailSignup({
      ...body.data,
      ipAddress,
      userAgent,
    });
    const res = NextResponse.json({
      ok: true,
      userId: result.userId,
      email: result.email,
    });
    res.headers.append("Set-Cookie", result.setCookie);
    res.headers.append(
      "Set-Cookie",
      "isp_last_auth_method=email; Path=/; Max-Age=15552000; SameSite=Lax",
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Could not create account.",
      },
      { status: 400 },
    );
  }
}
