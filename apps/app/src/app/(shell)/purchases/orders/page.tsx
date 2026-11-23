import type { Metadata } from "next";
import { SceneHeader } from "@/components/shell/scene-header";
import { ClipboardIcon } from "@indisoftpro/ui/components/ui/icons";
import { listPurchaseOrdersAction } from "../actions";
import { PurchaseOrdersGrid } from "@/modules/procurement/purchase-orders-grid";

export const metadata: Metadata = {
  title: "Purchase orders — Indisoftpro",
};

export default async function PurchaseOrdersPage() {
  const res = await listPurchaseOrdersAction();
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <SceneHeader
        title="Purchase orders"
        description="Approve supplier orders, track partial receipts, and prevent unapproved billing."
        icon={
          <ClipboardIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
      />
      <PurchaseOrdersGrid
        rows={res.ok ? res.data : []}
        error={res.ok ? null : res.error}
      />
    </main>
  );
}
