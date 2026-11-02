import type { Metadata } from "next";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { createAiChatStore } from "@indisoftpro/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { AssistantScreen } from "@/modules/ai/assistant-screen";

export const metadata: Metadata = { title: "Assistant — Indisoftpro" };

export default async function AssistantPage() {
  const header = (
    <SceneHeader
      description="Ask about your own books. Every number comes from a report, and drafts are never posted for you."
      icon={
        <SparklesIcon
          aria-hidden="true"
          className="size-5 text-ai"
          weight="fill"
        />
      }
      title="Assistant"
    />
  );
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 p-6">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const history = await createAiChatStore().list(
    reportScope(resolution.tenant, thisFy()),
  );
  return (
    <main className="flex flex-col gap-6 p-6">
      {header}
      <AssistantScreen
        canWrite={resolution.tenant.role !== "viewer"}
        chat={null}
        history={history.map((item) => ({
          id: item.id,
          title: item.title,
          updatedAt: item.updatedAt,
        }))}
        messages={[]}
      />
    </main>
  );
}
