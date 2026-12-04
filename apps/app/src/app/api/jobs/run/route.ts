import { NextResponse } from "next/server";
import { createSql } from "@coridawn/db";
import { createAutomationService } from "@coridawn/services/automation";
import {
  verifyQstashSignature,
  verifyRunnerSecret,
} from "@coridawn/services/automation/qstash";

export const dynamic = "force-dynamic";

function runnerSqlClient() {
  const url =
    process.env.JOB_RUNNER_DATABASE_URL &&
    process.env.JOB_RUNNER_DATABASE_URL !== ""
      ? process.env.JOB_RUNNER_DATABASE_URL
      : undefined;
  return createSql(url);
}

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
    request.headers.get("upstash-message-id")?.trim() ??
    request.headers.get("idempotency-key")?.trim() ??
    null;
  const windowKey = deliveryId
    ? `delivery:${deliveryId}`
    : `cron:${new Date().toISOString().slice(0, 16)}`;

  const pgSql = runnerSqlClient();
  let dispatchId: string | null = null;

  try {
    const claimed = (await pgSql`
      INSERT INTO job_dispatch_run (job, window_key, delivery_id, status)
      VALUES ('due_jobs', ${windowKey}, ${deliveryId}, 'running')
      ON CONFLICT (job, window_key) DO NOTHING
      RETURNING id::text AS id
    `) as Array<{ id: string }>;

    dispatchId = claimed[0]?.id ?? null;
    if (!dispatchId) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        ran: 0,
        failed: 0,
      });
    }

    const result = await createAutomationService().runDueJobs();
    await pgSql`
      UPDATE job_dispatch_run
      SET status = 'completed',
          result_json = ${JSON.stringify(result)}::jsonb,
          finished_at = NOW()
      WHERE id = ${dispatchId}::uuid
    `;
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (dispatchId) {
      await pgSql`
        DELETE FROM job_dispatch_run
        WHERE id = ${dispatchId}::uuid
          AND status = 'running'
      `.catch(() => undefined);
    }
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
