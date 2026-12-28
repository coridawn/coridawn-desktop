import type { Metadata } from "next";
import Link from "next/link";
import { companyHref } from "@coridawn/config/handles";
import { SceneHeader } from "@/components/shell/scene-header";
import { Button } from "@coridawn/ui/components/ui/button";
import { ClipboardIcon, PlusIcon } from "@coridawn/ui/components/ui/icons";
import { resolveTenant } from "@/lib/tenant-context";
import { listPurchaseOrdersAction } from "../actions";
import { PurchaseOrdersGrid } from "@/modules/procurement/purchase-orders-grid";

export const metadata: Metadata = {
  title: "Purchase orders — Coridawn",
};

export default async function PurchaseOrdersPage() {
  const [res, tenantRes] = await Promise.all([
    listPurchaseOrdersAction(),
    resolveTenant(),
  ]);
  const newOrderHref = companyHref(
    tenantRes.ok ? tenantRes.tenant.handle : null,
    "/purchases/orders/new",
  );
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <SceneHeader
        title="Purchase orders"
        description="Approve supplier orders, track partial receipts, and prevent unapproved billing."
        icon={
          <ClipboardIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        actions={
          <Button
            size="sm"
            data-primary-cta=""
            render={<Link href={newOrderHref} />}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            New purchase order
          </Button>
        }
      />
      <PurchaseOrdersGrid
        rows={res.ok ? res.data : []}
        error={res.ok ? null : res.error}
      />
    </main>
  );
}
