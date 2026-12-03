import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

export const bridgeQuickFixPatchSchema = z.object({
  groupId: z.string().uuid().optional(),
  parent: z.string().trim().min(1).max(200).optional(),
  gstin: z.string().trim().max(15).optional(),
  stateCode: z.string().trim().max(4).optional(),
  hsnCode: z.string().trim().max(16).optional(),
  clearHsn: z.boolean().optional(),
  gstRate: z.string().trim().max(16).optional(),
  taxability: z.string().trim().max(32).optional(),
  itemType: z.enum(["stock", "service"]).optional(),
  baseUnit: z.string().trim().max(32).optional(),
  altUnit: z.string().trim().max(32).optional(),
  altUnitNumerator: z.string().trim().max(32).optional(),
  altUnitDenominator: z.string().trim().max(32).optional(),
  altConversion: z.string().trim().max(32).optional(),
  openingAlternateQty: z.string().trim().max(32).optional(),
  dropAltUnit: z.boolean().optional(),
  openingQty: z.string().trim().max(32).optional(),
  openingRate: z.string().trim().max(32).optional(),
  openingValue: z.string().trim().max(32).optional(),
  recalcRateFromValue: z.boolean().optional(),
  recalcValueFromQtyRate: z.boolean().optional(),
  useBatchSum: z.boolean().optional(),
  addRoundOff: z.boolean().optional(),
  placeOfSupplyCode: z.string().trim().max(4).optional(),
  autoCreateMaster: z.boolean().optional(),
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function requireBridgeMutationTenant(
  req: Request,
  id: string,
  idLabel = "id",
): Promise<
  | {
      ok: true;
      id: string;
      tenant: { companyId: string; userId: string; role: string };
    }
  | { ok: false; response: NextResponse }
> {
  if (!isBridgeV2Enabled()) {
    return { ok: false, response: bridgeDisabledResponse() };
  }

  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const { tenant } = resolution;
  const authz = authorize(tenant.role, "voucher:post");
  if (!authz.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: authz.reason ?? "Forbidden" },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  if (!UUID_RE.test(id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Invalid ${idLabel}` },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  return { ok: true, id, tenant };
}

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
