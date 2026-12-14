import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate, writeGate } from "@/lib/tenant-gate";
import {
  getCaptureDocument,
  updateCaptureDocumentDraft,
} from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const patchSchema = z.object({
  voucherType: z
    .enum(["purchase", "sales", "credit_note", "debit_note"])
    .optional(),
  supplierName: z.string().max(200).nullable().optional(),
  supplierGstin: z.string().max(20).nullable().optional(),
  buyerGstin: z.string().max(20).nullable().optional(),
  invoiceNumber: z.string().max(64).nullable().optional(),
  invoiceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  placeOfSupply: z.string().max(4).nullable().optional(),
  taxableValue: z.string().max(24).optional(),
  cgstAmount: z.string().max(24).optional(),
  sgstAmount: z.string().max(24).optional(),
  igstAmount: z.string().max(24).optional(),
  cessAmount: z.string().max(24).optional(),
  totalAmount: z.string().max(24).optional(),
  isReverseCharge: z.boolean().optional(),
  narration: z.string().max(500).nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document id." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const doc = await getCaptureDocument(gate.scope, id);
    return NextResponse.json(doc, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Document not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function PATCH(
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
  const parsed = patchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid draft update payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const updated = await updateCaptureDocumentDraft(
      gate.scope,
      id,
      parsed.data,
    );
    return NextResponse.json(updated, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update draft." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
