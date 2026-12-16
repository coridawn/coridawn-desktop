import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth, assertEntitlement, setActiveCompany } from "@coridawn/auth";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@coridawn/config/urls";
import {
  completeOnboardingAtomic,
  completeOnboardingV2Schema,
} from "@coridawn/services";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const requestId = randomUUID();
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN", requestId },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Not authenticated", code: "UNAUTHORIZED", requestId },
      { status: 401 },
    );
  }

  try {
    await assertEntitlement(session.user.id);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Your current plan limit has been reached.",
        code: "ENTITLEMENT_LIMIT_EXCEEDED",
        redirectUrl: appUrl("/billing"),
        requestId,
      },
      { status: 403 },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = completeOnboardingV2Schema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid onboarding input",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues,
        requestId,
      },
      { status: 400 },
    );
  }

  const headerIdempKey = req.headers.get("idempotency-key")?.trim();
  const idempotencyKey = headerIdempKey || parsed.data.idempotencyKey;
  if (!idempotencyKey) {
    return NextResponse.json(
      {
        error: "Idempotency-Key header is required.",
        code: "IDEMPOTENCY_KEY_REQUIRED",
        requestId,
      },
      { status: 400 },
    );
  }

  try {
    const result = await completeOnboardingAtomic({
      userId: session.user.id,
      idempotencyKey,
      input: parsed.data,
    });

    const sessionToken = (session.session as { token?: string } | undefined)
      ?.token;
    if (sessionToken) {
      await setActiveCompany(sessionToken, result.companyId);
    }

    const redirectUrl = appUrl(
      `/c/${result.handle}?onboarding=complete&migration=${result.migration}`,
    );

    return NextResponse.json({
      ok: true,
      success: true,
      ...result,
      redirectUrl,
      requestId,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to provision workspace.";
    return NextResponse.json(
      { error: message, code: "ONBOARDING_COMPLETE_FAILED", requestId },
      { status: 400 },
    );
  }
}
