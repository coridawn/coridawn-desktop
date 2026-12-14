import type { Metadata } from "next";
import { WarehouseIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { getBatchExpiryViewAction } from "@/app/(shell)/stock/actions";
import { resolveTenant } from "@/lib/tenant-context";
import { MastersWorkspace } from "@/modules/stock/masters-workspace";

export const metadata: Metadata = { title: "Batch & expiry — Coridawn" };

export default async function InventoryBatchesPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Batch & expiry tracking"
          description="Active lot balances and expiry status."
          icon={
            <WarehouseIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }
  const res = await getBatchExpiryViewAction();
  if (!res.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <EmptyState
          icon={WarehouseIcon}
          title="Batch stock could not be read"
          description={res.error}
        />
      </main>
    );
  }
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <MastersWorkspace
        activeTab="batches"
        canWrite={resolution.tenant.role !== "viewer"}
        companyStateCode={resolution.tenant.stateCode}
        batches={res.data.rows}
        asOf={res.data.asOf}
      />
    </main>
  );
}
