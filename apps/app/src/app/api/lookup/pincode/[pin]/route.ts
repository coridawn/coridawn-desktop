import { NextResponse } from "next/server";
import { lookupPublicPincode } from "@indisoftpro/services/gst";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ pin: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok && resolution.block !== "no-company") {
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
