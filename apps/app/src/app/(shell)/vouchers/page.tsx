import type { Metadata } from "next";
import { getVouchersAction } from "./actions";
import {
  EntriesGrid,
  type EntryRow,
} from "@/modules/transactions/entries-grid";

export const metadata: Metadata = {
  title: "Entries — Indisoftpro",
};

interface VouchersPageProps {
  searchParams: Promise<{
    type?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
  }>;
}

export default async function VouchersPage({
  searchParams,
}: VouchersPageProps) {
  const params = await searchParams;
  const res = await getVouchersAction({
    voucherType: params.type,
    status: params.status,
    fromDate: params.fromDate,
    toDate: params.toDate,
    page: 1,
    pageSize: 100,
  });

  if (!res.ok) {
    return (
      <main className="p-6 max-w-7xl mx-auto w-full">
        <EntriesGrid rows={[]} error={res.error} />
      </main>
    );
  }

  const rows: EntryRow[] = res.data.vouchers.map((v) => ({
    id: v.id,
    voucherNumber: v.voucherNumber,
    date: v.date,
    voucherType: v.voucherType,
    partyName: v.partyName,
    narration: v.narration,
    referenceNo: v.referenceNo,
    status: v.status,
    totalAmount: v.totalAmount,
  }));

  return (
    <main className="p-6 max-w-7xl mx-auto w-full">
      <EntriesGrid rows={rows} />
    </main>
  );
}
