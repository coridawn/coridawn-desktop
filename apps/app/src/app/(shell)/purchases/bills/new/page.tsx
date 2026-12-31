import type { Metadata } from "next";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { SceneHeader } from "@/components/shell/scene-header";
import { getProcurementMastersAction } from "../../actions";
import {
  getFlowAccountsAction,
  getInitialNumberingAction,
} from "@/app/(shell)/vouchers/flow-actions";
import { getTaxRatesAction } from "@/app/(shell)/gst/actions";
import { PurchaseBillEditor } from "@/modules/procurement/purchase-bill-editor";

export const metadata: Metadata = {
  title: "New purchase bill — Coridawn",
};

interface PageProps {
  searchParams: Promise<{
    poId?: string;
    grnId?: string;
    partyId?: string;
  }>;
}

export default async function NewPurchaseBillPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const [mastersRes, accountsRes, taxRatesRes, numberingRes] =
    await Promise.all([
      getProcurementMastersAction(),
      getFlowAccountsAction(),
      getTaxRatesAction(),
      getInitialNumberingAction("purchase"),
    ]);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-5">
      <SceneHeader
        title="New purchase bill"
        description="Record a supplier bill with GSTR-2B invoice matching, ITC eligibility, TDS, and 3-way PO/GRN matching."
        icon={
          <FileTextIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      {mastersRes.ok && accountsRes.ok ? (
        <PurchaseBillEditor
          masters={mastersRes.data}
          accounts={accountsRes.data}
          taxRates={taxRatesRes.ok ? taxRatesRes.data : []}
          initialBillNumber={
            numberingRes.ok ? numberingRes.data.nextNumber : undefined
          }
          initialPoId={params.poId ?? null}
          initialGrnId={params.grnId ?? null}
          initialPartyId={params.partyId ?? null}
        />
      ) : (
        <EmptyState
          icon={FileTextIcon}
          title="Could not load purchase bill masters"
          description={
            !mastersRes.ok
              ? mastersRes.error
              : !accountsRes.ok
                ? accountsRes.error
                : "Please try again."
          }
        />
      )}
    </main>
  );
}
