import type { Metadata } from "next";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import type { IsoDate } from "@coridawn/contracts";

type BillItcEligibility =
  | "eligible"
  | "ineligible_17_5"
  | "capital_goods"
  | "input_services";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { SceneHeader } from "@/components/shell/scene-header";
import VoucherDetailPage, {
  metadata as voucherDetailMetadata,
} from "@/app/(shell)/vouchers/[id]/page";
import { getVoucherByIdAction } from "@/app/(shell)/vouchers/actions";
import { getFlowAccountsAction } from "@/app/(shell)/vouchers/flow-actions";
import { getTaxRatesAction } from "@/app/(shell)/gst/actions";
import { getProcurementMastersAction } from "../../actions";
import { PurchaseBillEditor } from "@/modules/procurement/purchase-bill-editor";

export const metadata: Metadata = {
  ...voucherDetailMetadata,
  title: "Purchase bill — Coridawn",
};

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ mode?: string }>;
}

export default async function PurchaseBillDetailPage({
  params,
  searchParams,
}: PageProps) {
  const sp = (await searchParams) ?? {};
  const mode =
    sp.mode === "edit" || sp.mode === "amend" ? sp.mode : undefined;

  if (!mode) {
    return (
      <VoucherDetailPage
        params={params}
        searchParams={Promise.resolve(sp)}
      />
    );
  }

  const { id } = await params;
  const [voucherRes, mastersRes, accountsRes, taxRatesRes] = await Promise.all([
    getVoucherByIdAction(id),
    getProcurementMastersAction(),
    getFlowAccountsAction(),
    getTaxRatesAction(),
  ]);

  if (!voucherRes.ok || !mastersRes.ok || !accountsRes.ok) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-5">
        <EmptyState
          icon={FileTextIcon}
          title="Could not load purchase bill for editing"
          description={
            !voucherRes.ok
              ? voucherRes.error
              : !mastersRes.ok
                ? mastersRes.error
                : !accountsRes.ok
                  ? accountsRes.error
                  : "Please try again."
          }
        />
      </main>
    );
  }

  const { voucher, lines, stockLines } = voucherRes.data;
  const accounts = accountsRes.data;
  const partyLine =
    lines.find((l) => accounts.find((a) => a.id === l.accountId)?.isParty) ??
    null;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-5">
      <SceneHeader
        title={mode === "amend" ? "Amend purchase bill" : "Edit purchase bill"}
        description="Structured purchase bill editor with ITC eligibility, TDS, and 3-way PO/GRN matching."
        icon={
          <FileTextIcon aria-hidden="true" className="size-5 text-primary" />
        }
      />
      <PurchaseBillEditor
        masters={mastersRes.data}
        accounts={accounts}
        taxRates={taxRatesRes.ok ? taxRatesRes.data : []}
        mode={mode}
        draftVoucherId={mode === "edit" ? voucher.id : undefined}
        originalVoucherId={mode === "amend" ? voucher.id : undefined}
        initialData={{
          billNumber: voucher.voucherNumber,
          supplierAccountId: partyLine?.accountId ?? "",
          supplierInvoiceNumber:
            (voucher as { supplierInvoiceNumber?: string | null })
              .supplierInvoiceNumber ?? voucher.voucherNumber,
          supplierInvoiceDate: voucher.date as IsoDate,
          billDate: voucher.date as IsoDate,
          dueDate: (voucher.dueDate as IsoDate | null) ?? null,
          narration: voucher.narration ?? "",
          lines: stockLines.map((sl, i) => ({
            key: `pb-loaded-${i}-${sl.id}`,
            stockItemId: sl.stockItemId ?? "",
            accountId: sl.accountId ?? "",
            itemName: sl.stockItemName,
            hsnSac: sl.hsnSac ?? "",
            unitSymbol: sl.enteredUnitSymbol ?? sl.unitSymbol ?? "Nos",
            enteredUnitId: sl.enteredUnitId ?? null,
            conversionFactor: sl.conversionFactor ?? "1.000000",
            quantity: sl.enteredQty ?? sl.quantity,
            rate: sl.ratePerEnteredUnit ?? sl.rate,
            discountType:
              sl.discountType === "percent" ||
              sl.discountType === "flat" ||
              sl.discountType === "per_unit" ||
              sl.discountType === "free_qty"
                ? sl.discountType
                : "flat",
            discountValue: sl.discountValue ?? sl.discount ?? "0",
            discount: sl.discount ?? "0.00",
            freeQty: sl.freeQty ?? "0",
            gstRate: sl.gstRate ?? "0.00",
            itcEligibility:
              (sl.itcEligibility as BillItcEligibility | null) ?? "eligible",
            godownId: sl.godownId ?? "",
            batchName: sl.batchName ?? null,
            manufacturingDate: sl.manufacturingDate ?? null,
            expiryDate: sl.expiryDate ?? null,
            costCentreId: sl.costCentreId ?? null,
            profitCentreId: sl.profitCentreId ?? null,
            internalOrderId: sl.internalOrderId ?? null,
            sourceOrderLineId: sl.sourceOrderLineId ?? null,
            sourceGrnLineId: sl.sourceGrnLineId ?? null,
          })),
        }}
      />
    </main>
  );
}
