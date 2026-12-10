import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackageIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { getItemViewAction, getMastersAction } from "../actions";
import { ItemFormClient } from "../item-form-client";
import { ItemDetailView } from "./item-detail-view";

export const metadata: Metadata = { title: "Item — Coridawn" };

export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams?: Promise<{ edit?: string }>;
}) {
  const { itemId } = await params;
  const sParams = searchParams ? await searchParams : {};
  const resolution = await resolveTenant();
  const header = (
    <SceneHeader
      description="Every movement that changed this item, with its running value."
      icon={<PackageIcon aria-hidden="true" className="size-5 text-chart-1" />}
      title="Item"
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

  const result = await getItemViewAction(itemId);
  if (!result.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        {header}
        <EmptyState
          description={result.error}
          icon={PackageIcon}
          title="This item could not be read"
        />
      </main>
    );
  }
  const item = result.data.item;
  if (!item) notFound();

  if (sParams.edit === "true") {
    const mastersRes = await getMastersAction();
    if (mastersRes.ok) {
      return (
        <ItemFormClient
          key={item.id}
          bundle={mastersRes.data}
          item={item}
          openingBalances={result.data.openingBalances}
          isNew={false}
        />
      );
    }
  }

  return (
    <main>
      <ItemDetailView
        item={item}
        levels={result.data.levels}
        movements={result.data.movements}
        batches={result.data.batches}
      />
    </main>
  );
}
