import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cacheVoucherDistanceKm,
  calculateEwayDistanceKm,
} from "@coridawn/services/integrations";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const distanceSchema = z.object({
  origin: z.string().trim().min(2).max(300),
  destination: z.string().trim().min(2).max(300),
  voucherId: z.string().uuid().optional(),
  includeDuration: z.boolean().optional(),
});

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }
  try {
    const body = distanceSchema.parse(await request.json());
    const res = await calculateEwayDistanceKm(body.origin, body.destination, {
      companyId: gate.tenant.companyId,
      includeDuration: Boolean(body.includeDuration),
    });
    if (body.voucherId && res.distanceKm) {
      await cacheVoucherDistanceKm(gate.scope, body.voucherId, res.distanceKm);
    }
    return NextResponse.json({ ok: true, ...res });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Both dispatch and destination locations are required.",
      },
      { status: 400 },
    );
  }
}
