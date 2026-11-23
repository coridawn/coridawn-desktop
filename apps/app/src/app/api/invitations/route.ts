import { NextResponse } from "next/server";
import { emitAuthEmail, renderInvitationEmail } from "@indisoftpro/auth";
import { APP_URL } from "@indisoftpro/config/urls";
import {
  createCompanyInvitation,
  createInvitationSchema,
  listCompanyInvitations,
  revokeCompanyInvitation,
} from "@indisoftpro/services";
import { authorize } from "@indisoftpro/services/security";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const invitations = await listCompanyInvitations(
    resolution.tenant.companyId,
    resolution.tenant.userId,
  );
  return NextResponse.json({ ok: true, invitations });
}

export async function POST(request: Request) {
  if (!isTrustedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { tenant } = resolution;
  const inviteCheck = authorize(tenant.role, "team:manage");
  if (!inviteCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          inviteCheck.reason ??
          "Only owners and admins can invite team members.",
      },
      { status: 403 },
    );
  }

  const body = createInvitationSchema.safeParse(
    await request.json().catch(() => ({})),
  );
  if (!body.success) {
    return NextResponse.json(
      {
        ok: false,
        error: body.error.issues[0]?.message ?? "Invalid invitation payload.",
      },
      { status: 400 },
    );
  }

  const { invitation, rawToken } = await createCompanyInvitation({
    companyId: tenant.companyId,
    invitedByUserId: tenant.userId,
    email: body.data.email,
    role: body.data.role,
    isExternalAccountant: body.data.isExternalAccountant,
  });

  const acceptUrl = new URL(`/invite/${rawToken}`, APP_URL).toString();
  const rendered = renderInvitationEmail({
    companyName: tenant.companyName,
    inviterName: "Your Indisoftpro admin",
    role: body.data.role,
    isExternalAccountant: invitation.isExternalAccountant,
    acceptUrl,
  });
  await emitAuthEmail({
    to: invitation.email,
    kind: "invitation",
    ...rendered,
  });

  return NextResponse.json({
    ok: true,
    invitation,
    ...(process.env.NODE_ENV !== "production" || process.env.QA_MODE === "1"
      ? { devAcceptPath: `/invite/${rawToken}` }
      : {}),
  });
}

export async function DELETE(request: Request) {
  if (!isTrustedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const { tenant } = resolution;
  const revokeCheck = authorize(tenant.role, "team:manage");
  if (!revokeCheck.allowed) {
    return NextResponse.json(
      { ok: false, error: revokeCheck.reason ?? "Forbidden" },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const invitationId = url.searchParams.get("id")?.trim();
  if (!invitationId) {
    return NextResponse.json(
      { ok: false, error: "Invitation id is required." },
      { status: 400 },
    );
  }

  await revokeCompanyInvitation({
    companyId: tenant.companyId,
    userId: tenant.userId,
    invitationId,
  });

  return NextResponse.json({ ok: true });
}
