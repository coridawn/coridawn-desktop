import { NextResponse } from "next/server";
import { createAiChatStore } from "@indisoftpro/services/ai";
import { askForTenant, scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

function sseChunk(event: string, payload: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Sign in and select a business to use Assistant." },
      { status: 401 },
    );
  }

  let body: {
    chatId?: string;
    question?: string;
    scopeMode?: "company" | "all";
    streamDelayMs?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const question = (body.question ?? "").trim().slice(0, 500);
  if (!question) {
    return NextResponse.json({ ok: false, error: "Type a question first." }, { status: 400 });
  }

  const scopeMode: "company" | "all" = body.scopeMode === "all" ? "all" : "company";
  const tenant = resolution.tenant;
  const scope = scopeFor(tenant);
  const chats = createAiChatStore();

  let chatId = body.chatId;
  if (chatId) {
    const existing = await chats.get(scope, chatId);
    if (!existing) {
      chatId = undefined;
    }
  }
  if (!chatId) {
    const created = await chats.create(scope, {
      scope: scopeMode,
      title: question.slice(0, 80),
    });
    chatId = created.id;
  }

  const resolvedChatId = chatId;
  const tokenDelayMs = typeof body.streamDelayMs === "number"
    ? Math.max(10, Math.min(body.streamDelayMs, 250))
    : 45;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(
          sseChunk("status", {
            phase: "thinking",
            label: "Thinking",
            chatId: resolvedChatId,
          }),
        );

        const stepQueue: Array<{
          tool: string;
          label: string;
          status: "running" | "done" | "failed";
          elapsedMs?: number;
        }> = [];

        const answer = await askForTenant(tenant, {
          question,
          scopeMode,
          onStep(step) {
            stepQueue.push(step);
            try {
              controller.enqueue(sseChunk("step", step));
            } catch {
              // ignore if client closed
            }
          },
        });

        // If tools ran very fast, pause briefly so step indicators are perceptible in UI
        if (stepQueue.length > 0) {
          await sleep(Math.min(120, tokenDelayMs * 2));
        }

        // Stream prose tokens incrementally
        const fullText = answer.envelope.skeleton || "";
        const words = fullText.split(/(\s+)/).filter((w) => w.length > 0);
        const chunkSize = Math.max(1, Math.min(3, Math.ceil(words.length / 18)));
        let accumulated = "";

        for (let i = 0; i < words.length; i += chunkSize) {
          const delta = words.slice(i, i + chunkSize).join("");
          accumulated += delta;
          controller.enqueue(
            sseChunk("token", {
              delta,
              text: accumulated,
            }),
          );
          await sleep(tokenDelayMs);
        }

        const saved = await chats.append(scope, resolvedChatId, {
          question,
          answer: answer.envelope,
          runs: answer.runs,
        });

        const traces = answer.runs.map((run, index) => ({
          id: `${resolvedChatId}-${saved.messageId}-${index}`,
          tool: run.tool,
          input: run.input,
          status: run.status,
          error: run.error,
          elapsedMs: run.elapsedMs,
        }));

        controller.enqueue(
          sseChunk("result", {
            ok: true,
            chatId: resolvedChatId,
            messageId: saved.messageId,
            envelope: answer.envelope,
            traces,
          }),
        );
      } catch (error) {
        controller.enqueue(
          sseChunk("error", {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "The assistant encountered an unexpected error.",
          }),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
