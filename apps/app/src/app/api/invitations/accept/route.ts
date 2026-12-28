import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { getActiveSessionFromHeaders, setActiveCompany } from "@coridawn/auth";
import {
  acceptCompanyInvitation,
  acceptCompanyInvitationById,
} from "@coridawn/services";
import { isTrustedAppOrigin } from "@/lib/request-security";

export const dynamic = "force-dynamic";

const Schema = z.union([
  z.object({ token: z.string().min(16) }),
  z.object({ invitationId: z.string().uuid() }),
]);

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
    const joined =
      "token" in body.data
        ? await acceptCompanyInvitation({
            rawToken: body.data.token,
            userId: session.userId,
            userEmail: session.email,
          })
        : await acceptCompanyInvitationById({
            invitationId: body.data.invitationId,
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
