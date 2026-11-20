import type { Metadata } from "next";
import {
  VouchersListView,
  type VouchersListPageSearchParams,
} from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Payments made — Indisoftpro",
};

export default function PurchasePaymentsMadePage({
  searchParams,
}: {
  searchParams: Promise<VouchersListPageSearchParams>;
}) {
  return (
    <VouchersListView
      detailBasePath="/purchases/payments-made"
      lockedVoucherType="payment"
      navId="purchases.payments"
      searchParams={searchParams}
    />
  );
}
