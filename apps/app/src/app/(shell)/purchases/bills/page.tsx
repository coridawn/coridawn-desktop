import type { Metadata } from "next";
import { VouchersListView } from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Bills — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    groupId?: string;
    subgroups?: string;
  }>;
}

export default async function PurchaseBillsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <VouchersListView
      detailBasePath="/purchases/bills"
      lockedVoucherType="purchase"
      navId="purchases.bills"
      searchParams={params}
    />
  );
}
