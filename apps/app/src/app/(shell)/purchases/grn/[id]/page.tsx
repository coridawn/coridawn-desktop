import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import { PackageIcon } from "@indisoftpro/ui/components/ui/icons";
import { getGrnAction, getProcurementMastersAction } from "../../actions";
import { GrnEditor } from "@/modules/procurement/grn-editor";

export const metadata: Metadata = {
  title: "Goods Receipt Note — Indisoftpro",
};

export default async function GrnDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [mastersRes, grnRes] = await Promise.all([
    getProcurementMastersAction(),
    getGrnAction(id),
  ]);
  if (!grnRes.ok || !grnRes.data || !mastersRes.ok) {
    notFound();
  }
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        title={`GRN ${grnRes.data.grnNumber}`}
        description={`${grnRes.data.supplierName} · Received ${grnRes.data.grnDate}`}
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      <GrnEditor
        masters={mastersRes.data}
        eligiblePos={[]}
        initialGrn={grnRes.data}
      />
    </main>
  );
}
