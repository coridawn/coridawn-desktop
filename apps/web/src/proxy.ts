import { isAllowedHost } from "@indisoftpro/config/urls";
import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const hostHeader =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host;

  if (!isAllowedHost(hostHeader, "web", process.env)) {
    return new NextResponse("Misdirected Request: unrecognized host.", {
      status: 421,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const response = NextResponse.next();
  if (process.env.SITE_INDEXING !== "on") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
