import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { auth, setActiveCompany } from "@coridawn/auth";
import { createDb, schema } from "@coridawn/db";
import { clearUserOnboardingState } from "@coridawn/services";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@coridawn/config/urls";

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

  // If in dev mode and not signed in, immediately allow skipping straight to app
  if (!session?.user?.id) {
    if (process.env.NODE_ENV === "development" || !process.env.NODE_ENV) {
      return NextResponse.json({
        ok: true,
        redirectUrl: appUrl("/"),
      });
    }
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED", requestId },
      { status: 401 },
    );
  }

  const db = createDb();
  const sessionToken = (session.session as { token?: string })?.token;

  // 1. Check if user already belongs to an active company (under transaction-local RLS)
  const [existingMembership] = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${session.user.id}, true)`,
    );
    return tx
      .select({
        companyId: schema.membership.companyId,
        handle: schema.company.handle,
      })
      .from(schema.membership)
      .innerJoin(
        schema.company,
        eq(schema.membership.companyId, schema.company.id),
      )
      .where(eq(schema.membership.userId, session.user.id))
      .limit(1);
  });

  if (existingMembership?.companyId) {
    if (sessionToken) {
      await setActiveCompany(sessionToken, existingMembership.companyId);
    }
    return NextResponse.json({
      ok: true,
      redirectUrl: appUrl(`/c/${existingMembership.handle}`),
    });
  }

  // 2. Intentionally do NOT auto-create a placeholder company on skip.
  // Route 0-company users to the clean in-app /welcome hub where they can
  // accept invitations, explore a sample company, or create a real business.
  await clearUserOnboardingState(session.user.id).catch(() => {});

  return NextResponse.json({
    ok: true,
    redirectUrl: appUrl("/welcome"),
  });
}
