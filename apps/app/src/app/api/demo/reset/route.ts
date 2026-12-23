import { NextResponse } from "next/server";
import { runHourlyDemoReset } from "@/features/demo";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const rawBody = await req.text();
  const result = await runHourlyDemoReset(
    {
      signatureHeader: req.headers.get("upstash-signature"),
      rawBody,
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY ?? null,
    },
    async (companyIds) => companyIds.length,
  );
  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
