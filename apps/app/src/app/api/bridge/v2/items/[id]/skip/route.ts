import { NextResponse } from "next/server";
import { z } from "zod";
import {
  BridgeSkipDependencyError,
  skipBridgeSyncItems,
} from "@indisoftpro/services/bridge";
import { requireBridgeMutationTenant } from "../../../_shared";

export const dynamic = "force-dynamic";

const skipItemSchema = z
  .object({
    action: z.enum(["skip", "restore"]).optional(),
    reason: z.string().trim().max(240).optional(),
    skipDependentVouchers: z.boolean().optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireBridgeMutationTenant(req, id, "item id");
  if (!auth.ok) return auth.response;

  const rawBody = await req.json().catch(() => ({}));
  const parsed = skipItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid skip payload", details: parsed.error.flatten() },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const mode = parsed.data?.action === "restore" ? "restore" : "selected";

  try {
    const res = await skipBridgeSyncItems({
      companyId: auth.tenant.companyId,
      userId: auth.tenant.userId,
      role: auth.tenant.role,
      itemIds: [auth.id],
      mode,
      reason: parsed.data?.reason,
      skipDependentVouchers: parsed.data?.skipDependentVouchers,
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
    const msg = err instanceof Error ? err.message : "Skip action failed.";
    return NextResponse.json(
      { error: msg },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireBridgeMutationTenant(req, id, "item id");
  if (!auth.ok) return auth.response;

  try {
    const res = await skipBridgeSyncItems({
      companyId: auth.tenant.companyId,
      userId: auth.tenant.userId,
      role: auth.tenant.role,
      itemIds: [auth.id],
      mode: "restore",
    });
    return NextResponse.json(res, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Restore failed.";
    return NextResponse.json(
      { error: msg },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
