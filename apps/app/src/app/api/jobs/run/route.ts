import { NextResponse } from "next/server";
import { createAutomationService } from "@indisoftpro/services/automation";
import {
  verifyQstashSignature,
  verifyRunnerSecret,
} from "@indisoftpro/services/automation/qstash";

export const dynamic = "force-dynamic";

const recentDeliveryIds = new Set<string>();

/** Scheduled work arrives here: cron in production, the local scheduler in dev. */
export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("upstash-signature");
  const authorised =
    verifyRunnerSecret(request.headers.get("authorization")) ||
    (signature ? verifyQstashSignature(signature, body) : false);

  if (!authorised) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Not authorised. Set JOB_RUNNER_SECRET for the local scheduler, or QSTASH_CURRENT_SIGNING_KEY for QStash.",
      },
      { status: 401 },
    );
  }

  const deliveryId =
    request.headers.get("upstash-message-id") ??
    request.headers.get("idempotency-key");
  if (deliveryId) {
    if (recentDeliveryIds.has(deliveryId)) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        ran: 0,
        failed: 0,
      });
    }
    if (recentDeliveryIds.size >= 500) {
      const oldest = recentDeliveryIds.values().next().value;
      if (oldest) recentDeliveryIds.delete(oldest);
    }
    recentDeliveryIds.add(deliveryId);
  }

  try {
    const result = await createAutomationService().runDueJobs();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
