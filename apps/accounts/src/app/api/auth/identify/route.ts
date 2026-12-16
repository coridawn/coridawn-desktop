import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOriginRequest,
  extractClientMeta,
  identifyAuthEmail,
} from "@coridawn/auth";

export const dynamic = "force-dynamic";

const IdentifySchema = z.object({
  email: z.string().trim().email(),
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

  const parsed = IdentifySchema.safeParse(
    await request.json().catch(() => ({})),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const { ipAddress } = extractClientMeta(request);
  try {
    const result = await identifyAuthEmail({
      email: parsed.data.email,
      ipAddress,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not check account state.";
    const status = /too many/i.test(msg) ? 429 : 400;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
