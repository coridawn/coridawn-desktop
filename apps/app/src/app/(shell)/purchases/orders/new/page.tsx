import type { Metadata } from "next";
import { SceneHeader } from "@/components/shell/scene-header";
import { FileTextIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { getProcurementMastersAction } from "../../actions";
import { PurchaseOrderEditor } from "@/modules/procurement/purchase-order-editor";

export const metadata: Metadata = {
  title: "New purchase order — Indisoftpro",
};

export default async function NewPurchaseOrderPage() {
  const res = await getProcurementMastersAction();
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        title="New purchase order"
        description="Issue a formal purchase order with expected delivery date, GST rates, and approval workflow."
        icon={
          <FileTextIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      {res.ok ? (
        <PurchaseOrderEditor masters={res.data} />
      ) : (
        <EmptyState
          icon={FileTextIcon}
          title="Could not load procurement masters"
          description={res.error}
        />
      )}
    </main>
  );
}
