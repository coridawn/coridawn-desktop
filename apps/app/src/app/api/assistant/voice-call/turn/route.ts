import { NextResponse } from "next/server";
import {
  checkTenantQuota,
  runScoutVoiceCallTurn,
  sanitizePageContextSnapshot,
  transcribeAudioWithScout,
  type PageContextSnapshot,
  type VoiceCallTurnRecord,
  type VoiceScriptPreference,
} from "@coridawn/ai/server";
import { getVoiceCallEntitlement } from "@coridawn/services";
import {
  createScoutVoiceCallTools,
  recordMonthlyAiUsage,
  type AiUserRole,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

function normalizeScriptPref(raw: unknown): VoiceScriptPreference {
  if (raw === "devanagari" || raw === "auto") return raw;
  return "hinglish";
}

function parseHistory(raw: unknown): VoiceCallTurnRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is VoiceCallTurnRecord =>
        Boolean(item) &&
        typeof item === "object" &&
        ((item as VoiceCallTurnRecord).role === "user" ||
          (item as VoiceCallTurnRecord).role === "assistant") &&
        typeof (item as VoiceCallTurnRecord).text === "string",
    )
    .slice(-10);
}

export async function POST(request: Request) {
  const startedAt = Date.now();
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

  const quota = checkTenantQuota(tenant.companyId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many voice requests right now. Please pause a moment.",
      },
      { status: 429 },
    );
  }

  let audioFile: File | null = null;
  let directTranscript: string;
  let interimHint: string;
  let language: string;
  let scriptPreference: VoiceScriptPreference;
  let history: VoiceCallTurnRecord[] = [];
  let pageContextRaw: unknown = null;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) {
      return NextResponse.json(
        { ok: false, error: "Invalid multipart voice turn payload." },
        { status: 400 },
      );
    }
    const maybeAudio = form.get("audio");
    if (maybeAudio instanceof File && maybeAudio.size > 0) {
      audioFile = maybeAudio;
    }
    directTranscript =
      typeof form.get("transcript") === "string"
        ? String(form.get("transcript")).trim()
        : "";
    interimHint =
      typeof form.get("interimHint") === "string"
        ? String(form.get("interimHint")).trim()
        : "";
    language =
      typeof form.get("language") === "string"
        ? String(form.get("language"))
        : "en-IN";
    scriptPreference = normalizeScriptPref(form.get("scriptPreference"));
    const historyStr = form.get("history");
    if (typeof historyStr === "string") {
      try {
        history = parseHistory(JSON.parse(historyStr));
      } catch {
        history = [];
      }
    }
    const pageCtxStr = form.get("pageContext");
    if (typeof pageCtxStr === "string") {
      try {
        pageContextRaw = JSON.parse(pageCtxStr);
      } catch {
        pageContextRaw = null;
      }
    }
  } else {
    const body = (await request.json().catch(() => ({}))) as {
      transcript?: string;
      interimHint?: string;
      language?: string;
      scriptPreference?: unknown;
      history?: unknown;
      pageContext?: unknown;
    };
    directTranscript = (body.transcript ?? "").trim();
    interimHint = (body.interimHint ?? "").trim();
    language = body.language ?? "en-IN";
    scriptPreference = normalizeScriptPref(body.scriptPreference);
    history = parseHistory(body.history);
    pageContextRaw = body.pageContext ?? null;
  }

  if (audioFile && audioFile.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Audio clip must be under 8 MB." },
      { status: 400 },
    );
  }

  if (!audioFile && !directTranscript && !interimHint) {
    return NextResponse.json(
      { ok: false, error: "Audio or transcript is required." },
      { status: 400 },
    );
  }

  try {
    const scope = scopeFor(tenant);
    const sanitizedPageCtx = sanitizePageContextSnapshot(
      (pageContextRaw as Partial<PageContextSnapshot> | null) ?? null,
    );

    let userTranscript = directTranscript;
    let detectedLanguage = language;

    if (!userTranscript) {
      const audioBytes = audioFile
        ? new Uint8Array(await audioFile.arrayBuffer())
        : null;
      const stt = await transcribeAudioWithScout({
        audioBytes,
        mimeType: audioFile?.type || "audio/webm",
        language,
        interimHint,
        scriptPreference,
        pageContextTitle: sanitizedPageCtx?.pageTitle,
      });
      userTranscript = stt.transcript;
      detectedLanguage = stt.detectedLanguage;
    }

    if (!userTranscript.trim()) {
      return NextResponse.json(
        {
          ok: true,
          silent: true,
          userTranscript: "",
          assistantSpokenText: "",
          captionText: "",
          navigateTo: null,
          stagedChanges: [],
          toolsUsed: [],
          hadWriteRequest: false,
          turnDurationMs: Date.now() - startedAt,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const voiceTools = createScoutVoiceCallTools(scope, {
      role: (tenant.role as AiUserRole) || "viewer",
      companyStateCode: tenant.stateCode,
    });

    const result = await runScoutVoiceCallTurn({
      userText: userTranscript,
      history,
      tools: voiceTools,
      pageContextSummary: sanitizedPageCtx
        ? `${sanitizedPageCtx.pageTitle} (${sanitizedPageCtx.pathname})`
        : undefined,
      scriptPreference,
      detectedLanguage,
    });

    if (result.totalTokens > 0) {
      void recordMonthlyAiUsage(scope, {
        tokens: result.totalTokens,
        requests: 1,
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        ok: true,
        silent: false,
        userTranscript,
        detectedLanguage,
        assistantSpokenText: result.assistantSpokenText,
        captionText: result.captionText,
        navigateTo: result.navigateTo,
        stagedChanges: result.stagedChanges ?? [],
        toolsUsed: result.toolsUsed,
        hadWriteRequest: result.hadWriteRequest,
        modelId: result.modelId,
        turnDurationMs: Date.now() - startedAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not complete voice call turn.",
      },
      { status: 500 },
    );
  }
}
