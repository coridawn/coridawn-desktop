import type { Metadata } from "next";
import Link from "next/link";
import { SettingsIcon } from "@coridawn/ui/components/ui/icons";
import { Button } from "@coridawn/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { SettingsScreen } from "@/modules/gst/settings-screen";
import { getGstSettingsAction } from "../actions";

export const metadata: Metadata = { title: "Tax settings — Coridawn" };

export default async function GstSettingsPage() {
  const header = (
    <SceneHeader
      actions={
        <Button variant="tertiary" size="sm" render={<Link href="/gst" />}>
          Back to summary
        </Button>
      }
      description="Whether this company offers e-invoices and e-way bills, and the thresholds you go by."
      icon={
        <SettingsIcon aria-hidden="true" className="size-4.5 text-chart-1" />
      }
      title="Tax settings"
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

  const result = await getGstSettingsAction();
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={SettingsIcon}
          title="Tax settings could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <SettingsScreen
        canWrite={resolution.tenant.role !== "viewer"}
        settings={result.data}
      />
    </main>
  );
}
