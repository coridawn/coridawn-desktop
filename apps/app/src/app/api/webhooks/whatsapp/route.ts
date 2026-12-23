import { NextResponse } from "next/server";
import {
  parseWhatsAppWebhookPayload,
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
  type WhatsAppWebhookStorageAdapter,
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
 * Factory allowing the Coordinator to inject DB persistence for
 * `connector_webhook_event` + `ai_staged_changes` in ~10 lines while keeping
 * raw-body HMAC-SHA256 verification and draft-only parsing untouched.
 */
export function createWhatsAppWebhookPostHandler(
  adapter?: WhatsAppWebhookStorageAdapter,
) {
  return async function handlePost(req: Request) {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (!appSecret) {
      return NextResponse.json(
        { error: "WHATSAPP_APP_SECRET is not configured." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Must read exact raw body BEFORE HMAC-SHA256 verification or JSON parsing.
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
    const mediaCount = drafts.filter((d) => Boolean(d.payload.mediaDescriptor)).length;

    if (!adapter) {
      return NextResponse.json(
        {
          accepted: true,
          stagedCount: drafts.length,
          duplicateCount: 0,
          mediaCount,
          requiresApproval: true,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const resolvedDrafts = await Promise.all(
      drafts.map(async (draft) => {
        const phoneId = draft.payload.phoneNumberId;
        if (!phoneId) return draft;
        const companyId = await adapter.resolveCompanyId(phoneId);
        return companyId ? { ...draft, companyId } : draft;
      }),
    );

    const persisted = await adapter.persistDrafts(resolvedDrafts);
    return NextResponse.json(
      {
        accepted: true,
        stagedCount: persisted.stagedCount,
        duplicateCount: persisted.duplicateCount,
        mediaCount,
        requiresApproval: true,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  };
}

/**
 * Meta WhatsApp Business Cloud API inbound event receiver (P9-03).
 * Verifies `x-hub-signature-256` against `WHATSAPP_APP_SECRET` and produces
 * draft-only envelopes for `ai_staged_changes` (never auto-posting).
 */
export const POST = createWhatsAppWebhookPostHandler();
