import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { claimCompanionSession } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const pairSchema = z
  .object({
    pin: z.string().min(8).max(16).optional(),
    token: z.string().min(16).max(256).optional(),
    deviceLabel: z.string().min(1).max(80).optional(),
  })
  .refine((v) => Boolean(v.pin || v.token), "PIN or token is required");

function extractClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (fwd && isIP(fwd)) return fwd;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;
  return "unknown";
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = pairSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Pairing code is invalid, expired, or already used." },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }

  const result = await claimCompanionSession({
    pin: parsed.data.pin,
    token: parsed.data.token,
    deviceLabel: parsed.data.deviceLabel,
    clientIp: extractClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      {
        status: result.status,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          ...(result.retryAfterSeconds
            ? { "Retry-After": String(result.retryAfterSeconds) }
            : {}),
        },
      },
    );
  }

  return NextResponse.json(
    {
      bearerToken: result.bearerToken,
      sessionId: result.sessionId,
      maskedCompanyLabel: result.maskedCompanyLabel,
      targetContext: result.targetContext,
      expiresAt: result.expiresAt,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
