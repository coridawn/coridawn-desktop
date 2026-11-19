import { NextResponse } from "next/server";
import { saveMessageFeedback } from "@indisoftpro/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    messageId?: string;
    question?: string;
    sentiment?: "up" | "down";
    note?: string;
    toolTrace?: unknown[];
  };

  if (body.sentiment !== "up" && body.sentiment !== "down") {
    return NextResponse.json(
      { ok: false, error: "sentiment must be 'up' or 'down'" },
      { status: 400 },
    );
  }

  const result = await saveMessageFeedback(scopeFor(resolution.tenant), {
    messageId: body.messageId ?? null,
    question: body.question ?? "Assistant response",
    sentiment: body.sentiment,
    note: body.note ?? null,
    toolTrace: body.toolTrace ?? [],
  });

  return NextResponse.json({ ok: true, id: result.id });
}
