import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { writeGate } from "@/lib/tenant-gate";
import {
  confirmCaptureDocument,
  DuplicatePurchaseBillError,
  RoundOffOverrideRequiredError,
} from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const confirmDocSchema = z
  .object({
    partyAccountId: z.string().uuid().optional(),
    counterAccountId: z.string().uuid().optional(),
    voucherNumber: z.string().trim().max(16).optional(),
    roundOffOverrideReason: z.string().trim().max(300).nullable().optional(),
    duplicateOverrideReason: z.string().trim().max(300).nullable().optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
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
      {
        status: gate.code === "ROLE_FORBIDDEN" ? 403 : 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document id." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = confirmDocSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid confirmation payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await confirmCaptureDocument(gate.scope, id, parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof DuplicatePurchaseBillError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          existingVoucherId: err.existingVoucherId,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (err instanceof RoundOffOverrideRequiredError) {
      return NextResponse.json(
        { error: err.message, code: err.code, difference: err.difference },
        { status: 422, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not confirm capture document.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
