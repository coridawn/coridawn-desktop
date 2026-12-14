import { NextResponse } from "next/server";
import { z } from "zod";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { createCaptureSession } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const createSessionSchema = z
  .object({
    targetContext: z
      .enum(["inbox", "voucher", "item", "stock_count"])
      .default("inbox"),
  })
  .optional();

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = createSessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid session parameters" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(tenant, { key: "custom", from: today, to: today });

  const created = await createCaptureSession(scope, {
    targetContext: parsed.data?.targetContext ?? "inbox",
    companyName: tenant.companyName,
  });

  const reqOrigin = new URL(req.url).origin;
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? reqOrigin;
  const pairUrl = `${appOrigin.replace(/\/$/, "")}/s/${encodeURIComponent(created.token)}`;

  return NextResponse.json(
    {
      sessionId: created.sessionId,
      pairUrl,
      pin: created.pin,
      maskedCompanyLabel: created.maskedCompanyLabel,
      targetContext: created.targetContext,
      expiresAt: created.expiresAt,
      unclaimedExpiresAt: created.unclaimedExpiresAt,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
