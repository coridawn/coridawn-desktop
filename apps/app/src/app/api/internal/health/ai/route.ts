import { NextResponse } from "next/server";
import { runAiHealthSmoke } from "@coridawn/ai/server";
import { verifyCronSecret } from "@coridawn/services/automation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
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

  const report = await runAiHealthSmoke({ useCache: true });
  return NextResponse.json(
    {
      ok: report.allPassed,
      ...report,
    },
    {
      status: report.allPassed ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
