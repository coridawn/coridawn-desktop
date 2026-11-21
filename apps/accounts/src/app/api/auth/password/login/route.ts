import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  loginWithEmailPassword,
} from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

const Schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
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
      { ok: false, error: "Invalid email or password." },
      { status: 400 },
    );
  }

  const { ipAddress, userAgent } = extractClientMeta(request);
  try {
    const result = await loginWithEmailPassword({
      ...body.data,
      ipAddress,
      userAgent,
    });
    const res = NextResponse.json({
      ok: true,
      email: result.email,
      needsPasskeyNudge: result.needsPasskeyNudge,
    });
    res.headers.append("Set-Cookie", result.setCookie);
    res.headers.append(
      "Set-Cookie",
      "isp_last_auth_method=password; Path=/; Max-Age=15552000; SameSite=Lax",
    );
    return res;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Invalid email or password.";
    return NextResponse.json(
      { ok: false, error: msg },
      { status: /too many/i.test(msg) ? 429 : 401 },
    );
  }
}
