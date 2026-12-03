import { NextResponse } from "next/server";
import { z } from "zod";
import QRCode from "qrcode";
import {
  assertSameOriginRequest,
  beginUserTotpSetup,
  buildClearSessionCookies,
  confirmUserTotpSetup,
  disableUserTotp,
  exportUserPersonalData,
  getAccountSecuritySnapshot,
  getActiveSessionFromHeaders,
  removeUserPasskey,
  requestUserAccountDeletion,
  revokeAllOtherDeviceSessions,
  revokeDeviceSession,
  setAccountPassword,
  setAccountRecoveryEmail,
  unlinkSocialProvider,
  updateAccountDetails,
  verifySessionStepUp,
} from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
  Pragma: "no-cache",
};

export async function GET(request: Request) {
  const session = await getActiveSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  const snapshot = await getAccountSecuritySnapshot({
    userId: session.userId,
    currentSessionId: session.sessionId,
  });
  return NextResponse.json(
    { ok: true, data: snapshot, stepUpVerifiedAt: session.stepUpVerifiedAt },
    { headers: NO_STORE_HEADERS },
  );
}

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_profile"),
    name: z.string().min(2).max(120).optional(),
    preferredLanguage: z.enum(["en", "hi"]).optional(),
    numberFormat: z.enum(["indian", "international"]).optional(),
    timezone: z.string().min(2).max(80).optional(),
    defaultCompanyId: z.string().uuid().nullable().optional(),
    autoOpenSingleCompany: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("set_password"),
    newPassword: z.string().min(10).max(128),
  }),
  z.object({
    action: z.literal("set_recovery_email"),
    recoveryEmail: z.string().email(),
  }),
  z.object({
    action: z.literal("remove_passkey"),
    passkeyId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("unlink_social"),
    providerId: z.string().min(1),
  }),
  z.object({
    action: z.literal("begin_totp"),
  }),
  z.object({
    action: z.literal("confirm_totp"),
    code: z.string().min(6).max(8),
  }),
  z.object({
    action: z.literal("disable_totp"),
  }),
  z.object({
    action: z.literal("revoke_session"),
    sessionId: z.string().min(1),
  }),
  z.object({
    action: z.literal("revoke_other_sessions"),
  }),
  z.object({
    action: z.literal("verify_step_up"),
    password: z.string().optional(),
    otpCode: z.string().optional(),
    totpCode: z.string().optional(),
  }),
  z.object({
    action: z.literal("export_data"),
  }),
  z.object({
    action: z.literal("request_deletion"),
  }),
]);

export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Forbidden" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const session = await getActiveSessionFromHeaders(request.headers);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = ActionSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid account security action payload." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const body = parsed.data;
  try {
    switch (body.action) {
      case "update_profile":
        await updateAccountDetails({
          userId: session.userId,
          sessionToken: session.sessionToken,
          name: body.name,
          preferredLanguage: body.preferredLanguage,
          numberFormat: body.numberFormat,
          timezone: body.timezone,
          defaultCompanyId: body.defaultCompanyId,
          autoOpenSingleCompany: body.autoOpenSingleCompany,
        });
        break;
      case "set_password":
        await setAccountPassword({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
          newPassword: body.newPassword,
        });
        break;
      case "set_recovery_email":
        await setAccountRecoveryEmail({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
          recoveryEmail: body.recoveryEmail,
        });
        break;
      case "remove_passkey":
        await removeUserPasskey({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
          passkeyId: body.passkeyId,
        });
        break;
      case "unlink_social":
        await unlinkSocialProvider({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
          providerId: body.providerId,
        });
        break;
      case "begin_totp": {
        const totp = await beginUserTotpSetup({
          userId: session.userId,
          email: session.email,
        });
        return NextResponse.json(
          {
            ok: true,
            totp: {
              secret: totp.secret,
              qrDataUrl: await QRCode.toDataURL(totp.otpauthUrl, {
                margin: 1,
                width: 192,
              }),
            },
          },
          { headers: NO_STORE_HEADERS },
        );
      }
      case "confirm_totp":
        await confirmUserTotpSetup({
          userId: session.userId,
          email: session.email,
          code: body.code,
        });
        break;
      case "disable_totp":
        await disableUserTotp({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
        });
        break;
      case "revoke_session": {
        await revokeDeviceSession({
          userId: session.userId,
          targetSessionId: body.sessionId,
        });
        if (body.sessionId === session.sessionId) {
          const res = NextResponse.json(
            { ok: true, signedOutCurrent: true },
            { headers: NO_STORE_HEADERS },
          );
          for (const c of await buildClearSessionCookies()) {
            res.headers.append("Set-Cookie", c);
          }
          return res;
        }
        break;
      }
      case "revoke_other_sessions":
        await revokeAllOtherDeviceSessions({
          userId: session.userId,
          currentSessionId: session.sessionId,
        });
        break;
      case "verify_step_up":
        await verifySessionStepUp({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
          password: body.password,
          otpCode: body.otpCode,
          totpCode: body.totpCode,
        });
        break;
      case "export_data": {
        const exportBundle = await exportUserPersonalData(session.userId);
        return NextResponse.json(
          { ok: true, exportBundle },
          { headers: NO_STORE_HEADERS },
        );
      }
      case "request_deletion": {
        const deletion = await requestUserAccountDeletion({
          userId: session.userId,
          email: session.email,
          sessionToken: session.sessionToken,
        });
        return NextResponse.json(
          { ok: true, deletion },
          { headers: NO_STORE_HEADERS },
        );
      }
    }

    const updated = await getAccountSecuritySnapshot({
      userId: session.userId,
      currentSessionId: session.sessionId,
    });
    return NextResponse.json(
      { ok: true, data: updated },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Action failed.";
    if (msg === "STEP_UP_REQUIRED") {
      return NextResponse.json(
        {
          ok: false,
          code: "STEP_UP_REQUIRED",
          error:
            "Confirm your identity before making this sensitive security change.",
        },
        { status: 428, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
