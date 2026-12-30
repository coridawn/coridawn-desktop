import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { decimalStringSchema } from "../types";

export type ChatPlatform = "slack" | "teams" | "telegram" | "discord";

export const approvalCardInputSchema = z.object({
  approvalId: z.string().min(1),
  companyName: z.string().min(1),
  documentType: z.string().min(1),
  documentNumber: z.string().min(1),
  partyName: z.string().min(1),
  amount: decimalStringSchema,
  currency: z.string().default("INR"),
  requestedBy: z.string().min(1),
  summary: z.string().min(1),
  reviewUrl: z.string().url(),
});

export type ApprovalCardInput = z.input<typeof approvalCardInputSchema>;

/**
 * Builds platform-native Maker-Checker 1-click approval card payloads for
 * Slack, Microsoft Teams, Telegram, and Discord.
 */
export function buildChatApprovalCard(
  platform: ChatPlatform,
  rawInput: ApprovalCardInput,
): Record<string, unknown> {
  const input = approvalCardInputSchema.parse(rawInput);
  const title = `Approval Needed: ${input.documentType} ${input.documentNumber}`;
  const headline = `${input.currency} ${input.amount} — ${input.partyName} (${input.companyName})`;
  const approveId = `approve:${input.approvalId}`;
  const rejectId = `reject:${input.approvalId}`;

  if (platform === "slack") {
    return {
      blocks: [
        { type: "header", text: { type: "plain_text", text: title } },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*${headline}*\n${input.summary}\nRequested by: ${input.requestedBy}`,
          },
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: { type: "plain_text", text: "Approve" },
              style: "primary",
              action_id: approveId,
              value: input.approvalId,
            },
            {
              type: "button",
              text: { type: "plain_text", text: "Reject" },
              style: "danger",
              action_id: rejectId,
              value: input.approvalId,
            },
            {
              type: "button",
              text: { type: "plain_text", text: "Open in Coridawn" },
              url: input.reviewUrl,
            },
          ],
        },
      ],
    };
  }

  if (platform === "teams") {
    return {
      type: "AdaptiveCard",
      version: "1.5",
      body: [
        { type: "TextBlock", text: title, weight: "Bolder", size: "Medium" },
        { type: "TextBlock", text: headline, wrap: true },
        { type: "TextBlock", text: input.summary, wrap: true },
      ],
      actions: [
        {
          type: "Action.Submit",
          title: "Approve",
          data: { action: "approve", approvalId: input.approvalId },
        },
        {
          type: "Action.Submit",
          title: "Reject",
          data: { action: "reject", approvalId: input.approvalId },
        },
        { type: "Action.OpenUrl", title: "Review", url: input.reviewUrl },
      ],
    };
  }

  if (platform === "telegram") {
    return {
      text: `${title}\n${headline}\n${input.summary}`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Approve", callback_data: approveId },
            { text: "Reject", callback_data: rejectId },
          ],
          [{ text: "Open in Coridawn", url: input.reviewUrl }],
        ],
      },
    };
  }

  // Discord
  return {
    embeds: [
      {
        title,
        description: `${headline}\n${input.summary}`,
        fields: [
          { name: "Requested By", value: input.requestedBy, inline: true },
        ],
      },
    ],
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: "Approve", custom_id: approveId },
          { type: 2, style: 4, label: "Reject", custom_id: rejectId },
          { type: 2, style: 5, label: "Review", url: input.reviewUrl },
        ],
      },
    ],
  };
}

/**
 * Verifies Slack v0 HMAC-SHA256 request signatures with replay-window protection.
 */
export function verifySlackActionSignature(input: {
  rawBody: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  signingSecret: string | undefined;
  nowEpochSeconds?: number;
  maxSkewSeconds?: number;
}): boolean {
  if (
    !input.signingSecret ||
    !input.timestampHeader ||
    !input.signatureHeader
  ) {
    return false;
  }
  if (!/^\d+$/.test(input.timestampHeader)) return false;

  const ts = Number.parseInt(input.timestampHeader, 10);
  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const maxSkew = input.maxSkewSeconds ?? 300;
  if (Math.abs(now - ts) > maxSkew) return false;

  const expected =
    "v0=" +
    createHmac("sha256", input.signingSecret)
      .update(`v0:${input.timestampHeader}:${input.rawBody}`)
      .digest("hex");

  const actualBuf = Buffer.from(input.signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Constant-time verifier for Telegram `X-Telegram-Bot-Api-Secret-Token` or
 * shared HMAC callback headers (Teams/Discord proxy).
 */
export function verifySharedSecretToken(
  providedToken: string | null,
  expectedToken: string | undefined,
): boolean {
  if (!providedToken || !expectedToken) return false;
  const a = Buffer.from(providedToken, "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies HMAC-SHA256 callback signatures for Teams/Discord approval relays.
 */
export function verifyGenericCallbackSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || !signatureHeader) return false;
  const normalized = signatureHeader.startsWith("sha256=")
    ? signatureHeader.slice("sha256=".length)
    : signatureHeader;
  if (!/^[0-9a-f]{64}$/i.test(normalized)) return false;

  const expectedHex = createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(normalized.toLowerCase(), "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
