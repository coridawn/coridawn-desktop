import type { Metadata } from "next";
import { VouchersListView } from "@/modules/transactions/vouchers-list-view";

export const metadata: Metadata = {
  title: "Debit notes — Indisoftpro",
};

interface PageProps {
  searchParams: Promise<{
    q?: string;
    groupId?: string;
    subgroups?: string;
  }>;
}

export default async function PurchaseDebitNotesPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  return (
    <VouchersListView
      detailBasePath="/purchases/debit-notes"
      lockedVoucherType="debit_note"
      navId="purchases.debit-notes"
      searchParams={params}
    />
  );
}
