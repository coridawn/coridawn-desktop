import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAdaptationProfileSummary,
  recordAdaptationSignalBackground,
  resetAdaptationProfile,
  setAdaptationLearningEnabled,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const signalBodySchema = z.object({
  signalKind: z.enum([
    "party_default",
    "item_pattern",
    "workflow_habit",
    "suggestion_feedback",
  ]),
  subjectKey: z.string().min(1).max(120),
  featureKey: z.string().min(1).max(80),
  candidateValue: z.string().min(1).max(120),
  candidateLabel: z.string().max(120).optional(),
  outcome: z.enum(["observed", "accepted", "edited", "dismissed"]),
});

export async function GET() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const summary = await getAdaptationProfileSummary(
    scopeFor(resolution.tenant),
  );
  return NextResponse.json({ ok: true, ...summary });
}

export async function PUT(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    learningEnabled?: unknown;
  };
  if (typeof body.learningEnabled !== "boolean") {
    return NextResponse.json(
      { ok: false, error: "learningEnabled must be a boolean" },
      { status: 400 },
    );
  }
  const scope = scopeFor(resolution.tenant);
  await setAdaptationLearningEnabled(scope, body.learningEnabled);
  const summary = await getAdaptationProfileSummary(scope);
  return NextResponse.json({ ok: true, ...summary });
}

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const raw = await request.json().catch(() => null);
  const parsed = signalBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid adaptation signal" },
      { status: 400 },
    );
  }
  recordAdaptationSignalBackground(scopeFor(resolution.tenant), parsed.data);
  return NextResponse.json({ ok: true, queued: true });
}

export async function DELETE(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const scope = scopeFor(resolution.tenant);
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const all = url.searchParams.get("all") === "true";
  const result = await resetAdaptationProfile(scope, all ? null : id);
  const summary = await getAdaptationProfileSummary(scope);
  return NextResponse.json({ ok: true, ...result, ...summary });
}
