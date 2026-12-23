import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveTenant } from "@/lib/tenant-context";
import { lookupBarcodeWaterfall } from "@/features/capture/barcode-lookup";
import { sanitizeActionError } from "@/lib/safe-error";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  code: z.string().trim().min(1).max(2048),
});

export async function POST(req: Request) {
  try {
    const resolved = await resolveTenant();
    const rawBody = await req.json().catch(() => null);
    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Please provide a valid barcode or QR payload." },
        { status: 400 },
      );
    }

    const result = await lookupBarcodeWaterfall({
      code: parsed.data.code,
      companyId: resolved.ok ? resolved.tenant.companyId : undefined,
      userId: resolved.ok ? resolved.tenant.userId : undefined,
      skipDb: !resolved.ok,
    });

    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: sanitizeActionError(
          err,
          "Barcode lookup failed. You can still enter item details manually.",
          "barcode-lookup",
        ),
      },
      { status: 500 },
    );
  }
}
