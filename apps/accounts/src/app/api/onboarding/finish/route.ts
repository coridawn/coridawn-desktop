import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth, assertEntitlement, setActiveCompany } from "@indisoftpro/auth";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@indisoftpro/config/urls";
import {
  clearUserOnboardingState,
  onboardCompanySchema,
  provisionOnboardedCompany,
} from "@indisoftpro/services";

export async function POST(req: Request) {
  const requestId = randomUUID();

  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN", requestId },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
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

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body", code: "INVALID_JSON", requestId },
      { status: 400 },
    );
  }

  const parsed = onboardCompanySchema.safeParse(rawBody);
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

  try {
    const result = await provisionOnboardedCompany({
      userId: session.user.id,
      input: parsed.data,
    });

    await clearUserOnboardingState(session.user.id).catch(() => {});

    const sessionToken = (session.session as { token?: string } | undefined)
      ?.token;
    if (sessionToken) {
      await setActiveCompany(sessionToken, result.companyId);
    }

    return NextResponse.json({
      ok: true,
      success: true,
      ...result,
      redirectUrl: appUrl(`/c/${result.handle}`),
      requestId,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialize company.";
    return NextResponse.json(
      { error: message, code: "ONBOARDING_FAILED", requestId },
      { status: 400 },
    );
  }
}
