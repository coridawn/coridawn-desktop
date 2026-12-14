import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { readGate, writeGate } from "@/lib/tenant-gate";
import {
  ingestCaptureDocument,
  listCaptureDocuments,
} from "@coridawn/services/capture";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const jsonIngestSchema = z.object({
  rawQrText: z.string().trim().min(8).max(8192).optional(),
  fileName: z.string().max(200).optional(),
  sourceChannel: z
    .enum(["upload", "companion", "share_target", "scanner_qr"])
    .default("upload"),
  fixtureAiResult: z
    .object({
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
      taxableValue: z.string().optional(),
      cgstAmount: z.string().optional(),
      sgstAmount: z.string().optional(),
      igstAmount: z.string().optional(),
      totalAmount: z.string().optional(),
    })
    .optional(),
});

export async function GET() {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const documents = await listCaptureDocuments(gate.scope);
  return NextResponse.json(
    { documents },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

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
      {
        status: gate.code === "ROLE_FORBIDDEN" ? 403 : 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const rawQrText = form.get("rawQrText");
      const channel = form.get("sourceChannel");
      const bytes =
        file instanceof File
          ? Buffer.from(await file.arrayBuffer())
          : undefined;
      const doc = await ingestCaptureDocument(gate.scope, {
        sourceChannel:
          channel === "companion" ||
          channel === "share_target" ||
          channel === "scanner_qr"
            ? channel
            : "upload",
        fileName: file instanceof File ? file.name : undefined,
        declaredMime: file instanceof File ? file.type : undefined,
        bytes,
        rawQrText: typeof rawQrText === "string" ? rawQrText : undefined,
      });
      return NextResponse.json(doc, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = jsonIngestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid capture document payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const doc = await ingestCaptureDocument(gate.scope, parsed.data);
    return NextResponse.json(doc, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to ingest document.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
