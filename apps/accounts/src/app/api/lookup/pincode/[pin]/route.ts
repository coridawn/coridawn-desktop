import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@indisoftpro/auth";
import { lookupPublicPincode } from "@indisoftpro/services/gst";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ pin: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pin } = await context.params;
  try {
    const data = await lookupPublicPincode(pin ?? "");
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "PIN code lookup failed.";
    const status = message.includes("6-digit") ? 400 : 404;
    return NextResponse.json({ error: message }, { status });
  }
}
