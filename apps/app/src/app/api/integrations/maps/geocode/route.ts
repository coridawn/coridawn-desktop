import { NextResponse } from "next/server";
import { z } from "zod";
import { geocodeIndianAddress } from "@coridawn/services/integrations";
import { GST_STATE_MAP } from "@coridawn/tax";
import { writeGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const geocodeSchema = z.object({
  address: z.string().trim().min(3).max(500),
  entityName: z.string().trim().max(200).optional(),
  locality: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  stateCode: z.string().trim().max(8).optional(),
  pincode: z.string().trim().max(10).optional(),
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
    const body = geocodeSchema.parse(await request.json());
    const stateCode = body.stateCode?.padStart(2, "0");
    const stateName = stateCode ? (GST_STATE_MAP.get(stateCode) ?? null) : null;
    const res = await geocodeIndianAddress(body.address, {
      companyId: gate.scope.companyId,
      entityName: body.entityName ?? null,
      locality: body.locality ?? null,
      city: body.city ?? null,
      stateName,
      pincode: body.pincode ?? null,
    });
    return NextResponse.json({ ok: true, ...res });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid geocode payload." },
      { status: 400 },
    );
  }
}
