import { NextResponse } from "next/server";
import { z } from "zod";
import {
  BridgeSkipDependencyError,
  skipBridgeSyncItems,
} from "@indisoftpro/services/bridge";
import { requireBridgeMutationTenant } from "../../../_shared";

export const dynamic = "force-dynamic";

const bulkSkipSchema = z.object({
  mode: z.enum(["selected", "needs_fix", "entity_type", "restore"]),
  itemIds: z.array(z.string().uuid()).max(2000).optional(),
  entityType: z.string().trim().max(48).optional(),
  reason: z.string().trim().max(240).optional(),
  skipDependentVouchers: z.boolean().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireBridgeMutationTenant(req, id, "batch id");
  if (!auth.ok) return auth.response;

  const rawBody = await req.json().catch(() => null);
  const parsed = bulkSkipSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bulk skip payload", details: parsed.error.flatten() },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const res = await skipBridgeSyncItems({
      companyId: auth.tenant.companyId,
      userId: auth.tenant.userId,
      role: auth.tenant.role,
      batchId: auth.id,
      mode: parsed.data.mode,
      itemIds: parsed.data.itemIds,
      entityType: parsed.data.entityType,
      reason: parsed.data.reason,
      skipDependentVouchers: parsed.data.skipDependentVouchers,
    });
    return NextResponse.json(res, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof BridgeSkipDependencyError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          dependentVoucherCount: err.dependentVoucherIds.length,
          dependentVoucherNames: err.dependentVoucherNames,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    const msg = err instanceof Error ? err.message : "Bulk skip failed.";
    return NextResponse.json(
      { error: msg },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
