import { NextResponse } from "next/server";
import { z } from "zod";
import { refreshEntityGeocode } from "@coridawn/services/integrations";
import { writeGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const refreshSchema = z.object({
  entityType: z.enum(["party", "godown"]),
  entityId: z.string().uuid(),
});

export async function POST(request: Request) {
  const gate = await writeGate();
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false, error: gate.error },
      { status: gate.code === "ROLE_FORBIDDEN" ? 403 : 401 },
    );
  }
  try {
    const body = refreshSchema.parse(await request.json());
    const res = await refreshEntityGeocode(
      gate.scope,
      body.entityType,
      body.entityId,
    );
    return NextResponse.json({ ok: true, ...res });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid geocode refresh payload." },
      { status: 400 },
    );
  }
}
