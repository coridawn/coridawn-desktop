import { NextResponse } from "next/server";
import { createAiChatStore } from "@coridawn/services/ai";
import { askForTenant, scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";
import {
  assertValidAiEnvKeys,
  generateConversationTitle,
  sanitizeErrorForClient,
  sanitizeHttpHeaders,
  sanitizePageContextSnapshot,
  stripUuidsFromText,
  withStepTimeout,
  type AiMessage,
  type InsightBlock,
} from "@coridawn/ai/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sseChunk(event: string, payload: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(
    `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`,
  );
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
    pageContext?: unknown;
    includePageContext?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const question = (body.question ?? "").trim().slice(0, 1000);
  if (!question) {
    return NextResponse.json(
      { ok: false, error: "Type a question first." },
      { status: 400 },
    );
  }

  const scopeMode: "company" | "all" =
    body.scopeMode === "all" ? "all" : "company";
  const includePageContext = body.includePageContext !== false;
  const pageContext = includePageContext
    ? sanitizePageContextSnapshot(body.pageContext)
    : null;
  const tenant = resolution.tenant;
  const scope = scopeFor(tenant);
  const chats = createAiChatStore();

  let chatId = body.chatId;
  let historyMessages: AiMessage[] = [];
  if (chatId) {
    const existing = await chats.get(scope, chatId);
    if (!existing) {
      chatId = undefined;
    } else {
      historyMessages = existing.messages.slice(-8).map((m) => ({
        role: m.role,
        content: stripUuidsFromText(m.content),
      }));
    }
  }
  if (!chatId) {
    const created = await chats.create(scope, {
      scope: scopeMode,
      title: generateConversationTitle(question),
    });
    chatId = created.id;
  }

  const resolvedChatId = chatId;
  const abortSignal = request.signal;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const abortHandler = () => {
        try {
          controller.enqueue(
            sseChunk("thinking_status", {
              status: "Generation stopped by user.",
              elapsedMs: 0,
            }),
          );
          controller.close();
        } catch {
          // stream already closed
        }
      };
      abortSignal.addEventListener("abort", abortHandler);

      try {
        // Emit initial thinking_status
        controller.enqueue(
          sseChunk("thinking_status", {
            status: "Connecting to company books...",
            elapsedMs: 0,
          }),
        );
        // Backwards compatibility alias
        controller.enqueue(
          sseChunk("status", {
            phase: "thinking",
            label: "Thinking",
            chatId: resolvedChatId,
          }),
        );

        assertValidAiEnvKeys(process.env);

        let accumulatedProse = "";

        const answer = await withStepTimeout(
          askForTenant(tenant, {
            question,
            scopeMode,
            history: historyMessages,
            pageContext,
            includePageContext,
            onStep(step) {
              try {
                if (step.tool === "thinking") {
                  controller.enqueue(
                    sseChunk("thinking_status", {
                      status: step.label,
                      elapsedMs: step.elapsedMs,
                    }),
                  );
                } else if (step.status === "running") {
                  controller.enqueue(
                    sseChunk("tool_call_start", {
                      tool: step.tool,
                      label: step.label,
                      input: {},
                    }),
                  );
                } else {
                  controller.enqueue(
                    sseChunk("tool_call_end", {
                      tool: step.tool,
                      elapsedMs: step.elapsedMs ?? 0,
                      summary: step.status,
                    }),
                  );
                }
                // Backwards compatibility alias
                controller.enqueue(sseChunk("step", step));
              } catch {
                // Ignore if client disconnected
              }
            },
            onTextDelta(delta) {
              accumulatedProse += delta;
              try {
                controller.enqueue(sseChunk("text_delta", { text: delta }));
                controller.enqueue(
                  sseChunk("token", { delta, text: accumulatedProse }),
                );
              } catch {
                // Ignore
              }
            },
            onBlock(block: InsightBlock) {
              try {
                controller.enqueue(sseChunk(block.kind, block));
              } catch {
                // Ignore
              }
            },
          }),
          48_000,
          "Assistant request timed out after 48s",
        );

        // If prose was returned all at once (e.g. from local/fallback) and wasn't streamed via onTextDelta
        const fullText = answer.envelope.skeleton || "";
        if (!accumulatedProse && fullText) {
          const words = fullText.split(/(\s+)/).filter((w) => w.length > 0);
          for (const word of words) {
            if (abortSignal.aborted) break;
            accumulatedProse += word;
            controller.enqueue(sseChunk("text_delta", { text: word }));
            controller.enqueue(
              sseChunk("token", { delta: word, text: accumulatedProse }),
            );
            await sleep(15);
          }
        }

        // Stream structured blocks
        if (answer.envelope.blocks && answer.envelope.blocks.length > 0) {
          for (const block of answer.envelope.blocks) {
            controller.enqueue(sseChunk(block.kind, block));
          }
        }

        // Stream suggestions
        const suggestionList = (answer.envelope.chips ?? [])
          .map((c) => c.label)
          .filter(Boolean);
        if (suggestionList.length > 0) {
          controller.enqueue(sseChunk("suggestions", suggestionList));
        }

        // Save turn in database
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

        // Emit done event
        controller.enqueue(
          sseChunk("done", {
            threadId: resolvedChatId,
            messageId: saved.messageId,
            usage: {
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
            },
          }),
        );

        // Backwards compatibility result event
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
        const safeError = sanitizeErrorForClient(error);
        controller.enqueue(
          sseChunk("error", {
            code: "AGENT_ERROR",
            error: safeError,
            message: safeError,
          }),
        );
      } finally {
        abortSignal.removeEventListener("abort", abortHandler);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: sanitizeHttpHeaders({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    }),
  });
}
