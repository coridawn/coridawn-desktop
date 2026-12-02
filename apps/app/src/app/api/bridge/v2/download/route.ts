import { NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenant-context";
import {
  bridgeDisabledResponse,
  isBridgeV2Enabled,
  resolveBridgeDownloadUrl,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const downloadUrl = resolveBridgeDownloadUrl();
  if (!downloadUrl) {
    return NextResponse.json(
      { error: "Desktop connector download is not configured yet." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.redirect(downloadUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
