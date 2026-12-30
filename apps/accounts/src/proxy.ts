import { isAllowedHost } from "@coridawn/config/urls";
import { NextRequest, NextResponse } from "next/server";

function withAccountsSecurityHeaders(response: NextResponse): NextResponse {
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
  const hostHeader =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host;

  if (!isAllowedHost(hostHeader, "accounts", process.env)) {
    return withAccountsSecurityHeaders(
      new NextResponse("Misdirected Request: unrecognized host.", {
        status: 421,
      }),
    );
  }

  return withAccountsSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\..*).*)"],
};
