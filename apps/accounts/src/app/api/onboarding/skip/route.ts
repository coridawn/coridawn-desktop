import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { auth, setActiveCompany } from "@indisoftpro/auth";
import { slugifyCompanyHandle } from "@indisoftpro/config/handles";
import { createDb, schema, ensureCompanyMasters } from "@indisoftpro/db";
import { clearUserOnboardingState } from "@indisoftpro/services";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@indisoftpro/config/urls";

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

  // 2. Otherwise create a default company so user is never stuck
  const companyName = session.user.name
    ? `${session.user.name}'s Business`
    : "My Business";

  let companyId = "";
  let companyHandle = "";
  try {
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.user_id', ${session.user.id}, true)`,
      );

      const baseSlug = slugifyCompanyHandle(companyName);
      let candidate = baseSlug;
      let n = 2;
      while (true) {
        const hit = await tx
          .select({ id: schema.company.id })
          .from(schema.company)
          .where(eq(schema.company.handle, candidate))
          .limit(1);
        if (!hit[0]) break;
        candidate = `${baseSlug.slice(0, 48).replace(/-+$/, "")}-${n}`;
        n += 1;
      }

      const [inserted] = await tx
        .insert(schema.company)
        .values({
          legalName: companyName,
          tradeName: companyName,
          handle: candidate,
          onboardingCompletedAt: new Date(),
          ownerUserId: session.user.id,
          businessType: "retail",
          stateCode: "27",
          currency: "INR",
          numberFormat: "indian",
          booksBeginDate: "2026-04-01",
        })
        .returning();

      if (!inserted) throw new Error("Failed to create default company");
      companyId = inserted.id;
      companyHandle = inserted.handle;

      await tx.execute(
        sql`SELECT set_config('app.company_id', ${companyId}, true)`,
      );

      await tx.insert(schema.membership).values({
        companyId,
        userId: session.user.id,
        role: "owner",
        isActive: true,
      });

      await tx.insert(schema.fiscalYear).values({
        companyId,
        name: "FY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isClosed: false,
      });

      await ensureCompanyMasters({ tx, companyId, userId: session.user.id });
    });

    if (sessionToken && companyId) {
      await setActiveCompany(sessionToken, companyId);
    }
    await clearUserOnboardingState(session.user.id).catch(() => {});

    return NextResponse.json({
      ok: true,
      handle: companyHandle,
      redirectUrl: appUrl(companyHandle ? `/c/${companyHandle}` : "/"),
    });
  } catch {
    return NextResponse.json({
      ok: true,
      redirectUrl: appUrl("/"),
    });
  }
}
