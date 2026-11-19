import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import { FileTextIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  getProcurementMastersAction,
  getPurchaseOrderAction,
} from "../../actions";
import { PurchaseOrderEditor } from "@/modules/procurement/purchase-order-editor";

export const metadata: Metadata = {
  title: "Purchase order — Indisoftpro",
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
  if (!poRes.ok || !poRes.data || !mastersRes.ok) {
    notFound();
  }
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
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
