import type { Metadata } from "next";
import Link from "next/link";
import { companyHref } from "@coridawn/config/handles";
import { SceneHeader } from "@/components/shell/scene-header";
import { Button } from "@coridawn/ui/components/ui/button";
import { DeliveryBoxIcon, PlusIcon } from "@coridawn/ui/components/ui/icons";
import { resolveTenant } from "@/lib/tenant-context";
import { listGrnsAction } from "../actions";
import { GrnsGrid } from "@/modules/procurement/grns-grid";

export const metadata: Metadata = {
  title: "Goods receipts (GRN) — Coridawn",
};

export default async function GrnsListPage() {
  const [res, tenantRes] = await Promise.all([
    listGrnsAction(),
    resolveTenant(),
  ]);
  const newGrnHref = companyHref(
    tenantRes.ok ? tenantRes.tenant.handle : null,
    "/purchases/grn/new",
  );
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <SceneHeader
        title="Goods receipts (GRN)"
        description="Log inward deliveries, inspect accepted vs rejected quantities, and match supplier bills against receipts."
        icon={
          <DeliveryBoxIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        actions={
          <Button
            size="sm"
            data-primary-cta=""
            render={<Link href={newGrnHref} />}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            New GRN
          </Button>
        }
      />
      <GrnsGrid
        rows={res.ok ? res.data : []}
        error={res.ok ? null : res.error}
      />
    </main>
  );
}
