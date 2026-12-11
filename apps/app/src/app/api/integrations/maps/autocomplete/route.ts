import { NextResponse } from "next/server";
import { z } from "zod";
import { autocompleteIndianAddress } from "@coridawn/services/integrations";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  query: z.string().trim().min(3).max(200),
  sessionToken: z.string().max(128).optional(),
  stateCode: z.string().max(8).optional(),
  pincode: z.string().max(10).optional(),
});

export async function GET(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    query: searchParams.get("query") ?? "",
    sessionToken: searchParams.get("sessionToken") ?? undefined,
    stateCode: searchParams.get("stateCode") ?? undefined,
    pincode: searchParams.get("pincode") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({
      ok: true,
      configured: true,
      suggestions: [],
    });
  }

  const res = await autocompleteIndianAddress(
    parsed.data.query,
    parsed.data.sessionToken,
    {
      companyId: gate.tenant.companyId,
      stateCode: parsed.data.stateCode,
      pincode: parsed.data.pincode,
    },
  );
  return NextResponse.json({ ok: true, ...res });
}

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }
  try {
    const body = querySchema.parse(await request.json());
    const res = await autocompleteIndianAddress(
      body.query,
      body.sessionToken,
      {
        companyId: gate.tenant.companyId,
        stateCode: body.stateCode,
        pincode: body.pincode,
      },
    );
    return NextResponse.json({ ok: true, ...res });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid address lookup payload." },
      { status: 400 },
    );
  }
}
