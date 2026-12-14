import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { listCaptureSessionEvents } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return new Response("Invalid session id", { status: 400 });
  }

  const url = new URL(req.url);
  const headerLastId = req.headers.get("last-event-id");
  const rawAfter = Number(headerLastId ?? url.searchParams.get("after") ?? "0");
  let cursor =
    Number.isFinite(rawAfter) && rawAfter >= 0 ? Math.floor(rawAfter) : 0;

  const { tenant } = resolution;
  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(tenant, { key: "custom", from: today, to: today });

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      let lastHeartbeatAt = startedAt;
      let lastStatus = "";

      try {
        while (
          !closed &&
          Date.now() - startedAt < 50_000 &&
          !req.signal.aborted
        ) {
          const data = await listCaptureSessionEvents(scope, id, cursor);
          if (!data.session) {
            send(
              `event: error\ndata: ${JSON.stringify({ error: "Session not found" })}\n\n`,
            );
            break;
          }

          if (data.session.status !== lastStatus) {
            lastStatus = data.session.status;
            send(`event: status\ndata: ${JSON.stringify(data.session)}\n\n`);
          }

          for (const ev of data.events) {
            cursor = Math.max(cursor, ev.seq);
            send(
              `id: ${ev.seq}\nevent: capture\ndata: ${JSON.stringify(ev)}\n\n`,
            );
          }

          if (
            data.session.status === "revoked" ||
            data.session.status === "expired"
          ) {
            break;
          }

          const now = Date.now();
          if (now - lastHeartbeatAt >= 15_000) {
            lastHeartbeatAt = now;
            send(`event: heartbeat\ndata: ${JSON.stringify({ ts: now })}\n\n`);
          }

          await new Promise((r) => setTimeout(r, 750));
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
