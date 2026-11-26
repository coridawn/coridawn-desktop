import { NextResponse } from "next/server";
import {
  saveCopilotFeedback,
  saveMessageFeedback,
  type CopilotFeedbackReasonCode,
} from "@indisoftpro/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const ALLOWED_REASON_CODES = new Set<CopilotFeedbackReasonCode>([
  "inaccurate_numbers",
  "wrong_action",
  "misunderstood",
  "too_wordy",
  "slow",
  "helpful",
  "other",
]);

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    conversationId?: string;
    messageId?: string;
    question?: string;
    sentiment?: "up" | "down";
    reasonCode?: string;
    note?: string;
    toolTrace?: unknown[];
    traceSnapshot?: Record<string, unknown>;
  };

  if (body.sentiment !== "up" && body.sentiment !== "down") {
    return NextResponse.json(
      { ok: false, error: "sentiment must be 'up' or 'down'" },
      { status: 400 },
    );
  }

  const scope = scopeFor(resolution.tenant);
  const reasonCode =
    body.reasonCode &&
    ALLOWED_REASON_CODES.has(body.reasonCode as CopilotFeedbackReasonCode)
      ? (body.reasonCode as CopilotFeedbackReasonCode)
      : null;

  const [saved, legacy] = await Promise.all([
    saveCopilotFeedback(scope, {
      conversationId: body.conversationId ?? null,
      messageId: body.messageId ?? null,
      question: body.question ?? "Assistant response",
      rating: body.sentiment,
      reasonCode,
      comment: body.note ?? null,
      traceSnapshot: {
        ...(body.traceSnapshot ?? {}),
        toolTrace: Array.isArray(body.toolTrace) ? body.toolTrace : [],
      },
    }),
    saveMessageFeedback(scope, {
      messageId: body.messageId ?? null,
      question: body.question ?? "Assistant response",
      sentiment: body.sentiment,
      note: body.note ?? null,
      toolTrace: body.toolTrace ?? [],
    }).catch(() => ({ id: null })),
  ]);

  return NextResponse.json({
    ok: true,
    id: saved.feedbackId ?? legacy.id,
    learnedPreference: saved.learnedPreference ?? null,
    evalCandidateCreated: saved.evalCandidateCreated,
  });
}
