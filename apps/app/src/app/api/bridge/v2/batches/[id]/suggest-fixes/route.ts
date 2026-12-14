import { NextResponse } from "next/server";
import { z } from "zod";
import { suggestBatchFixes } from "@coridawn/services/bridge";
import { requireBridgeMutationTenant } from "../../../_shared";

export const dynamic = "force-dynamic";

const suggestSchema = z
  .object({
    itemIds: z.array(z.string().uuid()).max(200).optional(),
    includeWarnings: z.boolean().optional(),
    useAi: z.boolean().optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await requireBridgeMutationTenant(req, id, "batch id");
  if (!auth.ok) return auth.response;

  const rawBody = await req.json().catch(() => ({}));
  const parsed = suggestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid suggest-fixes payload",
        details: parsed.error.flatten(),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const res = await suggestBatchFixes({
      companyId: auth.tenant.companyId,
      userId: auth.tenant.userId,
      role: auth.tenant.role,
      batchId: auth.id,
      itemIds: parsed.data?.itemIds,
      includeWarnings: parsed.data?.includeWarnings,
      useAi: parsed.data?.useAi,
    });
    return NextResponse.json(res, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to generate suggestions.";
    return NextResponse.json(
      { error: msg },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
