import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate } from "@/lib/tenant-gate";
import { resolveBarcode } from "@indisoftpro/services/capture";

export const dynamic = "force-dynamic";

const resolveBarcodeSchema = z.object({
  barcode: z.string().trim().min(1).max(128),
  allowExternalCatalog: z.boolean().optional(),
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
  const parsed = resolveBarcodeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid barcode string." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await resolveBarcode(gate.scope, parsed.data.barcode, {
    allowExternalCatalog: parsed.data.allowExternalCatalog ?? false,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
