import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Payments received — Indisoftpro",
};

export default function SalesPaymentsReceivedPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/sales/payments-received"
      lockedVoucherType="receipt"
      navId="sales.receipts"
      searchParams={searchParams}
    />
  );
}
