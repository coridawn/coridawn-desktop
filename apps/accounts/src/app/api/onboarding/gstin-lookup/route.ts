import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@coridawn/auth";
import { validateGstin } from "@coridawn/tax";
import { lookupPublicGstinForOnboarding } from "@coridawn/services/gst";

export const dynamic = "force-dynamic";

const GSTIN_STRICT_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export type GstinDegradedCode =
  | "INVALID_FORMAT"
  | "INVALID_CHECKSUM"
  | "NOT_FOUND"
  | "CANCELLED_GSTIN"
  | "RATE_LIMITED"
  | "UNAVAILABLE"
  | null;

export async function GET(req: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const rawGstin = (url.searchParams.get("gstin") ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

  if (!GSTIN_STRICT_RE.test(rawGstin)) {
    return NextResponse.json(
      {
        valid: false,
        gstin: rawGstin,
        degradedCode: "INVALID_FORMAT" satisfies GstinDegradedCode,
        error: "Enter a valid 15-character GSTIN (e.g. 27AABCU9603R1ZM).",
      },
      { status: 422 },
    );
  }

  const check = validateGstin(rawGstin);
  if (!check.valid) {
    return NextResponse.json(
      {
        valid: false,
        gstin: rawGstin,
        degradedCode: "INVALID_CHECKSUM" satisfies GstinDegradedCode,
        error: check.reason ?? "GSTIN Mod-36 checksum failed.",
      },
      { status: 422 },
    );
  }

  try {
    const result = await lookupPublicGstinForOnboarding(rawGstin);
    const statusLower = (result.status ?? "").toLowerCase();
    const isCancelled =
      result.isInactive ||
      statusLower.includes("cancel") ||
      statusLower.includes("suspend");

    let degradedCode: GstinDegradedCode = null;
    if (!result.valid) {
      degradedCode = "NOT_FOUND";
    } else if (isCancelled) {
      degradedCode = "CANCELLED_GSTIN";
    } else if (result.requiresManualEntry) {
      degradedCode = "UNAVAILABLE";
    }

    return NextResponse.json({
      valid: result.valid,
      gstin: result.gstin,
      legalName: result.displayLegalName || result.legalName,
      tradeName: result.displayTradeName || result.tradeName,
      status: result.status,
      registrationType: result.registrationType ?? "regular",
      constitutionOfBusiness:
        result.canonicalConstitution ?? result.constitution ?? null,
      canonicalConstitution: result.canonicalConstitution ?? null,
      stateCode: result.stateCode,
      stateName: result.stateName,
      address: result.address,
      addressLine1: result.addressLine1 ?? null,
      addressLine2: result.addressLine2 ?? null,
      city: result.city ?? null,
      pincode: result.pincode ?? null,
      suggestedHandle: result.suggestedHandle ?? null,
      suggestedInvoicePrefix: result.suggestedInvoicePrefix ?? null,
      natureOfBusiness: result.natureOfBusiness ?? [],
      einvoiceEnabled: Boolean(result.einvoiceEnabled),
      suggestMultiGodown: Boolean(result.suggestMultiGodown),
      cached: result.cached,
      provider: result.provider,
      source: result.source ?? null,
      degradedCode,
      message: isCancelled
        ? `GSTIN status is "${result.status}". You can still continue and review details manually.`
        : result.providerNotice ?? null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "GSTIN lookup error";
    const isRateLimited = /429|rate|limit|quota/i.test(msg);
    return NextResponse.json({
      valid: true,
      gstin: rawGstin,
      legalName: null,
      tradeName: null,
      status: "Format Verified",
      registrationType: "regular",
      constitutionOfBusiness: null,
      canonicalConstitution: null,
      stateCode: check.stateCode ?? null,
      stateName: check.stateName ?? null,
      address: null,
      city: null,
      pincode: null,
      suggestedHandle: null,
      degradedCode: (isRateLimited
        ? "RATE_LIMITED"
        : "UNAVAILABLE") satisfies GstinDegradedCode,
      message: isRateLimited
        ? "GST portal lookup is busy right now — enter your business name manually to continue."
        : "Live GST lookup timed out — GSTIN format verified, enter your business name below.",
    });
  }
}
