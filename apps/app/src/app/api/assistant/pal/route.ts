import { NextResponse, type NextRequest } from "next/server";
import type { Period } from "@indisoftpro/contracts";
import {
  palOutcomeRequestSchema,
  palSuggestRequestSchema,
  updateUserAssistPrefSchema,
} from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import {
  getPalSuggestion,
  getUserAssistPref,
  recordPalOutcome,
  updateUserAssistPref,
} from "@indisoftpro/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const sharedSql = createSql();

function todayPeriod(): Period {
  const today = new Date().toISOString().slice(0, 10);
  return { key: "custom", from: today, to: today };
}

function isPalEnabled(): boolean {
  return process.env.SIDEKICK_PAL_ENABLED === "true";
}

export async function GET() {
  if (!isPalEnabled()) {
    return NextResponse.json(
      { error: "Sidekick Pal is disabled." },
      { status: 404 },
    );
  }
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  const scope = reportScope(resolved.tenant, todayPeriod());
  const pref = await getUserAssistPref(sharedSql, scope);
  return NextResponse.json({ pref });
}

export async function PUT(request: NextRequest) {
  if (!isPalEnabled()) {
    return NextResponse.json(
      { error: "Sidekick Pal is disabled." },
      { status: 404 },
    );
  }
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateUserAssistPrefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preferences." },
      { status: 400 },
    );
  }

  const scope = reportScope(resolved.tenant, todayPeriod());
  const pref = await updateUserAssistPref(sharedSql, scope, parsed.data);
  return NextResponse.json({ pref });
}

export async function POST(request: NextRequest) {
  if (!isPalEnabled()) {
    return NextResponse.json(
      { error: "Sidekick Pal is disabled." },
      { status: 404 },
    );
  }
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const scope = reportScope(resolved.tenant, todayPeriod());
  const asObj = body as { action?: unknown } | null;

  if (asObj?.action === "outcome") {
    const parsed = palOutcomeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid outcome." },
        { status: 400 },
      );
    }
    await recordPalOutcome(sharedSql, scope, parsed.data);
    return NextResponse.json({ ok: true });
  }

  const parsed = palSuggestRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid suggest request." },
      { status: 400 },
    );
  }

  const result = await getPalSuggestion(sharedSql, scope, parsed.data);
  return NextResponse.json(result);
}
