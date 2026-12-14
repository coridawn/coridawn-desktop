import type { Metadata } from "next";
import { WarehouseIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  getGodownStockSummaryAction,
  getMastersAction,
} from "@/app/(shell)/items/actions";
import { resolveTenant } from "@/lib/tenant-context";
import { MastersWorkspace } from "@/modules/stock/masters-workspace";

export const metadata: Metadata = { title: "Godowns — Coridawn" };

export default async function InventoryGodownsPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Godowns & warehouses"
          description="Configure warehouses, GST state codes, and addresses."
          icon={
            <WarehouseIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }
  const [res, summaryRes] = await Promise.all([
    getMastersAction(),
    getGodownStockSummaryAction(),
  ]);
  if (!res.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <EmptyState
          icon={WarehouseIcon}
          title="Godowns could not be read"
          description={res.error}
        />
      </main>
    );
  }
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <MastersWorkspace
        activeTab="godowns"
        canWrite={resolution.tenant.role !== "viewer"}
        companyStateCode={resolution.tenant.stateCode}
        godowns={res.data.godowns}
        directStockByGodown={summaryRes.ok ? summaryRes.data : {}}
      />
    </main>
  );
}
