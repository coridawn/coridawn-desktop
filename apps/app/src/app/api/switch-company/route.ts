import { NextResponse } from "next/server";
import { auth } from "@indisoftpro/auth";
import { setActiveCompany } from "@indisoftpro/auth/session";
import { APP_URL } from "@indisoftpro/config/urls";

export async function POST(request: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.session?.token) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 }    );
  }

  if (request.headers.get("origin") !== new URL(APP_URL).origin) {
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

  return NextResponse.json({ success: true });
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
