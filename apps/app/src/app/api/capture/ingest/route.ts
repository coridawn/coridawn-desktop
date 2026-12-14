import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { ingestFromCompanion } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const jsonIngestSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  type: z.enum(["barcode", "tax_qr"]),
  source: z.enum(["companion_scan", "gst_qr"]).default("companion_scan"),
  payloadText: z.string().min(1).max(8192),
});

function extractBearer(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  return m?.[1] ?? null;
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }

  const bearerToken = extractBearer(req);
  if (!bearerToken) {
    return NextResponse.json(
      { error: "Missing capture session authorization" },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  const userAgent = req.headers.get("user-agent") ?? "unknown";

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) {
      return NextResponse.json(
        { error: "Malformed upload payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const idempotencyKey = String(form.get("idempotencyKey") ?? "").trim();
    const typeRaw = String(form.get("type") ?? "document");
    const file = form.get("file");

    if (
      idempotencyKey.length < 8 ||
      idempotencyKey.length > 128 ||
      (typeRaw !== "document" && typeRaw !== "label_image") ||
      !(file instanceof File)
    ) {
      return NextResponse.json(
        { error: "Invalid multipart capture upload" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 5 MB limit." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const res = await ingestFromCompanion({
      bearerToken,
      userAgent,
      idempotencyKey,
      type: typeRaw,
      source: "companion_photo",
      file: { buffer: buf, fileName: file.name || "capture.bin" },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error },
        { status: res.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(res, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = jsonIngestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid capture event payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const res = await ingestFromCompanion({
    bearerToken,
    userAgent,
    idempotencyKey: parsed.data.idempotencyKey,
    type: parsed.data.type,
    source: parsed.data.source,
    payloadText: parsed.data.payloadText,
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error },
      { status: res.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(res, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
