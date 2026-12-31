import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import {
  getProcurementMastersAction,
  getPurchaseOrderAction,
} from "../../actions";
import { PurchaseOrderEditor } from "@/modules/procurement/purchase-order-editor";

export const metadata: Metadata = {
  title: "Purchase order — Coridawn",
};

export default async function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [mastersRes, poRes] = await Promise.all([
    getProcurementMastersAction(),
    getPurchaseOrderAction(id),
  ]);
  if (!poRes.ok || !mastersRes.ok) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-5">
        <SceneHeader
          title="Purchase order"
          description="View, approve, or receive against this purchase order."
          icon={
            <FileTextIcon aria-hidden="true" className="size-5 text-primary" />
          }
        />
        <EmptyState
          icon={FileTextIcon}
          title="Could not load purchase order"
          description={
            !poRes.ok
              ? poRes.error
              : !mastersRes.ok
                ? mastersRes.error
                : "Please try again."
          }
        />
      </main>
    );
  }
  if (!poRes.data) {
    notFound();
  }
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-5">
      <SceneHeader
        title={`Purchase order ${poRes.data.poNumber}`}
        description={`${poRes.data.supplierName} · Ordered ${poRes.data.poDate}`}
        icon={
          <FileTextIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      <PurchaseOrderEditor masters={mastersRes.data} initialPo={poRes.data} />
    </main>
  );
}
