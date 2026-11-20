import type { Metadata } from "next";
import { VouchersListView } from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Payments received — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    groupId?: string;
    subgroups?: string;
  }>;
}

export default async function SalesPaymentsReceivedPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  return (
    <VouchersListView
      detailBasePath="/sales/payments-received"
      lockedVoucherType="receipt"
      navId="sales.receipts"
      searchParams={params}
    />
  );
}
