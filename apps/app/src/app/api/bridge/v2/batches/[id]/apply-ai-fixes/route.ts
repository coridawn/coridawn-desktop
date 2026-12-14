import { NextResponse } from "next/server";
import { z } from "zod";
import { applyAiFixesToBatch } from "@coridawn/services/bridge";
import {
  bridgeQuickFixPatchSchema,
  requireBridgeMutationTenant,
} from "../../../_shared";

export const dynamic = "force-dynamic";

const applyAiSchema = z
  .object({
    itemIds: z.array(z.string().uuid()).max(500).optional(),
    minConfidence: z.number().min(0.5).max(1).optional(),
    includeWarnings: z.boolean().optional(),
    explicitSelections: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          patch: bridgeQuickFixPatchSchema,
        }),
      )
      .max(500)
      .optional(),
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
  const parsed = applyAiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid apply-ai-fixes payload",
        details: parsed.error.flatten(),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const res = await applyAiFixesToBatch({
      companyId: auth.tenant.companyId,
      userId: auth.tenant.userId,
      role: auth.tenant.role,
      batchId: auth.id,
      itemIds: parsed.data?.itemIds,
      minConfidence: parsed.data?.minConfidence,
      includeWarnings: parsed.data?.includeWarnings,
      explicitSelections: parsed.data?.explicitSelections,
    });
    return NextResponse.json(res, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to apply AI fixes.";
    return NextResponse.json(
      { error: msg },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
