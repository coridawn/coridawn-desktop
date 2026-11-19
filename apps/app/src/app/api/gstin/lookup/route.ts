import { NextResponse } from "next/server";
import { z } from "zod";
import { APP_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
import {
  lookupGstin,
  lookupPublicGstinForOnboarding,
  trackVendorGstrCompliance,
} from "@indisoftpro/services/gst";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

const requestSchema = z.object({
  gstin: z.string().trim().min(15).max(15),
  forceRefresh: z.boolean().optional(),
  includeTrack: z.boolean().optional(),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, APP_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok && resolution.block !== "no-company") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid 15-character GSTIN." },
      { status: 400 },
    );
  }

  if (!resolution.ok) {
    try {
      const lookup = await lookupPublicGstinForOnboarding(parsed.data.gstin);
      return NextResponse.json(lookup, { status: lookup.valid ? 200 : 422 });
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error ? error.message : "GSTIN lookup failed.",
        },
        { status: 502 },
      );
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(resolution.tenant, {
    key: "custom",
    from: today,
    to: today,
  });

  try {
    const lookup = await lookupGstin(scope, parsed.data.gstin, {
      forceRefresh: parsed.data.forceRefresh,
    });
    const track =
      lookup.valid && parsed.data.includeTrack
        ? await trackVendorGstrCompliance(scope, lookup.gstin, {
            forceRefresh: parsed.data.forceRefresh,
          }).catch(() => null)
        : null;

    return NextResponse.json(
      { ...lookup, gstrTrack: track },
      { status: lookup.valid ? 200 : 422 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "GSTIN lookup failed.",
      },
      { status: 502 },
    );
  }
}
