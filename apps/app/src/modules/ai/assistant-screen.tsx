"use client";

import * as React from "react";
import type { UIMessage } from "ai";
import type { AnswerEnvelope } from "@coridawn/ai";
import { ScoutWorkspace } from "@/components/assistant/indi-workspace";
import type { ScoutMessageMetadata } from "@/components/assistant/indi-message-parts";
import type { ToolTrace } from "./answer-card";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  envelope: AnswerEnvelope | null;
  parts?: unknown[] | null;
  traces: ToolTrace[];
};

export type AssistantChat = {
  id: string;
  title: string;
  scope: "company" | "all";
};

export type AssistantHistory = {
  id: string;
  title: string;
  updatedAt: string;
};

export function AssistantScreen({
  chat,
  messages,
  history,
  initialNowMs,
}: {
  chat: AssistantChat | null;
  messages: AssistantMessage[];
  history: AssistantHistory[];
  canWrite: boolean;
  initialNowMs?: number;
}) {
  const initialUiMessages = React.useMemo<UIMessage<ScoutMessageMetadata>[]>(
    () =>
      messages.map((m) => ({
        id: m.id,
        role: m.role,
        parts:
          Array.isArray(m.parts) && m.parts.length > 0
            ? (m.parts as UIMessage["parts"])
            : [{ type: "text", text: m.envelope?.skeleton || m.content }],
      })),
    [messages],
  );

  const initialHistory = React.useMemo(
    () =>
      history.map((h) => ({
        id: h.id,
        title: h.title,
        scope: "company" as const,
        updatedAt: h.updatedAt,
      })),
    [history],
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-page-bg">
      <ScoutWorkspace
        variant="page"
        initialChatId={chat?.id ?? null}
        initialMessages={initialUiMessages}
        initialHistory={initialHistory}
        initialNowMs={initialNowMs}
      />
    </div>
  );
}
