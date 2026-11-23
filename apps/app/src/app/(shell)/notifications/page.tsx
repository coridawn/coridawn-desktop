import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { BellIcon, ClockIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { NotificationsScreen } from "@/modules/automation/notifications-screen";
import { companyHref } from "@indisoftpro/config/handles";
import { resolveTenant } from "@/lib/tenant-context";
import {
  getNotificationPreferencesAction,
  getNotificationsFeedAction,
} from "../automation/actions";

export const metadata = {
  title: "Notices — Indisoftpro",
} satisfies Metadata;

export default async function NotificationsPage() {
  const resolution = await resolveTenant();
  const handle = resolution.ok ? resolution.tenant.handle : undefined;

  const header = (
    <SceneHeader
      description="Live approvals, GST deadlines, billing alerts, and ledger notices."
      icon={<BellIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Notices"
      actions={
        <div className="flex items-center gap-1">
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href={companyHref(handle, "/automation")} />}
          >
            <ClockIcon aria-hidden="true" className="size-3.5" />
            Automation
          </Button>
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href={companyHref(handle, "/activity")} />}
          >
            Activity
          </Button>
        </div>
      }
    />
  );

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const [feedResult, prefsResult] = await Promise.all([
    getNotificationsFeedAction({ filter: "all", limit: 100 }),
    getNotificationPreferencesAction(),
  ]);

  if (!feedResult.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={feedResult.error}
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
        canWrite={feedResult.data.canWrite}
        initialItems={feedResult.data.items}
        initialCounts={feedResult.data.counts}
        initialPreferences={prefsResult.ok ? prefsResult.data : []}
      />
    </main>
  );
}
