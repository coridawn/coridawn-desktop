import type { Metadata } from "next";
import Link from "next/link";
import { getVouchersAction } from "./actions";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  PlusIcon,
  FilterIcon,
  ReceiptIcon,
  CalendarIcon,
  ClockIcon,
} from "@indisoftpro/ui/components/ui/icons";

export const metadata: Metadata = {
  title: "Vouchers & Day Book — Indisoftpro",
};

interface VouchersPageProps {
  searchParams: Promise<{
    type?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    page?: string;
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
    page: params.page ? parseInt(params.page, 10) : 1,
  });

  if (!res.ok) {
    return (
      <main className="p-8">
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-6 max-w-lg mx-auto text-center">
          <h3 className="font-semibold text-destructive">
            Unable to Load Vouchers
          </h3>
          <p className="text-xs text-muted-foreground mt-2">{res.error}</p>
        </div>
      </main>
    );
  }

  const { vouchers, totalCount } = res.data;

  return (
    <main className="flex flex-col gap-6 p-6 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Vouchers & Day Book
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Complete sequential accounting ledger register per CGST Rule 46(b)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/vouchers/new">
            <Button size="sm" className="gap-1.5 shadow-xs">
              <PlusIcon className="size-4" />
              <span>Record Voucher (F8 / F9)</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border bg-card/60 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-muted-foreground flex items-center gap-1">
            <FilterIcon className="size-3.5" /> Type:
          </span>
          {[
            "all",
            "sales",
            "purchase",
            "payment",
            "receipt",
            "journal",
            "contra",
          ].map((t) => {
            const isSelected = (params.type || "all") === t;
            return (
              <Link
                key={t}
                href={`/vouchers?type=${t}${params.status ? `&status=${params.status}` : ""}`}
                className={`px-2.5 py-1 rounded capitalize font-medium transition-colors ${
                  isSelected
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted hover:bg-accent text-foreground"
                }`}
              >
                {t}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Status:</span>
          {["all", "posted", "draft", "reversed", "amended"].map((s) => {
            const isSelected = (params.status || "all") === s;
            return (
              <Link
                key={s}
                href={`/vouchers?status=${s}${params.type ? `&type=${params.type}` : ""}`}
                className={`px-2 py-0.5 rounded text-[11px] capitalize font-medium ${
                  isSelected
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Vouchers Table */}
      {vouchers.length === 0 ? (
        <EmptyScene
          icon={ReceiptIcon}
          title="No vouchers recorded"
          description="Record sales, purchases, payments, receipts, contra and journals with gapless numbering."
          action="Record first voucher"
        />
      ) : (
        <div className="rounded-lg border bg-card overflow-hidden shadow-xs">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-muted/50 border-b text-muted-foreground text-left">
              <tr>
                <th className="py-2.5 px-4 font-medium">Voucher Number</th>
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">Narration / Ref</th>
                <th className="py-2.5 px-4 font-medium text-right">
                  Amount (₹)
                </th>
                <th className="py-2.5 px-3 font-medium text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {vouchers.map((v) => {
                let badgeClass = "bg-muted text-muted-foreground";
                if (v.status === "posted")
                  badgeClass =
                    "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
                if (v.status === "draft")
                  badgeClass =
                    "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20";
                if (v.status === "reversed")
                  badgeClass =
                    "bg-destructive/10 text-destructive border-destructive/20";
                if (v.status === "amended")
                  badgeClass =
                    "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20";

                return (
                  <tr
                    key={v.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-foreground">
                      <Link
                        href={`/vouchers/${v.id}`}
                        className="hover:underline"
                      >
                        {v.voucherNumber}
                      </Link>
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground">
                      {v.date}
                    </td>
                    <td className="py-3 px-3 uppercase font-medium text-foreground">
                      {v.voucherType.replace(/_/g, " ")}
                    </td>
                    <td className="py-3 px-3 text-muted-foreground truncate max-w-xs">
                      {v.narration || v.referenceNo || "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-foreground">
                      ₹{v.totalAmount}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <Badge
                        variant="outline"
                        className={`capitalize text-[10px] ${badgeClass}`}
                      >
                        {v.status}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/vouchers/${v.id}`}
                        className="text-primary hover:underline font-medium text-xs"
                      >
                        {v.status === "draft" ? "Edit Draft" : "View"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="p-3 bg-muted/20 border-t flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing {vouchers.length} of {totalCount} voucher(s)
            </span>
            <span>All mutations verified through packages/kernel</span>
          </div>
        </div>
      )}
    </main>
  );
}
