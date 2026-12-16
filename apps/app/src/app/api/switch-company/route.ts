import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@coridawn/auth";
import { setActiveCompany } from "@coridawn/auth/session";
import { createSql, schema, withUserTx } from "@coridawn/db";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { LAST_WORKSPACE_COOKIE } from "@/lib/workspace-routing";

export async function POST(request: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.session?.token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  if (!isTrustedAppOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const body = await request.json();
  const { companyId } = body;

  if (!companyId) {
    return NextResponse.json(
      { error: "companyId is required" },
      { status: 400 },
    );
  }

  const updatedSession = await setActiveCompany(
    session.session.token,
    companyId,
  );

  if (!updatedSession) {
    return NextResponse.json(
      { error: "Invalid company or no active membership" },
      { status: 403 },
    );
  }

  const response = NextResponse.json({ success: true });

  const handleRows = await withUserTx(
    createSql(),
    session.user.id,
    async (tx) =>
      tx
        .select({ handle: schema.company.handle })
        .from(schema.company)
        .where(eq(schema.company.id, companyId))
        .limit(1),
  ).catch(() => []);

  const handle = handleRows[0]?.handle;
  if (handle) {
    response.cookies.set(LAST_WORKSPACE_COOKIE, handle, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 90,
    });
  }

  return response;
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
