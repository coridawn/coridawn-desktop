import { getActiveSessionFromHeaders } from "@indisoftpro/auth";
import { NextRequest, NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing-flag";

function withAuthSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, max-age=0, must-revalidate",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname.startsWith("/billing") &&
    !isBillingEnabled() &&
    request.nextUrl.searchParams.get("reason") !== "company_limit"
  ) {
    return new NextResponse(null, { status: 404 });
  }

  if (
    request.nextUrl.pathname.startsWith("/dev/") &&
    (process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_UI === "1")
  ) {
    return NextResponse.next();
  }

  // Hosted customer checkout and payment links are publicly accessible
  if (request.nextUrl.pathname.startsWith("/pay/")) {
    return NextResponse.next();
  }

  // Explicit E2E test override when E2E_TEST_MODE=1 and header is supplied
  if (
    process.env.E2E_TEST_MODE === "1" &&
    request.headers.get("x-e2e-test-company-id")
  ) {
    return withAuthSecurityHeaders(NextResponse.next());
  }

  const session = await getActiveSessionFromHeaders(request.headers);
  const accountsUrl =
    process.env.ACCOUNTS_ORIGIN ??
    process.env.ACCOUNTS_URL ??
    "http://localhost:3001";

  if (!session?.userId) {
    const signIn = new URL("/sign-in", accountsUrl);
    signIn.searchParams.set(
      "return_to",
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );
    return withAuthSecurityHeaders(NextResponse.redirect(signIn));
  }

  return withAuthSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\..*).*)"],
};
