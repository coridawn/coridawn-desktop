import type { Metadata } from "next";
import { SceneHeader } from "@/components/shell/scene-header";
import { DeliveryBoxIcon } from "@indisoftpro/ui/components/ui/icons";
import { listGrnsAction } from "../actions";
import { GrnsGrid } from "@/modules/procurement/grns-grid";

export const metadata: Metadata = {
  title: "Goods receipts (GRN) — Indisoftpro",
};

export default async function GrnsListPage() {
  const res = await listGrnsAction();
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <SceneHeader
        title="Goods receipts (GRN)"
        description="Log inward deliveries, inspect accepted vs rejected quantities, and match supplier bills against receipts."
        icon={
          <DeliveryBoxIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
      />
      <GrnsGrid
        rows={res.ok ? res.data : []}
        error={res.ok ? null : res.error}
      />
    </main>
  );
}
