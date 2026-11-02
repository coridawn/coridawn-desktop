import { auth } from "@indisoftpro/auth";
import { NextRequest, NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing-flag";

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname.startsWith("/billing") &&
    !isBillingEnabled() &&
    request.nextUrl.searchParams.get("reason") !== "company_limit"
  ) {
    return new NextResponse(null, { status: 404 });
  }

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
