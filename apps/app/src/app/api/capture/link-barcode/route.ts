import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { writeGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const dbSql = createSql();

const linkBarcodeSchema = z.object({
  stockItemId: z.string().uuid(),
  barcode: z.string().trim().min(1).max(128),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const gate = await writeGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = linkBarcodeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid stockItemId and barcode." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const updated = await withTenantTx(
      dbSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const [item] = await tx
          .select({
            id: schema.stockItem.id,
            name: schema.stockItem.name,
            barcode: schema.stockItem.barcode,
          })
          .from(schema.stockItem)
          .where(
            and(
              eq(schema.stockItem.companyId, gate.scope.companyId),
              eq(schema.stockItem.id, parsed.data.stockItemId),
              eq(schema.stockItem.isActive, true),
            ),
          )
          .limit(1);

        if (!item) return null;

        await tx
          .update(schema.stockItem)
          .set({
            barcode: parsed.data.barcode,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.stockItem.companyId, gate.scope.companyId),
              eq(schema.stockItem.id, parsed.data.stockItemId),
            ),
          );

        return {
          stockItemId: item.id,
          name: item.name,
          barcode: parsed.data.barcode,
        };
      },
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Stock item not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { ok: true, item: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not link barcode to that stock item.",
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }
}
