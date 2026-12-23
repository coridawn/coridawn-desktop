import { NextResponse } from "next/server";
import {
  parseWhatsAppWebhookPayload,
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
} from "@coridawn/connectors/whatsapp";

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
 * Verifies `x-hub-signature-256` against `WHATSAPP_APP_SECRET` and produces
 * draft-only envelopes for `ai_staged_changes` (never auto-posting).
 */
export async function POST(req: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json(
      { error: "WHATSAPP_APP_SECRET is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  if (!verifyMetaWebhookSignature(rawBody, signature, appSecret)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const drafts = parseWhatsAppWebhookPayload(parsedBody);

  // NOTE: DB persistence into `connector_webhook_event` / `ai_staged_changes`
  // is requested via docs/lane-requests/lane-e-connectors.md (Coordinator owns migrations).
  return NextResponse.json(
    {
      accepted: true,
      stagedCount: drafts.length,
      requiresApproval: true,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
