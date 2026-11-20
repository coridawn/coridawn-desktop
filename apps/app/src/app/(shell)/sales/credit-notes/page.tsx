import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Credit notes — Indisoftpro",
};

export default function SalesCreditNotesPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/sales/credit-notes"
      lockedVoucherType="credit_note"
      navId="sales.credit-notes"
      searchParams={searchParams}
    />
  );
}
