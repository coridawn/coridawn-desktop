import { createChatApprovalsPostHandler } from "@/features/integrations/chat-approvals-webhook";

export const dynamic = "force-dynamic";

/**
 * Signed Maker-Checker approval callback receiver for Slack/Teams/Telegram/Discord (P9-05).
 */
export const POST = createChatApprovalsPostHandler();
