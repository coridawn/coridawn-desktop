import { getTrustedClientIp } from "@indisoftpro/config/http";
import { getAllowedOrigins } from "@indisoftpro/config/urls";

export function assertSameOriginRequest(request: Request): void {
  const allowed = getAllowedOrigins();
  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const origin = new URL(originHeader).origin;
      if (allowed.has(origin)) return;
    } catch {
      // fall through to throw
    }
    throw new Error("CSRF validation failed: untrusted request origin.");
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (allowed.has(refOrigin)) return;
    } catch {
      // fall through to throw
    }
    throw new Error("CSRF validation failed: untrusted referer.");
  }

  // Non-browser direct API calls in tests may omit Origin/Referer if explicit Sec-Fetch-Site is same-origin or absent in server-to-server; reject cross-site explicitly.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (
    fetchSite &&
    fetchSite !== "same-origin" &&
    fetchSite !== "same-site" &&
    fetchSite !== "none"
  ) {
    throw new Error("CSRF validation failed: cross-site fetch rejected.");
  }
}

export function extractClientMeta(request: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const ip = getTrustedClientIp(request.headers, process.env);
  const ua = request.headers.get("user-agent");
  return { ipAddress: ip, userAgent: ua };
}
