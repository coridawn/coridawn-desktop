import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Invoices — Indisoftpro",
};

export default function SalesInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/sales/invoices"
      lockedVoucherType="sales"
      navId="sales.invoices"
      searchParams={searchParams}
    />
  );
}
