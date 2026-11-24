import { NextResponse } from "next/server";
import { lookupPublicIfsc } from "@indisoftpro/services/gst";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok && resolution.block !== "no-company") {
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
