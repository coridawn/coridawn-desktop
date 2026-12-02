import { isIP } from "node:net";
import { NextResponse } from "next/server";

export function isBridgeV2Enabled(): boolean {
  const flag = process.env.BRIDGE_V2_ENABLED?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production" || process.env.QA_MODE === "1";
}

export function bridgeDisabledResponse() {
  return NextResponse.json(
    { error: "Bridge v2 is not enabled" },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}

export function resolveBridgeDownloadUrl(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env.BRIDGE_DOWNLOAD_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || !parsed.hostname) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isBridgeDownloadAvailable(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveBridgeDownloadUrl(env) !== null;
}

export function extractBridgeClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (fwd && isIP(fwd)) return fwd;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;
  return "unknown";
}
