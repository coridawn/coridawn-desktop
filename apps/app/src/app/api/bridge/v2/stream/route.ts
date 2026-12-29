import { getBridgeStatusSnapshot } from "@coridawn/services/bridge";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Bounded 45-second SSE stream for Vercel Hobby compatibility.
 * Emits initial status + updates every ~3s and cleanly closes at 45s so
 * the client EventSource / 3s fallback seamlessly reconnects.
 */
export async function GET(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { companyId, userId } = resolution.tenant;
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
      let lastDigest = "";
      let lastHeartbeatAt = startedAt;
      send("retry: 10000\n\n");

      try {
        while (
          !closed &&
          Date.now() - startedAt < 45_000 &&
          !req.signal.aborted
        ) {
          const snapshot = await getBridgeStatusSnapshot(companyId, userId);
          const digest = JSON.stringify({
            counts: snapshot.counts,
            lastSeenAt: snapshot.lastSeenAt,
            batchIds: snapshot.batches.map(
              (b) => `${b.id}:${b.status}:${b.quarantinedItems}`,
            ),
            devices: snapshot.devices.map(
              (d) => `${d.id}:${d.status}:${d.lastSeenAt}`,
            ),
          });
          if (digest !== lastDigest) {
            lastDigest = digest;
            send(`event: status\ndata: ${JSON.stringify(snapshot)}\n\n`);
          }

          const now = Date.now();
          if (now - lastHeartbeatAt >= 15_000) {
            lastHeartbeatAt = now;
            send(`event: heartbeat\ndata: ${JSON.stringify({ ts: now })}\n\n`);
          }

          await new Promise((r) => setTimeout(r, 5000));
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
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
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
