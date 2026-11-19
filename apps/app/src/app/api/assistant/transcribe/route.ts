import { NextResponse } from "next/server";
import { transcribeAudioWithIndi } from "@indisoftpro/ai/server";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json(
      { ok: false, error: "Invalid multipart form data." },
      { status: 400 },
    );
  }

  const audio = form.get("audio");
  const language =
    typeof form.get("language") === "string"
      ? String(form.get("language"))
      : "en-IN";
  if (!(audio instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "Audio recording is required." },
      { status: 400 },
    );
  }

  if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Audio must be under 8 MB." },
      { status: 400 },
    );
  }

  try {
    const bytes = new Uint8Array(await audio.arrayBuffer());
    const result = await transcribeAudioWithIndi({
      audioBytes: bytes,
      mimeType: audio.type || "audio/webm",
      language,
    });
    return NextResponse.json({ ok: true, transcript: result.transcript });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Could not transcribe audio.",
      },
      { status: 500 },
    );
  }
}
