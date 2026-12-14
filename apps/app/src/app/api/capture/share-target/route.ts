import { NextResponse } from "next/server";
import { writeGate } from "@/lib/tenant-gate";
import { ingestCaptureDocument } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Web Share Target receiver (Android/Chrome PWA).
 * Note: iOS Safari does not support Web Share Target in manifest.webmanifest; iOS users
 * upload files directly in /capture/inbox or capture via /s phone companion.
 */
export async function POST(req: Request) {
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
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Share target requires multipart/form-data." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const form = await req.formData();
    const sharedFile = form.get("file");
    const sharedText = form.get("text");
    const sharedUrl = form.get("url");
    const rawText =
      typeof sharedText === "string" && sharedText.trim()
        ? sharedText.trim()
        : typeof sharedUrl === "string" && sharedUrl.trim()
          ? sharedUrl.trim()
          : undefined;

    if (!(sharedFile instanceof File) && !rawText) {
      return NextResponse.json(
        { error: "No file or invoice text received from share sheet." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const bytes =
      sharedFile instanceof File
        ? Buffer.from(await sharedFile.arrayBuffer())
        : undefined;

    const doc = await ingestCaptureDocument(gate.scope, {
      sourceChannel: "share_target",
      fileName:
        sharedFile instanceof File ? sharedFile.name : "shared-text.txt",
      declaredMime: sharedFile instanceof File ? sharedFile.type : undefined,
      bytes,
      rawQrText: rawText,
    });

    const dest = new URL(`/capture/inbox/${doc.id}`, req.url);
    return NextResponse.redirect(dest, 303);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Share target ingestion failed.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
