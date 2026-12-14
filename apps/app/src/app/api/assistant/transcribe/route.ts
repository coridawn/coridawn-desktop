import { NextResponse } from "next/server";
import { checkTenantQuota, transcribeAudioWithScout } from "@coridawn/ai/server";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB
const parties = createPartyService();
const stockMasters = createStockMasters();

const ACCOUNTING_PHRASES = [
  "GSTIN",
  "CGST",
  "SGST",
  "IGST",
  "HSN",
  "SAC",
  "e-Way Bill",
  "IRN",
  "ledger",
  "godown",
  "sundry creditors",
  "sundry debtors",
];

async function transcribeWithGcpV2(
  bytes: Uint8Array,
  vocabularyHints: string[],
): Promise<string> {
  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCP_PROJECT_ID?.trim() ||
    process.env.GOOGLE_PROJECT_ID?.trim();
  if (!projectId) throw new Error("GCP project is not configured.");

  const { v2 } = await import("@google-cloud/speech");
  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const client = new v2.SpeechClient(
    clientEmail && privateKey
      ? { credentials: { client_email: clientEmail, private_key: privateKey } }
      : {},
  );

  const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || "global";
  const recognizer = `projects/${projectId}/locations/${location}/recognizers/_`;
  const stream = (
    client as unknown as {
      _streamingRecognize: (options?: unknown) => {
        on: (event: string, listener: (value: unknown) => void) => unknown;
        write: (value: unknown) => void;
        end: () => void;
        destroy: () => void;
      };
    }
  )._streamingRecognize();

  const phrases = [...ACCOUNTING_PHRASES, ...vocabularyHints]
    .slice(0, 35)
    .map((value) => ({ value, boost: 10 }));

  return await new Promise<string>((resolve, reject) => {
    const interim: string[] = [];
    const final: string[] = [];
    const timeout = setTimeout(() => {
      stream.destroy();
      reject(new Error("GCP Speech streaming recognition timed out."));
    }, 20_000);
    const finish = (value: string) => {
      clearTimeout(timeout);
      resolve(value);
    };
    stream.on("data", (response: unknown) => {
      const results = (
        response as {
          results?: Array<{
            isFinal?: boolean;
            alternatives?: Array<{ transcript?: string }>;
          }>;
        }
      ).results;
      for (const result of results ?? []) {
        const text = result.alternatives?.[0]?.transcript?.trim();
        if (!text) continue;
        if (result.isFinal) final.push(text);
        else interim.push(text);
      }
    });
    stream.on("error", (error) => {
      clearTimeout(timeout);
      reject(error instanceof Error ? error : new Error(String(error)));
    });
    stream.on("end", () => finish([...final, ...interim].join(" ").trim()));

    stream.write({
      recognizer,
      streamingConfig: {
        config: {
          model: "chirp_3",
          languageCodes: ["en-IN", "hi-IN"],
          autoDecodingConfig: {},
          features: { enableAutomaticPunctuation: true },
          adaptation: {
            phraseSets: [
              {
                inlinePhraseSet: {
                  phrases,
                  boost: 10,
                },
              },
            ],
          },
        },
        streamingFeatures: { interimResults: true },
      },
    });
    stream.write({ audio: bytes });
    stream.end();
  });
}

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
    let transcript = "";
    let modelId = "gcp-chirp-3";

    try {
      transcript = await transcribeWithGcpV2(bytes, vocabularyHints);
    } catch {
      const result = await transcribeAudioWithScout({
        audioBytes: bytes,
        mimeType: audio.type || "audio/webm",
        language,
        vocabularyHints,
      });
      transcript = result.transcript;
      modelId = result.modelId;
    }

    if (!transcript.trim()) {
      return NextResponse.json({
        ok: false,
        error: "No speech could be recognized.",
      }, { status: 422 });
    }
    return NextResponse.json({
      ok: true,
      transcript,
      modelId,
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
