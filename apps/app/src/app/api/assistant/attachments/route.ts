import { NextResponse } from "next/server";
import { neutralizeUntrustedText } from "@indisoftpro/ai";
import {
  extractSpreadsheetRows,
  saveAiAttachment,
} from "@indisoftpro/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/csv",
  "text/plain",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function inferMimeType(fileName: string, rawMime: string): string {
  if (rawMime && ALLOWED_MIME_TYPES.has(rawMime)) return rawMime;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lower.endsWith(".txt")) return "text/plain";
  return rawMime || "application/octet-stream";
}

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  let fileName: string;
  let rawMime: string;
  let buffer: Buffer;
  let chatId: string | null;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "No file uploaded." },
        { status: 400 },
      );
    }
    fileName = file.name || "attachment";
    rawMime = file.type;
    chatId =
      typeof form.get("chatId") === "string"
        ? String(form.get("chatId"))
        : null;
    buffer = Buffer.from(await file.arrayBuffer());
  } else {
    const body = (await request.json().catch(() => ({}))) as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      chatId?: string;
    };
    if (!body.base64Data || !body.fileName) {
      return NextResponse.json(
        { ok: false, error: "Invalid attachment payload." },
        { status: 400 },
      );
    }
    fileName = body.fileName;
    rawMime = body.mimeType ?? "";
    chatId = body.chatId ?? null;
    buffer = Buffer.from(body.base64Data, "base64");
  }

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Attachment must be between 1 byte and 10 MB." },
      { status: 400 },
    );
  }

  const mimeType = inferMimeType(fileName, rawMime);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Unsupported file format. Please upload PDF, PNG, JPG, WEBP, CSV, or XLSX.",
      },
      { status: 415 },
    );
  }

  let extractedText: string | null = null;
  let storageDataBase64: string | null = null;

  if (mimeType === "text/csv" || mimeType === "text/plain") {
    extractedText = neutralizeUntrustedText(buffer.toString("utf8"), 12_000);
  } else if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mimeType === "application/vnd.ms-excel"
  ) {
    const formatted = await extractSpreadsheetRows(buffer);
    extractedText = formatted
      ? neutralizeUntrustedText(formatted, 12_000)
      : "Spreadsheet file uploaded (could not pre-parse rows cleanly).";
  } else if (mimeType === "application/pdf") {
    storageDataBase64 = buffer.toString("base64");
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: buffer });
      const textRes = await parser.getText();
      extractedText = neutralizeUntrustedText(textRes.text ?? "", 12_000);
      await parser.destroy().catch(() => {});
    } catch {
      extractedText = null;
    }
  } else if (mimeType.startsWith("image/")) {
    storageDataBase64 = buffer.toString("base64");
  }

  const scope = scopeFor(resolution.tenant);
  const saved = await saveAiAttachment(scope, {
    chatId: chatId && /^[0-9a-f-]{36}$/i.test(chatId) ? chatId : null,
    fileName,
    mimeType,
    byteSize: buffer.byteLength,
    extractedText,
    storageDataBase64,
  });

  return NextResponse.json({
    ok: true,
    attachment: {
      id: saved.id,
      fileName,
      mimeType,
      byteSize: buffer.byteLength,
      hasExtractedText: Boolean(extractedText),
    },
  });
}
