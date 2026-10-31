import { auth } from "@indisoftpro/auth";
import { NextRequest, NextResponse } from "next/server";

export async function proxy(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  const accountsUrl = process.env.ACCOUNTS_URL ?? "http://localhost:3001";

  if (!session?.user?.id) {
    const signIn = new URL("/sign-in", accountsUrl);
    signIn.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );
    return NextResponse.redirect(signIn);
  }

  if (!session.session?.activeCompanyId) {
    return NextResponse.redirect(new URL("/onboarding", accountsUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\..*).*)"],
};
