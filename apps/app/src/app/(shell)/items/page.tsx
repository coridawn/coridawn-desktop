import type { Metadata } from "next";
import { PackageIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { ItemsScreen } from "@/modules/stock/items-screen";
import { getMastersAction } from "./actions";

export const metadata: Metadata = { title: "Items & services — Indisoftpro" };

export default async function ItemsPage() {
  const resolution = await resolveTenant();

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Goods and services you buy and sell, with their units, groups and godowns."
          icon={
            <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title="Items & services"
        />
        <TenantBlocked block={resolution.block} />
      </main>
    );
  }

  const result = await getMastersAction();
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Goods and services you buy and sell, with their units, groups and godowns."
          icon={
            <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title="Items & services"
        />
        <EmptyState
          icon={PackageIcon}
          title="Items could not be read"
          description={result.error}
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <ItemsScreen
        bundle={result.data}
        canWrite={resolution.tenant.role !== "viewer"}
      />
    </main>
  );
}
