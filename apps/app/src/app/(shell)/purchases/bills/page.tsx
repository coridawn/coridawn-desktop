import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Bills — Indisoftpro",
};

export default function PurchaseBillsPage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/purchases/bills"
      lockedVoucherType="purchase"
      navId="purchases.bills"
      searchParams={searchParams}
    />
  );
}
