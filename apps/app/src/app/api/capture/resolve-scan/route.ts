import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate } from "@/lib/tenant-gate";
import { resolveSmartScan } from "@/lib/capture/resolve-scan-service";

export const dynamic = "force-dynamic";

const resolveScanSchema = z.object({
  rawValue: z.string().trim().min(1).max(8192),
  kind: z.enum(["barcode", "qr"]).optional(),
  allowAiEnrichment: z.boolean().default(true),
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
  const parsed = resolveScanSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid rawValue to resolve." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await resolveSmartScan(
    { companyId: gate.scope.companyId, userId: gate.scope.userId },
    parsed.data,
  );

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
