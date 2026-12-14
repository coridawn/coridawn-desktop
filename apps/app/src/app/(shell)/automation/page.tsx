import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import { BellIcon, ZapIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { AutomationScreen } from "@/modules/automation/automation-screen";
import { resolveTenant } from "@/lib/tenant-context";
import { getAccountsForVoucherAction } from "../vouchers/actions";
import { getAutomationOverviewAction } from "./actions";

export const metadata = {
  title: "Automations — Coridawn",
} satisfies Metadata;

export default async function AutomationPage() {
  const header = (
    <SceneHeader
      description="Repeat entries, remind customers about dues, and see what ran and when. Every reminder waits for you."
      icon={<ZapIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Automations"
      actions={
        <div className="flex items-center gap-1">
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href="/notifications" />}
          >
            <BellIcon aria-hidden="true" className="size-3.5" />
            Notices
          </Button>
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href="/activity" />}
          >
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

  const [overview, accounts] = await Promise.all([
    getAutomationOverviewAction(),
    getAccountsForVoucherAction(),
  ]);

  if (!overview.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={overview.error}
          icon={ZapIcon}
          title="Automation could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <AutomationScreen
        accounts={accounts.ok ? accounts.data : []}
        overview={overview.data}
      />
    </main>
  );
}
