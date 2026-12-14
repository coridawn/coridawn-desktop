import { NextResponse } from "next/server";
import { GoogleAuth } from "google-auth-library";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ACCOUNTING_TERMS = [
  "GSTIN",
  "CGST",
  "SGST",
  "IGST",
  "HSN",
  "SAC",
  "IRN",
  "e-Way Bill",
  "ledger",
  "godown",
];

export async function POST(_request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: "Sign in and select a business to use voice dictation.",
      },
      { status: 401 },
    );
  }

  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCP_PROJECT_ID?.trim() ||
    process.env.GOOGLE_PROJECT_ID?.trim();
  const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || "global";

  if (!projectId) {
    return NextResponse.json(
      {
        ok: true,
        provider: "browser-fallback",
        configured: false,
        config: {
          languageCodes: ["en-IN", "hi-IN"],
          continuous: true,
          interimResults: true,
        },
      },
      { status: 200 },
    );
  }

  try {
    const auth = new GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
    const client = await auth.getClient();
    const tokenResult = await client.getAccessToken();
    const accessToken =
      typeof tokenResult === "string" ? tokenResult : tokenResult?.token;

    if (!accessToken) {
      throw new Error("GCP speech session token was not issued.");
    }

    return NextResponse.json(
      {
        ok: true,
        provider: "cloud-speech-v2",
        configured: true,
        session: {
          projectId,
          location,
          recognizer: `projects/${projectId}/locations/${location}/recognizers/_`,
          accessToken,
          expiresInSeconds: 300,
        },
        config: {
          model: "chirp_3",
          languageCodes: ["en-IN", "hi-IN"],
          automaticPunctuation: true,
          interimResults: true,
          audioEncoding: "LINEAR16",
          sampleRateHertz: 16000,
          systemInstruction:
            "Transcribe only verbatim Indian English, Hindi Devanagari, and Hinglish. Preserve sentence capitalization and punctuation. Never translate or answer the transcript.",
          adaptationPhrases: ACCOUNTING_TERMS,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: true,
        provider: "browser-fallback",
        configured: false,
        fallbackReason:
          error instanceof Error ? error.message : "GCP session unavailable.",
        config: {
          languageCodes: ["en-IN", "hi-IN"],
          continuous: true,
          interimResults: true,
        },
      },
      { status: 200 },
    );
  }
}
