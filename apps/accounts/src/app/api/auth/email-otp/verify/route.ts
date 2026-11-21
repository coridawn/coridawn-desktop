import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  verifyEmailOtp,
} from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

const Schema = z.object({
  email: z.string().email(),
  code: z.string().min(6).max(8),
  rememberMe: z.boolean().optional(),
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
      { ok: false, error: "Enter a valid email and 6-digit code." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  try {
    const result = await verifyEmailOtp({
      email: body.data.email,
      code: body.data.code,
      purpose: "login",
      rememberMe: body.data.rememberMe,
      ipAddress,
      userAgent,
    });

    if (result.mode === "needs_signup") {
      return NextResponse.json({
        ok: true,
        mode: "needs_signup",
        email: result.email,
        signupToken: result.signupToken,
      });
    }

    if (result.mode === "signed_in") {
      const res = NextResponse.json({
        ok: true,
        mode: "signed_in",
        email: result.email,
        needsPasskeyNudge: result.needsPasskeyNudge,
      });
      res.headers.append("Set-Cookie", result.setCookie);
      res.headers.append(
        "Set-Cookie",
        "isp_last_auth_method=email; Path=/; Max-Age=15552000; SameSite=Lax",
      );
      return res;
    }

    return NextResponse.json({ ok: true, mode: result.mode });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Invalid verification code.";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
