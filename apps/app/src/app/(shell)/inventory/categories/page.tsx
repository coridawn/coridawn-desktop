import type { Metadata } from "next";
import { WarehouseIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { getMastersAction } from "@/app/(shell)/items/actions";
import { resolveTenant } from "@/lib/tenant-context";
import { MastersWorkspace } from "@/modules/stock/masters-workspace";

export const metadata: Metadata = { title: "Stock categories — Coridawn" };

export default async function InventoryCategoriesPage() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          title="Stock categories"
          description="Classify products across parallel categories or brands."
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
          title="Stock categories could not be read"
          description={res.error}
        />
      </main>
    );
  }
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <MastersWorkspace
        activeTab="categories"
        canWrite={resolution.tenant.role !== "viewer"}
        companyStateCode={resolution.tenant.stateCode}
        categories={res.data.categories}
      />
    </main>
  );
}
