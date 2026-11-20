import type { Metadata } from "next";
import { VouchersListView } from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Payments made — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    groupId?: string;
    subgroups?: string;
  }>;
}

export default async function PurchasePaymentsMadePage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  return (
    <VouchersListView
      detailBasePath="/purchases/payments-made"
      lockedVoucherType="payment"
      navId="purchases.payments"
      searchParams={params}
    />
  );
}
