import { NextResponse } from "next/server";
import { verifyMetaWebhookChallenge } from "@coridawn/connectors/whatsapp";
import { createWhatsAppWebhookPostHandler } from "@/features/integrations/whatsapp-webhook";
import { createDrizzleWhatsAppWebhookAdapter } from "@/features/integrations/webhook-storage-adapters";

export const dynamic = "force-dynamic";

/**
 * Meta WhatsApp Business Cloud API webhook verification handshake (P9-03).
 * Env vars required: `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (never log values).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const result = verifyMetaWebhookChallenge({
    mode: searchParams.get("hub.mode"),
    verifyToken: searchParams.get("hub.verify_token"),
    challenge: searchParams.get("hub.challenge"),
    expectedVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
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
 * Meta WhatsApp Business Cloud API inbound event receiver (P9-03).
 */
export const POST = createWhatsAppWebhookPostHandler(
  createDrizzleWhatsAppWebhookAdapter(),
);
