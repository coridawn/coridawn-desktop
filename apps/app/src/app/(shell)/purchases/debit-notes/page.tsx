import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Debit notes — Indisoftpro",
};

export default function PurchaseDebitNotesPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/purchases/debit-notes"
      lockedVoucherType="debit_note"
      navId="purchases.debit-notes"
      searchParams={searchParams}
    />
  );
}
