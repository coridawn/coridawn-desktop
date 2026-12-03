import { NextResponse } from "next/server";
import type { IsoDate } from "@indisoftpro/contracts";
import {
  auditCpcIntegrity,
  inferCpcIntelligenceInputSchema,
  inferLineCpcIntelligence,
} from "@indisoftpro/services/cpc";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 401 });
  }

  try {
    const raw = await request.json();
    const parsed = inferCpcIntelligenceInputSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request body" },
        { status: 400 },
      );
    }
    const result = await inferLineCpcIntelligence(gate.scope, parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to infer Cost & Profit Centre intelligence",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromDate = from && isoRe.test(from) ? (from as IsoDate) : undefined;
    const toDate = to && isoRe.test(to) ? (to as IsoDate) : undefined;
    const result = await auditCpcIntegrity(gate.scope, { fromDate, toDate });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to audit Cost & Profit Centre integrity",
      },
      { status: 500 },
    );
  }
}
