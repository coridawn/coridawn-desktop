import { NextResponse } from "next/server";
import { checkTenantQuota, transcribeAudioWithIndi } from "@coridawn/ai/server";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB
const parties = createPartyService();
const stockMasters = createStockMasters();

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const quota = checkTenantQuota(resolution.tenant.companyId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Voice transcription rate limit reached. Please wait a few seconds.",
      },
      { status: 429 },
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
    const scope = scopeFor(resolution.tenant);
    const [partyRows, itemRows] = await Promise.all([
      parties.listParties(scope).catch(() => []),
      stockMasters.listItems(scope).catch(() => []),
    ]);
    const vocabularyHints = [
      ...partyRows.slice(0, 12).map((p) => p.name),
      ...itemRows.slice(0, 12).map((i) => i.name),
    ];

    const bytes = new Uint8Array(await audio.arrayBuffer());
    const result = await transcribeAudioWithIndi({
      audioBytes: bytes,
      mimeType: audio.type || "audio/webm",
      language,
      vocabularyHints,
    });
    return NextResponse.json({
      ok: true,
      transcript: result.transcript,
      modelId: result.modelId,
    });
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
