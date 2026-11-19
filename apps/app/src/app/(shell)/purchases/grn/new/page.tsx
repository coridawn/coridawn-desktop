import type { Metadata } from "next";
import { SceneHeader } from "@/components/shell/scene-header";
import { PackageIcon } from "@indisoftpro/ui/components/ui/icons";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import {
  getProcurementMastersAction,
  getPurchaseOrderAction,
  listPurchaseOrdersAction,
} from "../../actions";
import { GrnEditor } from "@/modules/procurement/grn-editor";

export const metadata: Metadata = {
  title: "New Goods Receipt Note — Indisoftpro",
};

export default async function NewGrnPage({
  searchParams,
}: {
  searchParams: Promise<{ poId?: string }>;
}) {
  const params = await searchParams;
  const [mastersRes, posRes, poDetailRes] = await Promise.all([
    getProcurementMastersAction(),
    listPurchaseOrdersAction(),
    params.poId ? getPurchaseOrderAction(params.poId) : Promise.resolve(null),
  ]);

  const eligiblePos = (posRes.ok ? posRes.data : []).filter(
    (p) => p.status === "approved" || p.status === "partially_received",
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        title="New Goods Receipt Note (GRN)"
        description="Record incoming quantities, quality rejections, batch/serial tags, and challan references."
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      {mastersRes.ok ? (
        <GrnEditor
          masters={mastersRes.data}
          eligiblePos={eligiblePos}
          initialPo={poDetailRes?.ok ? poDetailRes.data : null}
        />
      ) : (
        <EmptyState
          icon={PackageIcon}
          title="Could not load procurement masters"
          description={mastersRes.error}
        />
      )}
    </main>
  );
}
