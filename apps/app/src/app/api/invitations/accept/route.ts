import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import {
  getActiveSessionFromHeaders,
  setActiveCompany,
} from "@indisoftpro/auth";
import { acceptCompanyInvitation } from "@indisoftpro/services";
import { isTrustedAppOrigin } from "@/lib/request-security";

export const dynamic = "force-dynamic";

const Schema = z.object({
  token: z.string().min(16),
});

export async function POST(request: Request) {
  if (!isTrustedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    return NextResponse.json(
      { ok: false, error: "Please sign in before accepting an invitation." },
      { status: 401 },
    );
  }

  const body = Schema.safeParse(await request.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid invitation token." },
      { status: 400 },
    );
  }

  try {
    const joined = await acceptCompanyInvitation({
      rawToken: body.data.token,
      userId: session.userId,
      userEmail: session.email,
    });

    if (session.sessionToken) {
      await setActiveCompany(session.sessionToken, joined.companyId).catch(
        () => null,
      );
    }

    return NextResponse.json({
      ok: true,
      companyId: joined.companyId,
      handle: joined.handle,
      role: joined.role,
      redirectUrl: `/c/${joined.handle}`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Could not accept invitation.",
      },
      { status: 400 },
    );
  }
}
