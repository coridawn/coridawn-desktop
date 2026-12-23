import { NextResponse } from "next/server";
import {
  parseMetaCommerceOrderWebhook,
  verifyMetaWebhookSignature,
} from "@coridawn/connectors/meta";

export interface MetaCommerceWebhookStorageAdapter {
  persistOrderDrafts(
    drafts: ReturnType<typeof parseMetaCommerceOrderWebhook>,
  ): Promise<{ stagedCount: number; duplicateCount: number }>;
}

/**
 * Factory for P9-04 Meta Commerce (Facebook/Instagram Shop & Messenger) webhooks.
 */
export function createMetaCommerceWebhookPostHandler(
  adapter?: MetaCommerceWebhookStorageAdapter,
) {
  return async function handlePost(req: Request) {
    const appSecret = process.env.META_COMMERCE_APP_SECRET;
    if (!appSecret) {
      return NextResponse.json(
        { error: "META_COMMERCE_APP_SECRET is not configured." },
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

    const drafts = parseMetaCommerceOrderWebhook(parsedBody);
    if (!adapter) {
      return NextResponse.json(
        {
          accepted: true,
          stagedCount: drafts.length,
          duplicateCount: 0,
          requiresApproval: true,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const persisted = await adapter.persistOrderDrafts(drafts);
    return NextResponse.json(
      {
        accepted: true,
        stagedCount: persisted.stagedCount,
        duplicateCount: persisted.duplicateCount,
        requiresApproval: true,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  };
}
