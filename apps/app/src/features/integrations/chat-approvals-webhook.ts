import { NextResponse } from "next/server";
import {
  verifyGenericCallbackSignature,
  verifySharedSecretToken,
  verifySlackActionSignature,
  type ChatPlatform,
} from "@coridawn/connectors/chat";

export interface ChatApprovalCallbackEvent {
  platform: ChatPlatform;
  rawBody: string;
  receivedAt: string;
}

export interface ChatApprovalCallbackAdapter {
  recordCallback(
    event: ChatApprovalCallbackEvent,
  ): Promise<{ accepted: boolean }>;
}

/**
 * Factory for P9-05 Maker-Checker chat approval callbacks (Slack / Teams / Telegram / Discord).
 */
export function createChatApprovalsPostHandler(
  adapter?: ChatApprovalCallbackAdapter,
) {
  return async function handlePost(req: Request) {
    const platformParam =
      new URL(req.url).searchParams.get("platform") ?? "slack";
    const platform: ChatPlatform =
      platformParam === "teams" ||
      platformParam === "telegram" ||
      platformParam === "discord"
        ? platformParam
        : "slack";

    const rawBody = await req.text();

    let verified: boolean;
    if (platform === "slack") {
      const secret = process.env.SLACK_SIGNING_SECRET;
      if (!secret) {
        return NextResponse.json(
          { error: "SLACK_SIGNING_SECRET is not configured." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      verified = verifySlackActionSignature({
        rawBody,
        timestampHeader: req.headers.get("x-slack-request-timestamp"),
        signatureHeader: req.headers.get("x-slack-signature"),
        signingSecret: secret,
      });
    } else if (platform === "telegram") {
      const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
      if (!secret) {
        return NextResponse.json(
          { error: "TELEGRAM_WEBHOOK_SECRET is not configured." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      verified = verifySharedSecretToken(
        req.headers.get("x-telegram-bot-api-secret-token"),
        secret,
      );
    } else {
      const secret = process.env.CHAT_APPROVAL_HMAC_SECRET;
      if (!secret) {
        return NextResponse.json(
          { error: "CHAT_APPROVAL_HMAC_SECRET is not configured." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      verified = verifyGenericCallbackSignature(
        rawBody,
        req.headers.get("x-coridawn-signature"),
        secret,
      );
    }

    if (!verified) {
      return NextResponse.json(
        { error: "Invalid chat approval callback signature." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (adapter) {
      await adapter.recordCallback({
        platform,
        rawBody,
        receivedAt: new Date().toISOString(),
      });
    }

    return NextResponse.json(
      { accepted: true, platform },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  };
}
