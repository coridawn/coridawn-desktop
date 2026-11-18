import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@indisoftpro/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
import { lookupPublicGstinForOnboarding } from "@indisoftpro/services/gst";

const requestSchema = z.object({
  gstin: z.string().trim().min(15).max(15),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid 15-character GSTIN." },
      { status: 400 },
    );
  }

  try {
    const result = await lookupPublicGstinForOnboarding(parsed.data.gstin);
    return NextResponse.json(result, { status: result.valid ? 200 : 422 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "GSTIN lookup failed.",
      },
      { status: 502 },
    );
  }
}
