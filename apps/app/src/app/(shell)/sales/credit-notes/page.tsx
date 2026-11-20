import type { Metadata } from "next";
import { VouchersListView } from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Credit notes — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    groupId?: string;
    subgroups?: string;
  }>;
}

export default async function SalesCreditNotesPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  return (
    <VouchersListView
      detailBasePath="/sales/credit-notes"
      lockedVoucherType="credit_note"
      navId="sales.credit-notes"
      searchParams={params}
    />
  );
}
