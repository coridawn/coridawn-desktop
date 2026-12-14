import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuidLike, stripUuidsFromText } from "@coridawn/ai";
import { SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { createAiChatStore } from "@coridawn/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { AssistantScreen } from "@/modules/ai/assistant-screen";

function sanitizeThreadPageTitle(rawTitle: string | null | undefined): string {
  const scrubbed = stripUuidsFromText(rawTitle ?? "").trim();
  if (!scrubbed || isUuidLike(scrubbed)) return "Coridawn Scout";
  return `${scrubbed} · Coridawn Scout`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ chatId: string }>;
}): Promise<Metadata> {
  try {
    const { chatId } = await params;
    const resolution = await resolveTenant();
    if (!resolution.ok) return { title: "Coridawn Scout" };
    const chat = await createAiChatStore().get(
      reportScope(resolution.tenant, thisFy()),
      chatId,
    );
    return { title: sanitizeThreadPageTitle(chat?.chat.title) };
  } catch {
    return { title: "Coridawn Scout" };
  }
}

export default async function ChatPage({
  params,
}: {
  params: Promise<{ chatId: string }>;
}) {
  const { chatId } = await params;
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="One conversation with Coridawn Scout, kept with its sources."
          icon={<SparklesIcon aria-hidden="true" className="size-5" />}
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

  const initialNowMs = Date.now();
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col">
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
        initialNowMs={initialNowMs}
        messages={chat.messages.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          envelope: message.envelope,
          parts: message.parts,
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
