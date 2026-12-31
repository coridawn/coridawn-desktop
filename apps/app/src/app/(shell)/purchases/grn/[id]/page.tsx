import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneHeader } from "@/components/shell/scene-header";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { PackageIcon } from "@coridawn/ui/components/ui/icons";
import { getGrnAction, getProcurementMastersAction } from "../../actions";
import { GrnEditor } from "@/modules/procurement/grn-editor";

export const metadata: Metadata = {
  title: "Goods Receipt Note — Coridawn",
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
  if (!grnRes.ok || !mastersRes.ok) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <SceneHeader
          title="Goods Receipt Note"
          description="Inspect received quantities and supplier bill links."
          icon={
            <PackageIcon aria-hidden="true" className="size-5 text-primary" />
          }
        />
        <EmptyState
          icon={PackageIcon}
          title="Could not load goods receipt note"
          description={
            !grnRes.ok
              ? grnRes.error
              : !mastersRes.ok
                ? mastersRes.error
                : "Please try again."
          }
        />
      </main>
    );
  }
  if (!grnRes.data) {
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
