import { NextResponse } from "next/server";
import {
  summarizeScoutVoiceCall,
  type VoiceCallSummaryPayload,
  type VoiceCallTurnRecord,
  type VoiceScriptPreference,
} from "@coridawn/ai/server";
import { getVoiceCallEntitlement } from "@coridawn/services";
import {
  createAiChatStore,
  persistAssistantChatTurn,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const chats = createAiChatStore();

function normalizeScriptPref(raw: unknown): VoiceScriptPreference {
  if (raw === "devanagari" || raw === "auto") return raw;
  return "hinglish";
}

export async function POST(request: Request) {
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

  const body = (await request.json().catch(() => ({}))) as {
    chatId?: string | null;
    durationSec?: number;
    turns?: unknown[];
    scriptPreference?: unknown;
  };

  const durationSec =
    typeof body.durationSec === "number" && Number.isFinite(body.durationSec)
      ? Math.max(0, Math.round(body.durationSec))
      : 0;
  const scriptPreference = normalizeScriptPref(body.scriptPreference);
  const turns: VoiceCallTurnRecord[] = Array.isArray(body.turns)
    ? body.turns.filter(
        (item): item is VoiceCallTurnRecord =>
          Boolean(item) &&
          typeof item === "object" &&
          ((item as VoiceCallTurnRecord).role === "user" ||
            (item as VoiceCallTurnRecord).role === "assistant") &&
          typeof (item as VoiceCallTurnRecord).text === "string",
      )
    : [];

  try {
    const scope = scopeFor(tenant);
    const summarized = await summarizeScoutVoiceCall({
      turns,
      durationSec,
      scriptPreference,
    });

    let activeChatId =
      typeof body.chatId === "string" && /^[0-9a-f-]{36}$/i.test(body.chatId)
        ? body.chatId
        : null;

    if (!activeChatId) {
      const created = await chats.create(scope, {
        title: summarized.title,
        scope: "company",
      });
      activeChatId = created.id;
    } else if (summarized.title && summarized.title !== "Scout Voice Call") {
      const existing = await chats.get(scope, activeChatId).catch(() => null);
      if (
        existing &&
        (!existing.chat.title || existing.chat.title === "New conversation")
      ) {
        await chats
          .rename(scope, activeChatId, summarized.title)
          .catch(() => {});
      }
    }

    const summaryPayload: VoiceCallSummaryPayload = {
      kind: "voice_call_summary",
      durationSec,
      summary: summarized.summary,
      topics: summarized.topics,
      language: scriptPreference,
      hadWriteRequest: summarized.hadWriteRequest,
      endedAt: new Date().toISOString(),
    };

    const summaryPart = {
      type: "data-scout-voice-call" as const,
      data: summaryPayload,
    };

    const persisted = await persistAssistantChatTurn(scope, {
      chatId: activeChatId,
      question: "Voice call session",
      assistantText: summarized.summary,
      parts: [summaryPart],
      mode: "hosted",
      modelId: summarized.modelId,
      totalMs: durationSec * 1000,
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      chatId: activeChatId,
      title: summarized.title,
      assistantMessageId: persisted?.assistantMessageId ?? null,
      summaryPart,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not summarize voice call.",
      },
      { status: 500 },
    );
  }
}
