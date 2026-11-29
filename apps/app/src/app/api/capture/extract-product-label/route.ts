import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate } from "@/lib/tenant-gate";
import { extractProductLabel } from "@indisoftpro/services/capture";

export const dynamic = "force-dynamic";

const extractLabelSchema = z.object({
  barcodeHint: z.string().trim().max(128).optional(),
  ocrTextHint: z.string().max(4000).optional(),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = extractLabelSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid label extraction payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await extractProductLabel(gate.scope, parsed.data);
  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
