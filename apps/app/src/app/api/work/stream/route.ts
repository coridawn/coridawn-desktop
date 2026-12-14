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

  let unsubscribe: (() => void) | null = null;
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Stream already closed by client
        }
      };

      safeEnqueue("retry: 2000\n\n");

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

      request.signal.addEventListener("abort", () => {
        if (keepaliveTimer) {
          clearInterval(keepaliveTimer);
          keepaliveTimer = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // Ignore double close
        }
      });
    },
    cancel() {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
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
