import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { createAiChatStore } from "@indisoftpro/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { AssistantScreen } from "@/modules/ai/assistant-screen";

export const metadata: Metadata = { title: "Conversation — Indisoftpro" };

export default async function ChatPage({
  params,
}: {
  params: Promise<{ chatId: string }>;
}) {
  const { chatId } = await params;
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        <SceneHeader
          description="One conversation with the assistant, kept with its sources."
          icon={
            <SparklesIcon
              aria-hidden="true"
              className="size-5 text-ai"
              weight="fill"
            />
          }
          title="Conversation"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const chats = createAiChatStore();
  const scope = reportScope(resolution.tenant, thisFy());
  const [chat, history] = await Promise.all([
    chats.get(scope, chatId),
    chats.list(scope),
  ]);
  if (!chat) notFound();

  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        description="One conversation with the assistant, kept with its sources."
        icon={
          <SparklesIcon
            aria-hidden="true"
            className="size-5 text-ai"
            weight="fill"
          />
        }
        title="Conversation"
      />
      <AssistantScreen
        canWrite={resolution.tenant.role !== "viewer"}
        chat={{
          id: chat.chat.id,
          title: chat.chat.title,
          scope: chat.chat.scope,
        }}
        history={history.map((item) => ({
          id: item.id,
          title: item.title,
          updatedAt: item.updatedAt,
        }))}
        messages={chat.messages.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          envelope: message.envelope,
          traces: message.toolCalls.map((call) => ({
            id: call.id,
            tool: call.tool,
            status: call.status,
            error: call.error,
          })),
        }))}
      />
    </main>
  );
}
