import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@indisoftpro/auth";
import { isTrustedAppOrigin } from "@/lib/request-security";

/**
 * Legacy browser-direct desktop connector endpoint — deprecated in Phase B5.
 * Replaced by the outbound-only Desktop Bridge v2 under `/settings/bridge`
 * and `/api/bridge/v2/*` (plus file uploads via `/api/erp-bridge/upload`).
 */
export async function POST(req: Request) {
  if (!isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json(
    {
      error:
        "This legacy direct connector endpoint has been retired. Use the Bridge v2 console under Settings > Desktop Bridge (/settings/bridge) or upload an XML/JSON export.",
      code: "BRIDGE_V1_DEPRECATED",
      redirectUrl: "/settings/bridge",
    },
    { status: 410 },
  );
}
