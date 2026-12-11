import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveIndianPlaceDetails } from "@coridawn/services/integrations";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const detailsSchema = z.object({
  placeId: z.string().trim().min(1).max(255),
  sessionToken: z.string().max(128).optional(),
  mainText: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }
  try {
    const body = detailsSchema.parse(await request.json());
    const res = await resolveIndianPlaceDetails(
      body.placeId,
      body.sessionToken,
      { companyId: gate.tenant.companyId, mainText: body.mainText },
    );
    return NextResponse.json({ ok: true, ...res });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid place details payload." },
      { status: 400 },
    );
  }
}
