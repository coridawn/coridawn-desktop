import type { Metadata } from "next";
import { PackageIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { TenantBlocked } from "@/components/patterns/tenant-blocked";
import { SceneHeader } from "@/components/shell/scene-header";
import { resolveTenant } from "@/lib/tenant-context";
import { getMastersAction } from "../actions";
import { ItemFormClient } from "../item-form-client";

export const metadata: Metadata = { title: "New item — Coridawn" };

export default async function NewItemPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    name?: string;
    hsn?: string;
    fresh?: string;
    barcode?: string;
    suggestedCategory?: string;
    suggestedHsn?: string;
    suggestedGst?: string;
    suggestedUnit?: string;
  }>;
}) {
  const resolution = await resolveTenant();

  if (!resolution.ok) {
    return (
      <main className="flex flex-col gap-6 px-6 py-4">
        <SceneHeader
          description="Create a new stock item, service or consumable."
          icon={
            <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title="New item"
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
          description="Create a new stock item, service or consumable."
          icon={
            <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
          }
          title="New item"
        />
        <EmptyState
          icon={PackageIcon}
          title="Masters could not be read"
          description={result.error}
        />
      </main>
    );
  }

  const params = await searchParams;
  const initialType =
    params.type === "service" || params.type === "non-stock"
      ? params.type
      : "stock";

  return (
    <ItemFormClient
      key={
        params.fresh ??
        params.barcode ??
        params.suggestedHsn ??
        params.hsn ??
        "new"
      }
      bundle={result.data}
      initialBarcode={params.barcode}
      initialHsn={params.suggestedHsn ?? params.hsn}
      initialName={params.name}
      initialSuggestedCategory={params.suggestedCategory}
      initialSuggestedGst={params.suggestedGst}
      initialSuggestedUnit={params.suggestedUnit}
      initialType={initialType}
      isNew
    />
  );
}
