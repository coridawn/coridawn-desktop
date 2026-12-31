import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { GoogleGenAI, Modality } from "@google/genai";
import { getScoutModelConfig } from "@coridawn/ai/server";
import type { VoiceScriptPreference } from "@coridawn/ai";
import { getVoiceCallEntitlement } from "@coridawn/services";
import { VOICE_CALL_TOOL_NAMES } from "@coridawn/services/ai";
import {
  buildScoutLiveSystemInstruction,
  SCOUT_LIVE_TOOL_DECLARATIONS,
} from "@/lib/ai/scout-live-tools";
import { resolveTenant } from "@/lib/tenant-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ALLOWED_LIVE_VOICES = new Set([
  "Kore",
  "Aoede",
  "Puck",
  "Charon",
  "Fenrir",
  "Leda",
  "Orus",
  "Zephyr",
]);

function normalizeVoiceName(raw: unknown): string {
  if (typeof raw === "string" && ALLOWED_LIVE_VOICES.has(raw)) {
    return raw;
  }
  return "Kore";
}

function normalizeScriptPref(raw: unknown): VoiceScriptPreference {
  if (raw === "devanagari" || raw === "auto") return raw;
  return "hinglish";
}

export async function GET() {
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
  return NextResponse.json(
    { ok: true, entitlement },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { tenant } = resolution;
  const entitlement = await getVoiceCallEntitlement(tenant.companyId);
  if (!entitlement.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "SUBSCRIPTION_REQUIRED",
        error:
          entitlement.message ??
          "Active subscription required for Scout Voice Call.",
        entitlement,
      },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    pathname?: string;
    workspaceMode?: "founder" | "ca_pro";
    voiceName?: string;
    accentPrompt?: string;
    scriptPreference?: unknown;
  };

  const cfg = getScoutModelConfig();
  const sessionId = randomUUID();
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();

  if (!apiKey) {
    return NextResponse.json(
      {
        ok: true,
        mode: "fallback" as const,
        reason: "GEMINI_API_KEY_MISSING",
        sessionId,
        modelId: cfg.fastModel,
        readOnlyTools: [...VOICE_CALL_TOOL_NAMES],
        entitlement,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const candidateModels = Array.from(
    new Set(
      [
        (process.env.GEMINI_LIVE_MODEL ?? "").trim(),
        "gemini-4-live",
        "gemini-2.5-flash-native-audio-preview-12-2025",
        "gemini-2.5-flash-native-audio-preview-09-2025",
      ].filter(Boolean),
    ),
  );
  const now = Date.now();
  const expireTime = new Date(now + 20 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 90 * 1000).toISOString();

  const todayIst = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const baseInstruction = buildScoutLiveSystemInstruction({
    companyName: tenant.companyName,
    todayIst,
    pathname: typeof body.pathname === "string" ? body.pathname : "/",
    workspaceMode: body.workspaceMode === "ca_pro" ? "ca_pro" : "founder",
    scriptPreference: normalizeScriptPref(body.scriptPreference),
  });
  const accentNote =
    typeof body.accentPrompt === "string" && body.accentPrompt.trim()
      ? `\nVOICE STYLE: ${body.accentPrompt.trim().slice(0, 240)}`
      : "";
  const systemInstruction = `${baseInstruction}${accentNote}`;

  const liveConfig = {
    responseModalities: [Modality.AUDIO],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: normalizeVoiceName(body.voiceName),
        },
      },
    },
    systemInstruction,
    tools: [{ functionDeclarations: SCOUT_LIVE_TOOL_DECLARATIONS }],
  };

  // @google/genai Tokens API is documented on v1alpha first; fall back cleanly to v1beta and Gemini 2.5 Native Audio Live.
  for (const model of candidateModels) {
    for (const apiVersion of ["v1alpha", "v1beta"] as const) {
      try {
        const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion } });
        const token = await ai.authTokens.create({
          config: {
            uses: 1,
            expireTime,
            newSessionExpireTime,
            liveConnectConstraints: {
              model,
              config: liveConfig,
            },
          },
        });
        if (token.name) {
          return NextResponse.json(
            {
              ok: true,
              mode: "live" as const,
              sessionId,
              ephemeralToken: token.name,
              apiVersion,
              model,
              modelId: model,
              config: liveConfig,
              tools: [...VOICE_CALL_TOOL_NAMES],
              entitlement,
            },
            { headers: { "Cache-Control": "no-store" } },
          );
        }
      } catch {
        // Try next API version or candidate model before degrading cleanly to standard voice mode.
      }
    }
  }

  return NextResponse.json(
    {
      ok: true,
      mode: "fallback" as const,
      reason: "LIVE_TOKEN_UNAVAILABLE",
      sessionId,
      modelId: cfg.fastModel,
      readOnlyTools: [...VOICE_CALL_TOOL_NAMES],
      entitlement,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
