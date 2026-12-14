import type { Metadata } from "next";
import { WarehouseIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { getMastersAction } from "@/app/(shell)/items/actions";
import { resolveTenant } from "@/lib/tenant-context";
import { MastersWorkspace } from "@/modules/stock/masters-workspace";

export const metadata: Metadata = { title: "Units of measure — Coridawn" };

export default async function InventoryUnitsPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Units of measure"
          description="Manage measurement units and GST UQC codes."
          icon={
            <WarehouseIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }
  const res = await getMastersAction();
  if (!res.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <EmptyState
          icon={WarehouseIcon}
          title="Units could not be read"
          description={res.error}
        />
      </main>
    );
  }
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <MastersWorkspace
        activeTab="units"
        canWrite={resolution.tenant.role !== "viewer"}
        companyStateCode={resolution.tenant.stateCode}
        units={res.data.units}
      />
    </main>
  );
}
