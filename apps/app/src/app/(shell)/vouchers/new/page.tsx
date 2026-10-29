import type { Metadata } from "next";
import { VoucherEntryForm } from "@/components/vouchers/voucher-entry-form";
import {
  getAccountsForVoucherAction,
  getInventoryMastersAction,
} from "../actions";

export const metadata: Metadata = {
  title: "New Voucher Entry — Indisoftpro",
};

export default async function NewVoucherPage() {
  const [accRes, invRes] = await Promise.all([
    getAccountsForVoucherAction(),
    getInventoryMastersAction(),
  ]);

  if (!accRes.ok) {
    return (
      <div className="p-8 text-center">
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-6 max-w-md mx-auto">
          <h3 className="font-semibold text-destructive">
            Failed to Load Chart of Accounts
          </h3>
          <p className="text-xs text-muted-foreground mt-2">{accRes.error}</p>
        </div>
      </div>
    );
  }

  const accounts = accRes.data;
  const stockItems = invRes.ok ? invRes.data.stockItems : [];
  const godowns = invRes.ok ? invRes.data.godowns : [];

  return (
    <main className="flex-1 flex flex-col">
      <VoucherEntryForm
        accounts={accounts}
        stockItems={stockItems}
        godowns={godowns}
      />
    </main>
  );
}
