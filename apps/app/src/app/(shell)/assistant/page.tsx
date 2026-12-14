import type { Metadata } from "next";
import { SparklesIcon } from "@coridawn/ui/components/ui/icons";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { createAiChatStore } from "@coridawn/services/ai";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { thisFy } from "@/lib/tenant-gate";
import { AssistantScreen } from "@/modules/ai/assistant-screen";

export const metadata: Metadata = { title: "Coridawn Scout" };

export default async function AssistantPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Real-time accounting insights and automated drafts with full source audit trail."
          icon={<SparklesIcon aria-hidden="true" className="size-5" />}
          title="Coridawn Scout"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const history = await createAiChatStore().list(
    reportScope(resolution.tenant, thisFy()),
  );
  const initialNowMs = Date.now();
  return (
    <main className="flex h-full min-h-0 flex-1 flex-col">
      <AssistantScreen
        canWrite={resolution.tenant.role !== "viewer"}
        chat={null}
        history={history.map((item) => ({
          id: item.id,
          title: item.title,
          updatedAt: item.updatedAt,
        }))}
        initialNowMs={initialNowMs}
        messages={[]}
      />
    </main>
  );
}
