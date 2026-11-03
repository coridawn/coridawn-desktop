import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { auth, setActiveCompany } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";
import { ACCOUNTS_URL, appUrl, isAllowedOrigin } from "@indisoftpro/config/urls";
import { seedDefaultChartOfAccounts } from "@/lib/seed-coa";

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

  // 1. Check if user already belongs to an active company
  const [existingMembership] = await db
    .select({
      companyId: schema.membership.companyId,
    })
    .from(schema.membership)
    .where(eq(schema.membership.userId, session.user.id))
    .limit(1);

  if (existingMembership?.companyId) {
    if (sessionToken) {
      await setActiveCompany(sessionToken, existingMembership.companyId);
    }
    return NextResponse.json({
      ok: true,
      redirectUrl: appUrl("/"),
    });
  }

  // 2. Otherwise create a default company so user is never stuck
  const companyName = session.user.name
    ? `${session.user.name}'s Business`
    : "My Business";

  let companyId = "";
  try {
    await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(schema.company)
        .values({
          legalName: companyName,
          tradeName: companyName,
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

      await seedDefaultChartOfAccounts({ tx, companyId });
    });

    if (sessionToken && companyId) {
      await setActiveCompany(sessionToken, companyId);
    }

    return NextResponse.json({
      ok: true,
      redirectUrl: appUrl("/"),
    });
  } catch (error) {
    return NextResponse.json({
      ok: true,
      redirectUrl: appUrl("/"),
    });
  }
}
