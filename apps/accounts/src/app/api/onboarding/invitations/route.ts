import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth, setActiveCompany } from "@coridawn/auth";
import {
  ACCOUNTS_URL,
  appUrl,
  isAllowedOrigin,
} from "@coridawn/config/urls";
import {
  acceptInvitationByIdForUser,
  listPendingInvitationsForEmail,
} from "@coridawn/services";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const invitations = await listPendingInvitationsForEmail(session.user.email);
  return NextResponse.json({ ok: true, invitations });
}

const AcceptSchema = z.object({
  invitationId: z.string().uuid(),
});

export async function POST(req: Request) {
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
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = AcceptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid invitationId is required." },
      { status: 400 },
    );
  }

  try {
    const result = await acceptInvitationByIdForUser({
      invitationId: parsed.data.invitationId,
      userId: session.user.id,
      userEmail: session.user.email,
    });
    const sessionToken = (session.session as { token?: string } | undefined)
      ?.token;
    if (sessionToken) {
      await setActiveCompany(sessionToken, result.companyId);
    }
    return NextResponse.json({
      ok: true,
      ...result,
      redirectUrl: appUrl(
        `/c/${result.handle}?onboarding=complete&migration=none`,
      ),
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
