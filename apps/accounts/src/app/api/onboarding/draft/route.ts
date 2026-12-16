import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@coridawn/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@coridawn/config/urls";
import {
  clearOnboardingDraft,
  getActiveOnboardingDraft,
  upsertDraftInputSchema,
  upsertOnboardingDraft,
  type OnboardingMode,
} from "@coridawn/services";

export const dynamic = "force-dynamic";

function resolveMode(raw: string | null): OnboardingMode {
  return raw === "new-company" || raw === "new" ? "new-company" : "initial";
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const mode = resolveMode(url.searchParams.get("mode"));
  const draft = await getActiveOnboardingDraft(session.user.id, mode);

  return NextResponse.json({ ok: true, draft });
}

async function handleSave(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = upsertDraftInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid draft payload",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const draft = await upsertOnboardingDraft(session.user.id, parsed.data);
  return NextResponse.json({ ok: true, draft });
}

export async function PATCH(req: Request) {
  return handleSave(req);
}

export async function POST(req: Request) {
  return handleSave(req);
}

export async function DELETE(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const modeParam = url.searchParams.get("mode");
  await clearOnboardingDraft(
    session.user.id,
    modeParam ? resolveMode(modeParam) : undefined,
  );

  return NextResponse.json({ ok: true, success: true });
}
