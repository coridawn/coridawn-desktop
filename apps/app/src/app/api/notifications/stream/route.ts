import type { NextRequest } from "next/server";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import {
  getNotificationCounts,
  listNotifications,
} from "@coridawn/services/notifications";
import type { Period } from "@coridawn/contracts";

export const dynamic = "force-dynamic";

function currentDayPeriod(): Period {
  const today = new Date().toISOString().slice(0, 10);
  return { key: "custom", from: today, to: today };
}

/**
 * Emits a W3C SSE notifications snapshot frame with a 30s reconnect directive
 * and closes immediately so HTTP/1.1 connection pools are never exhausted.
 */
export async function GET(request: NextRequest) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return new Response(
      JSON.stringify({ error: "Unauthorized or missing tenant." }),
      {
        status: resolved.block === "signed-out" ? 401 : 403,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  const scope = reportScope(resolved.tenant, currentDayPeriod());
  let counts: Awaited<ReturnType<typeof getNotificationCounts>> = {
    unread: 0,
    pendingApprovals: 0,
    total: 0,
  };
  let items: Awaited<ReturnType<typeof listNotifications>> = [];
  try {
    [counts, items] = await Promise.all([
      getNotificationCounts(scope),
      listNotifications(scope, { filter: "all", limit: 25 }),
    ]);
  } catch (err) {
    console.warn(
      "[notifications/stream] snapshot fallback:",
      err instanceof Error ? err.message : "unavailable",
    );
  }

  if (request.signal.aborted) {
    return new Response(null, { status: 499 });
  }

  const frame = `retry: 30000\nevent: notifications\ndata: ${JSON.stringify({ counts, items })}\n\n`;
  return new Response(frame, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
