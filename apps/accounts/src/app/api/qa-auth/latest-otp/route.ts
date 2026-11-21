import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { readDevAuthEmails } from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const isDevOrQa =
    process.env.NODE_ENV !== "production" || process.env.QA_MODE === "1";
  if (!isDevOrQa) {
    return new NextResponse(null, { status: 404 });
  }

  if (process.env.QA_MODE === "1") {
    const provided = request.headers.get("x-qa-secret") ?? "";
    const expected = process.env.QA_SESSION_SECRET ?? "";
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) {
      return new NextResponse(null, { status: 404 });
    }
  }

  const url = new URL(request.url);
  const email = url.searchParams.get("email") ?? undefined;
  const entries = await readDevAuthEmails(email);
  return NextResponse.json({
    ok: true,
    latestOtp: entries.find((e) => e.kind === "otp")?.code ?? null,
    entries,
  });
}
