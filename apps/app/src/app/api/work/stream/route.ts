import type { NextRequest } from "next/server";
import { getCompanyWorkEventsSince } from "@coridawn/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
import { requireWorkTenant, workHubDb } from "../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Persistent SSE fan-out backed by `getWorkRealtimeHub()` (max 1 server poller per active company).
 * Supports `Last-Event-ID` catch-up on reconnect and immediate local-mutation notifications.
 */
export async function GET(request: NextRequest) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  const lastEventHeader =
    request.headers.get("last-event-id") ??
    request.nextUrl.searchParams.get("lastEventId");
  const parsedSeq = lastEventHeader ? Number(lastEventHeader) : NaN;

  const encoder = new TextEncoder();
  const hub = getWorkRealtimeHub();

  const isVercel = process.env.VERCEL === "1";
  let unsubscribe: (() => void) | null = null;
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
    if (maxDurationTimer) {
      clearTimeout(maxDurationTimer);
      maxDurationTimer = null;
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Stream already closed by client
        }
      };

      safeEnqueue(`retry: ${isVercel ? 10_000 : 2000}\n\n`);

      if (Number.isFinite(parsedSeq) && parsedSeq >= 0) {
        try {
          const catchup = await getCompanyWorkEventsSince(
            workHubDb(),
            {
              companyId: auth.tenant.companyId,
              userId: auth.tenant.userId,
            },
            parsedSeq,
            50,
          );
          if (catchup.events.length > 0) {
            safeEnqueue(
              `id: ${catchup.maxSeq}\nevent: work_update\ndata: ${JSON.stringify(
                {
                  type: "work_events",
                  seq: catchup.maxSeq,
                  events: catchup.events,
                  emittedAt: new Date().toISOString(),
                },
              )}\n\n`,
            );
          }
        } catch {
          // Ignore transient initial catch-up error
        }
      }

      unsubscribe = hub.subscribe(
        auth.tenant.companyId,
        auth.tenant.userId,
        (msg) => {
          safeEnqueue(
            `id: ${msg.seq}\nevent: work_update\ndata: ${JSON.stringify(msg)}\n\n`,
          );
        },
      );

      keepaliveTimer = setInterval(() => {
        safeEnqueue(": ping\n\n");
      }, 15_000);

      if (isVercel) {
        // Bound serverless SSE duration on Vercel to avoid burning GB-hours.
        maxDurationTimer = setTimeout(() => {
          cleanup();
          try {
            controller.close();
          } catch {
            // Ignore double close
          }
        }, 45_000);
      }

      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // Ignore double close
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
