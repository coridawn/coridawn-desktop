"use client";

import * as React from "react";
import type { UIMessage } from "ai";
import type { AnswerEnvelope } from "@indisoftpro/ai";
import { IndiWorkspace } from "@/components/assistant/indi-workspace";
import type { IndiMessageMetadata } from "@/components/assistant/indi-message-parts";
import type { ToolTrace } from "./answer-card";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  envelope: AnswerEnvelope | null;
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
}: {
  chat: AssistantChat | null;
  messages: AssistantMessage[];
  history: AssistantHistory[];
  canWrite: boolean;
}) {
  const initialUiMessages = React.useMemo<UIMessage<IndiMessageMetadata>[]>(
    () =>
      messages.map((m) => ({
        id: m.id,
        role: m.role,
        parts: [{ type: "text", text: m.envelope?.skeleton || m.content }],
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
    <div className="mx-auto flex h-[calc(100vh-4rem)] w-full max-w-5xl flex-col overflow-hidden rounded-frame border border-border bg-frame-bg">
      <IndiWorkspace
        variant="page"
        initialChatId={chat?.id ?? null}
        initialMessages={initialUiMessages}
        initialHistory={initialHistory}
      />
    </div>
  );
}
