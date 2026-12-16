import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@coridawn/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@coridawn/config/urls";
import {
  extractOnboardingDocument,
  isDocumentExtractionConfigured,
} from "@coridawn/services";

export const dynamic = "force-dynamic";

const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    enabled: isDocumentExtractionConfigured(),
  });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDocumentExtractionConfigured()) {
    return NextResponse.json(
      {
        enabled: false,
        code: "FEATURE_UNCONFIGURED",
        error: "Document extraction is not enabled on this server.",
      },
      { status: 501 },
    );
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Upload a PDF or image (max 5 MB)." },
      { status: 400 },
    );
  }

  if (file.size > MAX_DOC_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 5 MB limit." },
      { status: 413 },
    );
  }

  const mimeType = file.type || "application/pdf";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: "Only PDF, PNG, JPEG, or WebP files are supported." },
      { status: 415 },
    );
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await extractOnboardingDocument({ bytes, mimeType });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not read fields from document.",
      },
      { status: 422 },
    );
  }
}
