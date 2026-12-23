import { createChatApprovalsPostHandler } from "@/features/integrations/chat-approvals-webhook";
import { createDrizzleChatApprovalsAdapter } from "@/features/integrations/webhook-storage-adapters";

export const dynamic = "force-dynamic";

/**
 * Signed Maker-Checker approval callback receiver for Slack/Teams/Telegram/Discord (P9-05).
 */
export const POST = createChatApprovalsPostHandler(
  createDrizzleChatApprovalsAdapter(),
);
