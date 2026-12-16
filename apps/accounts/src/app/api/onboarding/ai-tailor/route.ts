import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@coridawn/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@coridawn/config/urls";
import { tailorIndustryWithAi } from "@coridawn/services";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  industryTags: z.array(z.string().trim().max(60)).max(20).default([]),
  description: z.string().trim().max(500).optional(),
  stateCode: z.string().trim().max(4).optional(),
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
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid industry tailoring input." },
      { status: 400 },
    );
  }

  const result = await tailorIndustryWithAi(parsed.data);
  return NextResponse.json({ ok: true, ...result });
}
