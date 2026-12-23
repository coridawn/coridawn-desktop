import { NextResponse } from "next/server";
import { verifyMetaWebhookChallenge } from "@coridawn/connectors/meta";
import { createMetaCommerceWebhookPostHandler } from "@/features/integrations/meta-commerce-webhook";
import { createDrizzleMetaCommerceWebhookAdapter } from "@/features/integrations/webhook-storage-adapters";

export const dynamic = "force-dynamic";

/**
 * Meta Commerce (Facebook/Instagram Shop & Messenger) webhook verification (P9-04).
 * Env vars required: `META_COMMERCE_WEBHOOK_VERIFY_TOKEN` (never log values).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const result = verifyMetaWebhookChallenge({
    mode: searchParams.get("hub.mode"),
    verifyToken: searchParams.get("hub.verify_token"),
    challenge: searchParams.get("hub.challenge"),
    expectedVerifyToken: process.env.META_COMMERCE_WEBHOOK_VERIFY_TOKEN,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return new NextResponse(result.challenge, {
    status: 200,
    headers: {
      "Content-Type": "text/plain",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Meta Commerce inbound order webhook receiver (P9-04).
 */
export const POST = createMetaCommerceWebhookPostHandler(
  createDrizzleMetaCommerceWebhookAdapter(),
);
