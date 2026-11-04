import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { BellIcon, ClockIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { NotificationsScreen } from "@/modules/automation/notifications-screen";
import { resolveTenant } from "@/lib/tenant-context";
import { getAutomationOverviewAction } from "../automation/actions";

export const metadata = {
  title: "Notices — Indisoftpro",
} satisfies Metadata;

export default async function NotificationsPage() {
  const header = (
    <SceneHeader
      description="Updates on entries, imports, and automated reminders in your books."
      icon={<BellIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Notices"
      actions={
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            render={<Link href="/automation" />}
          >
            <ClockIcon aria-hidden="true" className="size-3.5" />
            Automation
          </Button>
          <Button variant="ghost" size="sm" render={<Link href="/activity" />}>
            Activity
          </Button>
        </div>
      }
    />
  );

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getAutomationOverviewAction();
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={BellIcon}
          title="Notices could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <NotificationsScreen
        canWrite={result.data.canWrite}
        notifications={result.data.notifications}
        unread={result.data.unread}
      />
    </main>
  );
}
