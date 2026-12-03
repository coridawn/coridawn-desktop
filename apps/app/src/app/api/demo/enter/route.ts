import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  DEMO_COMPANY_SLUG,
  createDemoSession,
  seedDemoCompany,
} from "@indisoftpro/services/demo/seed-demo-company";

export async function POST() {
  try {
    const seeded = await seedDemoCompany();
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await createDemoSession(seeded.userId, token, expiresAt);

    const res = NextResponse.json({
      ok: true,
      companyId: seeded.companyId,
      slug: DEMO_COMPANY_SLUG,
      redirectTo: `/c/${DEMO_COMPANY_SLUG}`,
    });

    res.cookies.set("better-auth.session_token", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
      secure: process.env.NODE_ENV === "production",
    });

    return res;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to enter demo workspace.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
