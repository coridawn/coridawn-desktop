import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@indisoftpro/auth";
import { lookupPublicIfsc } from "@indisoftpro/services/gst";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code } = await context.params;
  try {
    const data = await lookupPublicIfsc(code ?? "");
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "IFSC lookup failed.";
    const status = message.includes("11-character") ? 400 : 404;
    return NextResponse.json({ error: message }, { status });
  }
}
