import { getActiveSessionFromHeaders } from "@coridawn/auth";
import {
  extractCompanyHandleFromUrlOrReferer,
  stripCompanyPrefix,
} from "@coridawn/config/handles";
import {
  accountsUrl as resolveAccountsUrl,
  isAllowedHost,
} from "@coridawn/config/urls";
import { createSql } from "@coridawn/db";
import { NextRequest, NextResponse } from "next/server";
import { isBillingEnabled } from "@/lib/billing-flag";
import {
  LAST_WORKSPACE_COOKIE,
  decideWorkspaceEntryRoute,
  isSwitchModeQuery,
} from "@/lib/workspace-routing";

const sql = createSql();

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

/**
 * App authentication boundary (T4 audited allow-list).
 * Unauthenticated page routes explicitly permitted without a user session cookie:
 *   - `/s`, `/s/*`: phone companion capture UI (self-authenticated via single-use QR token/8-digit PIN + bearer)
 *   - `/pay/*`, `/share/*`, `/invite/*`: public customer checkout, shared links, and org invitations
 *   - `/dev*` (non-production only, 404 when NODE_ENV === 'production' unless ALLOW_DEV_ROUTES === 'true')
 * `config.matcher` skips `/api/*` where `/api/auth/*`, `/api/health`, `/api/capture/pair`, and
 * bearer-gated `/api/capture/ingest` are the ONLY unauthenticated/companion endpoints;
 * all desktop APIs (`/api/capture/sessions*`, `/documents*`, `/resolve-barcode`, `/extract-product-label`,
 * `/stock-counts*`, `/share-target`) strictly enforce cookie-based session + tenant membership.
 */
export async function proxy(request: NextRequest) {
  const hostHeader =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host;
  if (!isAllowedHost(hostHeader, "app", process.env)) {
    return withAuthSecurityHeaders(
      new NextResponse("Misdirected Request: unrecognized host.", {
        status: 421,
      }),
    );
  }

  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith("/billing") &&
    !isBillingEnabled() &&
    request.nextUrl.searchParams.get("reason") !== "company_limit"
  ) {
    return new NextResponse(null, { status: 404 });
  }

  if (
    pathname === "/dev" ||
    pathname.startsWith("/dev/") ||
    pathname.startsWith("/api/dev/")
  ) {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_DEV_ROUTES !== "true"
    ) {
      return new NextResponse(null, { status: 404 });
    }
    return NextResponse.next();
  }

  // Phone companion capture routes (authorized via single-use QR token / 8-digit PIN + bearer)
  if (pathname === "/s" || pathname.startsWith("/s/")) {
    const res = NextResponse.next();
    res.headers.set(
      "Cache-Control",
      "private, no-cache, no-store, max-age=0, must-revalidate",
    );
    res.headers.set("Pragma", "no-cache");
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set(
      "Permissions-Policy",
      "camera=(self), geolocation=(), microphone=()",
    );
    return res;
  }

  // Public customer checkout, payment links, shared reports, and invitation acceptance pages
  if (
    pathname.startsWith("/pay/") ||
    pathname.startsWith("/share/") ||
    pathname.startsWith("/invite/")
  ) {
    return withAuthSecurityHeaders(NextResponse.next());
  }

  // Explicit E2E test override when E2E_TEST_MODE=1 and header is supplied
  if (
    process.env.E2E_TEST_MODE === "1" &&
    request.headers.get("x-e2e-test-company-id")
  ) {
    return withAuthSecurityHeaders(NextResponse.next());
  }

  const session = await getActiveSessionFromHeaders(request.headers);
  const accountsUrl = resolveAccountsUrl("", process.env);

  if (!session?.userId) {
    const signIn = new URL("/sign-in", accountsUrl);
    signIn.searchParams.set("return_to", `${pathname}${search}`);
    return withAuthSecurityHeaders(NextResponse.redirect(signIn));
  }

  // Company-scoped URL handling: /c/{handle}/...
  if (pathname === "/c" || pathname.startsWith("/c/")) {
    const { handle, path: innerPath } = stripCompanyPrefix(pathname);
    if (!handle) {
      return withAuthSecurityHeaders(
        NextResponse.rewrite(new URL("/company-not-found", request.url), {
          status: 404,
        }),
      );
    }

    const companyRows = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${session.userId}, true)`;
      return tx<{ company_id: string; handle: string; is_active: boolean }[]>`
        SELECT c.id::text AS company_id, c.handle, m.is_active
        FROM company c
        JOIN membership m ON m.company_id = c.id
        WHERE m.user_id = ${session.userId}
          AND (
            c.handle = ${handle}
            OR c.previous_handles @> ${JSON.stringify([handle])}::jsonb
          )
        LIMIT 1
      `;
    });

    const match = companyRows[0];
    if (!match || !match.is_active) {
      return withAuthSecurityHeaders(
        NextResponse.rewrite(new URL("/company-not-found", request.url), {
          status: 404,
        }),
      );
    }

    if (match.handle !== handle) {
      const targetUrl = new URL(
        `/c/${match.handle}${innerPath === "/" ? "" : innerPath}${search}`,
        request.url,
      );
      return withAuthSecurityHeaders(NextResponse.redirect(targetUrl, 308));
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-isp-company-handle", match.handle);
    requestHeaders.set("x-isp-company-id", match.company_id);

    const rewriteTarget = new URL(`${innerPath}${search}`, request.url);
    const response = NextResponse.rewrite(rewriteTarget, {
      request: { headers: requestHeaders },
    });
    response.cookies.set(LAST_WORKSPACE_COOKIE, match.handle, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 90,
    });
    return withAuthSecurityHeaders(response);
  }

  // Global non-company app routes once signed in
  if (
    pathname === "/choose" ||
    pathname.startsWith("/onboarding") ||
    pathname === "/company-not-found"
  ) {
    return withAuthSecurityHeaders(NextResponse.next());
  }

  // Unprefixed paths (/ or legacy /sales/invoices): resolve active company handle(s)
  const [userPrefRows, memberships] = await Promise.all([
    sql<{ auto_open_single_company: boolean }[]>`
      SELECT auto_open_single_company
      FROM "user"
      WHERE id = ${session.userId}
      LIMIT 1
    `,
    sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${session.userId}, true)`;
      return tx<{ company_id: string; handle: string }[]>`
        SELECT c.id::text AS company_id, c.handle
        FROM membership m
        JOIN company c ON c.id = m.company_id
        WHERE m.user_id = ${session.userId}
          AND m.is_active = true
        ORDER BY c.is_demo ASC, m.created_at DESC
      `;
    }),
  ]);

  if (memberships.length === 0) {
    const decision = decideWorkspaceEntryRoute({
      workspaceCount: 0,
      accountsUrl,
    });
    return withAuthSecurityHeaders(
      NextResponse.redirect(new URL(decision.destination)),
    );
  }

  if (pathname === "/") {
    const autoOpen = userPrefRows[0]?.auto_open_single_company ?? true;
    const switchMode = isSwitchModeQuery(request.nextUrl.searchParams);
    const decision = decideWorkspaceEntryRoute({
      workspaceCount: memberships.length,
      firstHandle: memberships[0]?.handle ?? null,
      autoOpenSingleCompany: autoOpen,
      switchMode,
      search,
      accountsUrl,
    });
    if (decision.action === "redirect") {
      const response = NextResponse.redirect(
        new URL(decision.destination, request.url),
      );
      if (decision.persistHandle) {
        response.cookies.set(LAST_WORKSPACE_COOKIE, decision.persistHandle, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          maxAge: 60 * 60 * 24 * 90,
        });
      }
      return withAuthSecurityHeaders(response);
    }
    return withAuthSecurityHeaders(
      NextResponse.rewrite(new URL(decision.destination, request.url)),
    );
  }

  // Legacy unprefixed path -> redirect to tab's referer handle if present, else active company /c/{handle}/...
  const refererHandle = (() => {
    const referer = request.headers.get("referer");
    if (!referer) return null;
    try {
      const parsed = new URL(referer);
      const reqHost =
        request.headers.get("x-forwarded-host") || request.headers.get("host");
      if (reqHost && parsed.host !== reqHost) return null;
      return extractCompanyHandleFromUrlOrReferer(referer);
    } catch {
      return null;
    }
  })();
  const activeMembership =
    (refererHandle
      ? memberships.find((m) => m.handle === refererHandle)
      : undefined) ??
    memberships.find((m) => m.company_id === session.activeCompanyId) ??
    memberships[0]!;
  const redirectTarget = new URL(
    `/c/${activeMembership.handle}${pathname}${search}`,
    request.url,
  );
  return withAuthSecurityHeaders(NextResponse.redirect(redirectTarget, 307));
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\..*).*)"],
};
