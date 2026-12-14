import { NextResponse } from "next/server";
import { redactSensitiveText } from "@coridawn/config/http";
import {
  createAutomationService,
  executeJobsTick,
  verifyCronSecret,
} from "@coridawn/services/automation";

export const dynamic = "force-dynamic";

async function handleTick(request: Request): Promise<Response> {
  const auth = verifyCronSecret(request.headers, process.env);
  if (!auth.configured) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const result = await executeJobsTick({
      runDueJobs: () => createAutomationService().runDueJobs(),
    });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? redactSensitiveText(err.message)
        : "Tick execution failed.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleTick(request);
}

/** Vercel Cron triggers scheduled endpoints via GET with Authorization: Bearer <CRON_SECRET>. */
export async function GET(request: Request): Promise<Response> {
  return handleTick(request);
}
