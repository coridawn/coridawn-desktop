import { NextResponse } from "next/server";
import {
  checkTenantQuota,
  transcribeAudioWithScout,
  type VoiceScriptPreference,
} from "@coridawn/ai/server";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB
const parties = createPartyService();
const stockMasters = createStockMasters();

function normalizeScriptPreference(raw: unknown): VoiceScriptPreference {
  if (raw === "devanagari" || raw === "auto") return raw;
  return "hinglish";
}

/**
 * Speech-to-text transcription + Hinglish/accounting prompt structuring endpoint.
 * Intentionally un-paywalled across all plans (accessibility priority), cost-optimized
 * on `lite`/`fast` Gemini tiers with live browser interim hint support.
 */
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
        error:
          "Voice transcription rate limit reached. Please wait a few seconds.",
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
  const interimHint =
    typeof form.get("interimHint") === "string"
      ? String(form.get("interimHint")).trim()
      : "";
  const language =
    typeof form.get("language") === "string"
      ? String(form.get("language"))
      : "en-IN";
  const scriptPreference = normalizeScriptPreference(
    form.get("scriptPreference"),
  );
  const pageContextTitle =
    typeof form.get("pageContextTitle") === "string"
      ? String(form.get("pageContextTitle")).slice(0, 80)
      : undefined;

  if (!(audio instanceof File) && !interimHint) {
    return NextResponse.json(
      { ok: false, error: "Audio recording or interim text is required." },
      { status: 400 },
    );
  }

  if (audio instanceof File && audio.size > MAX_AUDIO_BYTES) {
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

    const audioBytes =
      audio instanceof File && audio.size > 0
        ? new Uint8Array(await audio.arrayBuffer())
        : null;

    const result = await transcribeAudioWithScout({
      audioBytes,
      mimeType: audio instanceof File ? audio.type || "audio/webm" : undefined,
      language,
      vocabularyHints,
      interimHint,
      scriptPreference,
      pageContextTitle,
    });

    if (!result.transcript.trim()) {
      return NextResponse.json(
        {
          ok: false,
          error: "No speech could be recognized.",
        },
        { status: 422 },
      );
    }

    return NextResponse.json({
      ok: true,
      transcript: result.transcript,
      detectedLanguage: result.detectedLanguage,
      confidence: result.confidence,
      hadDevanagariConverted: result.hadDevanagariConverted,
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
