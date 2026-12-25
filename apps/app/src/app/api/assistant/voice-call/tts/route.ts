import { NextResponse } from "next/server";
import { checkTenantQuota } from "@coridawn/ai/server";
import { getVoiceCallEntitlement } from "@coridawn/services";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_TTS_CHARS = 1200;

/**
 * Strips markdown tables, code fences, bullet syntax, and raw URLs so spoken
 * audio reads cleanly like a human Indian accounting advisor.
 */
function sanitizeForNaturalSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\|[^|\n]+\|/g, " ")
    .replace(/^[#>*\-+]+\s*/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/₹\s*/g, "rupees ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TTS_CHARS);
}

/**
 * Prepends a standard 44-byte RIFF/WAVE PCM header to raw L16 mono PCM bytes
 * returned by Google Gemini TTS (`audio/L16;codec=pcm;rate=24000`).
 */
function wrapPcmAsWav(pcmBytes: Uint8Array, sampleRate = 24_000): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  const out = new Uint8Array(buffer);
  out.set(pcmBytes, 44);
  return out;
}

function parseSampleRate(mimeType: string): number {
  const match = mimeType.match(/rate=(\d{4,6})/i);
  if (match?.[1]) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
      return parsed;
    }
  }
  return 24_000;
}

interface GeminiInlineDataPart {
  inlineData?: { data?: string; mimeType?: string };
  inline_data?: { data?: string; mime_type?: string };
}

interface GeminiTtsResponse {
  candidates?: Array<{
    content?: { parts?: GeminiInlineDataPart[] };
  }>;
}

/**
 * Generates warm, natural, human-like spoken audio using Google's cost-efficient
 * `gemini-3.8-flash-lite-tts` model (with automatic fallback to
 * `gemini-3.8-flash-tts` -> `gemini-2.5-flash-preview-tts`).
 * Returns playable `audio/wav` bytes so the client can attach a live Web Audio
 * `AnalyserNode` for Scout's center radial pixelated waveform halo.
 */
export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const entitlement = await getVoiceCallEntitlement(
    resolution.tenant.companyId,
  );
  if (!entitlement.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "SUBSCRIPTION_REQUIRED",
        error: "Active subscription required for Scout Voice Call.",
      },
      { status: 403 },
    );
  }

  const quota = checkTenantQuota(resolution.tenant.companyId);
  if (!quota.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many voice synthesis requests right now." },
      { status: 429 },
    );
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "Voice synthesis provider not configured." },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    voiceName?: string;
  };
  const spokenText = sanitizeForNaturalSpeech(body.text ?? "");
  if (!spokenText) {
    return NextResponse.json(
      { ok: false, error: "Text is required." },
      { status: 400 },
    );
  }

  const allowedVoices = new Set([
    "Kore",
    "Aoede",
    "Puck",
    "Zephyr",
    "Leda",
    "Charon",
    "Fenrir",
    "Orus",
  ]);
  const voiceName =
    body.voiceName && allowedVoices.has(body.voiceName)
      ? body.voiceName
      : "Kore";

  const preferredModel =
    (process.env.SCOUT_TTS_MODEL ?? "").trim() || "gemini-3.8-flash-lite-tts";
  const candidates = Array.from(
    new Set([
      preferredModel,
      "gemini-3.8-flash-lite-tts",
      "gemini-3.8-flash-tts",
      "gemini-2.5-flash-preview-tts",
    ]),
  );

  for (const model of candidates) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: spokenText }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      });

      if (!upstream.ok) {
        if (upstream.status === 404 || upstream.status === 400) {
          continue;
        }
        return NextResponse.json(
          { ok: false, error: "Voice synthesis temporarily unavailable." },
          { status: 503 },
        );
      }

      const payload = (await upstream.json()) as GeminiTtsResponse;
      const parts = payload.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find(
        (p) => p.inlineData?.data || p.inline_data?.data,
      );
      const base64Data =
        audioPart?.inlineData?.data ?? audioPart?.inline_data?.data;
      const mimeType =
        audioPart?.inlineData?.mimeType ??
        audioPart?.inline_data?.mime_type ??
        "audio/L16;codec=pcm;rate=24000";

      if (!base64Data) {
        continue;
      }

      const rawBytes = new Uint8Array(Buffer.from(base64Data, "base64"));
      const isAlreadyPlayable =
        mimeType.includes("wav") ||
        mimeType.includes("mp3") ||
        mimeType.includes("mpeg") ||
        mimeType.includes("ogg");

      const outputBytes = isAlreadyPlayable
        ? rawBytes
        : wrapPcmAsWav(rawBytes, parseSampleRate(mimeType));
      const contentType = isAlreadyPlayable ? mimeType : "audio/wav";

      return new NextResponse(Buffer.from(outputBytes), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
          "X-Scout-Tts-Model": model,
        },
      });
    } catch {
      continue;
    }
  }

  return NextResponse.json(
    { ok: false, error: "No supported Gemini TTS model responded." },
    { status: 503 },
  );
}
