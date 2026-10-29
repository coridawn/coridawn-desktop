import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getVoucherByIdAction,
  getAccountsForVoucherAction,
  getInventoryMastersAction,
} from "../actions";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { VoucherEntryForm } from "@/components/vouchers/voucher-entry-form";
import { VoucherDetailClient } from "./voucher-detail-client";

export const metadata: Metadata = {
  title: "Voucher Details — Indisoftpro",
};

interface VoucherPageProps {
  params: Promise<{ id: string }>;
}

export default async function VoucherDetailPage({ params }: VoucherPageProps) {
  const { id } = await params;
  const [res, accRes, invRes] = await Promise.all([
    getVoucherByIdAction(id),
    getAccountsForVoucherAction(),
    getInventoryMastersAction(),
  ]);

  if (!res.ok) {
    notFound();
  }

  const { voucher, lines, stockLines, billAllocations } = res.data;
  const accounts = accRes.ok ? accRes.data : [];
  const stockItems = invRes.ok ? invRes.data.stockItems : [];
  const godowns = invRes.ok ? invRes.data.godowns : [];

  // If voucher is a draft, render the entry form in draft editing mode
  if (voucher.status === "draft") {
    return (
      <main className="flex-1 flex flex-col">
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between">
          <span>
            Editing Draft Voucher. Make changes and click Post to commit to
            ledger.
          </span>
          <Link href="/vouchers" className="underline font-medium">
            Back to Day Book
          </Link>
        </div>
        <VoucherEntryForm
          initialVoucher={{ voucher, lines, stockLines, billAllocations }}
          accounts={accounts}
          stockItems={stockItems}
          godowns={godowns}
        />
      </main>
    );
  }

  // If voucher is posted, reversed, or amended, render the detailed view with reverse/amend actions
  return (
    <VoucherDetailClient
      voucher={voucher}
      lines={lines}
      stockLines={stockLines}
      billAllocations={billAllocations}
      accounts={accounts}
      stockItems={stockItems}
      godowns={godowns}
    />
  );
}
