import type { Metadata } from "next";
import { WarehouseIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { StockScreen } from "@/modules/stock/stock-screen";
import { getStockViewAction } from "./actions";

export const metadata: Metadata = {
  title: "Stock — Coridawn",
};

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ split?: string; tab?: string; excluded?: string }>;
}) {
  const { split, excluded } = await searchParams;
  const splitByGodown = split === "1";
  const includeExcludedGodowns = excluded === "1";
  const header = (
    <SceneHeader
      description="What you hold in each godown, what it is worth, and whether stock accounts agree."
      icon={
        <WarehouseIcon aria-hidden="true" className="size-5 text-chart-1" />
      }
      title="Stock"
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

  const result = await getStockViewAction(
    splitByGodown,
    includeExcludedGodowns,
  );
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyScene
          description={result.error}
          icon={WarehouseIcon}
          title="Stock could not be read"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      {header}
      <StockScreen
        canWrite={resolution.tenant.role !== "viewer"}
        splitByGodown={splitByGodown}
        includeExcludedGodowns={includeExcludedGodowns}
        view={result.data}
      />
    </main>
  );
}
