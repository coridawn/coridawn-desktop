import { NextResponse } from "next/server";
import { handleCashfreeWebhookEvent } from "@indisoftpro/services";

export async function POST(req: Request) {
  try {
    const signature = req.headers.get("x-webhook-signature") || "";
    const timestamp = req.headers.get("x-webhook-timestamp") || "";
    const rawBody = await req.text();

    const result = await handleCashfreeWebhookEvent({
      rawBody,
      signature,
      timestamp,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error: "Webhook processing error",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
