"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  ArrowRightIcon,
  RefreshCwIcon,
  AlertTriangleIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { VoucherEntryForm } from "@/components/vouchers/voucher-entry-form";
import { reverseVoucherAction, amendVoucherAction } from "../actions";

interface VoucherDetailClientProps {
  voucher: any;
  lines: any[];
  stockLines: any[];
  billAllocations: any[];
  accounts: any[];
  stockItems: any[];
  godowns: any[];
}

export function VoucherDetailClient({
  voucher,
  lines,
  stockLines,
  billAllocations,
  accounts,
  stockItems,
  godowns,
}: VoucherDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [isAmending, setIsAmending] = useState(false);
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [reversalNarration, setReversalNarration] = useState(
    `Reversal of voucher ${voucher.voucherNumber}`,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleReverse = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await reverseVoucherAction(voucher.id, reversalNarration);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setReverseModalOpen(false);
      router.refresh();
    });
  };

  if (isAmending) {
    return (
      <main className="flex-1 flex flex-col">
        <div className="bg-blue-500/10 border-b border-blue-500/20 px-6 py-2.5 text-xs text-blue-800 dark:text-blue-300 flex items-center justify-between">
          <span>
            Amending Voucher <strong>{voucher.voucherNumber}</strong>.
            Submitting will atomically reverse this original entry and post the
            amended entry.
          </span>
          <button
            type="button"
            onClick={() => setIsAmending(false)}
            className="underline font-medium hover:text-foreground"
          >
            Cancel Amendment
          </button>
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

  let badgeColor = "bg-muted text-muted-foreground";
  if (voucher.status === "posted")
    badgeColor =
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
  if (voucher.status === "reversed")
    badgeColor = "bg-destructive/10 text-destructive border-destructive/20";
  if (voucher.status === "amended")
    badgeColor =
      "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20";

  return (
    <main className="p-6 max-w-5xl mx-auto w-full space-y-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <Link
          href="/vouchers"
          className="hover:underline flex items-center gap-1"
        >
          ← Back to Day Book & Vouchers
        </Link>
        <span className="font-mono">ID: {voucher.id}</span>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-xs text-destructive flex items-center gap-2">
          <AlertTriangleIcon className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Voucher Header Card */}
      <div className="rounded-xl border bg-card p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight font-mono text-foreground">
                {voucher.voucherNumber}
              </h1>
              <Badge variant="outline" className={`capitalize ${badgeColor}`}>
                {voucher.status}
              </Badge>
              {voucher.isOptional && (
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-700 border-amber-500/20"
                >
                  Optional
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground capitalize">
              {voucher.voucherType.replace(/_/g, " ")} Voucher • Date:{" "}
              <strong className="text-foreground font-mono">
                {voucher.date}
              </strong>
            </p>
          </div>

          <div className="text-right">
            <span className="text-xs text-muted-foreground block">
              Total Amount
            </span>
            <span className="text-2xl font-extrabold font-mono text-foreground">
              ₹{voucher.totalAmount}
            </span>
          </div>
        </div>

        {voucher.referenceNo && (
          <div className="text-xs text-muted-foreground border-t pt-3">
            Reference / Bill No:{" "}
            <strong className="text-foreground">{voucher.referenceNo}</strong>
          </div>
        )}

        {voucher.narration && (
          <div className="text-xs text-muted-foreground border-t pt-3">
            Narration:{" "}
            <span className="text-foreground italic">{voucher.narration}</span>
          </div>
        )}

        {/* Action Controls for Posted Vouchers */}
        {voucher.status === "posted" && (
          <div className="flex items-center justify-end gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReverseModalOpen(true)}
              className="text-destructive hover:bg-destructive/10 border-destructive/30"
            >
              Reverse Voucher
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsAmending(true)}
              className="gap-1.5"
            >
              <RefreshCwIcon className="size-3.5" />
              <span>Amend Voucher</span>
            </Button>
          </div>
        )}
      </div>

      {/* Accounting Lines Table */}
      <div className="rounded-xl border bg-card overflow-hidden shadow-xs">
        <div className="p-4 bg-muted/40 border-b">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Ledger Postings & Bill Allocations
          </h3>
        </div>

        <table className="w-full text-xs border-collapse">
          <thead className="bg-muted/20 border-b text-muted-foreground text-left">
            <tr>
              <th className="py-2.5 px-4 font-medium w-16">Dr / Cr</th>
              <th className="py-2.5 px-4 font-medium">Ledger Account</th>
              <th className="py-2.5 px-4 font-medium w-36 text-right">
                Debit (₹)
              </th>
              <th className="py-2.5 px-4 font-medium w-36 text-right">
                Credit (₹)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.map((line) => {
              const lineBills = billAllocations.filter(
                (b) => b.voucherLineId === line.id,
              );
              const isDebit = Number(line.debit) > 0;
              return (
                <React.Fragment key={line.id}>
                  <tr className="hover:bg-muted/30">
                    <td className="py-3 px-4 font-mono font-bold">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] ${
                          isDebit
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-blue-500/10 text-blue-700 dark:text-blue-400"
                        }`}
                      >
                        {isDebit ? "Dr" : "Cr"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-foreground">
                        {line.ledgerName || line.accountId}
                      </div>
                      {line.narration && (
                        <div className="text-[11px] text-muted-foreground italic mt-0.5">
                          {line.narration}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium">
                      {isDebit ? `₹${line.debit}` : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium">
                      {!isDebit ? `₹${line.credit}` : "—"}
                    </td>
                  </tr>

                  {/* Render Nested Bill Allocations if present */}
                  {lineBills.length > 0 && (
                    <tr className="bg-muted/10 text-[11px]">
                      <td></td>
                      <td colSpan={3} className="py-2 px-4 space-y-1">
                        <div className="text-muted-foreground font-medium uppercase tracking-wider text-[10px]">
                          Bill Allocations:
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {lineBills.map((b) => (
                            <div
                              key={b.id}
                              className="rounded border bg-background/80 p-1.5"
                            >
                              <span className="font-semibold capitalize text-foreground mr-1">
                                {b.billType.replace(/_/g, " ")}:
                              </span>
                              <span className="font-mono">{b.billName}</span>
                              <span className="float-right font-mono font-bold text-foreground">
                                ₹{b.amount}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Inventory Stock Lines (if present) */}
      {stockLines.length > 0 && (
        <div className="rounded-xl border bg-card overflow-hidden shadow-xs">
          <div className="p-4 bg-muted/40 border-b">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Inventory & Godown Movements
            </h3>
          </div>

          <table className="w-full text-xs border-collapse">
            <thead className="bg-muted/20 border-b text-muted-foreground text-left">
              <tr>
                <th className="py-2.5 px-4 font-medium">Item Name</th>
                <th className="py-2.5 px-4 font-medium">Godown</th>
                <th className="py-2.5 px-4 font-medium">Batch / Serial</th>
                <th className="py-2.5 px-4 font-medium text-right">Quantity</th>
                <th className="py-2.5 px-4 font-medium text-right">Rate (₹)</th>
                <th className="py-2.5 px-4 font-medium text-right">
                  Amount (₹)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {stockLines.map((s) => (
                <tr key={s.id} className="hover:bg-muted/30">
                  <td className="py-2.5 px-4 font-medium text-foreground">
                    {s.stockItemName}
                  </td>
                  <td className="py-2.5 px-4 text-muted-foreground">
                    {s.godownName || "Main Location"}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-muted-foreground">
                    {s.batchName || s.serialNumber || "—"}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {s.quantity} {s.unitSymbol || "Nos"}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    ₹{s.rate}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-foreground">
                    ₹{s.amount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Reversal Confirmation Modal */}
      <Dialog open={reverseModalOpen} onOpenChange={setReverseModalOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reverse Voucher {voucher.voucherNumber}?</DialogTitle>
          </DialogHeader>

          <div className="p-6 pt-2 space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Reversing this voucher will post an offsetting Journal entry that
              swaps all debits and credits, completely restoring the original
              ledger balances.
            </p>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Reversal Reason / Narration
              </label>
              <Input
                value={reversalNarration}
                onChange={(e) => setReversalNarration(e.target.value)}
                placeholder="Reason for cancellation..."
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReverseModalOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleReverse}
              disabled={isPending}
            >
              {isPending ? "Reversing..." : "Confirm Reversal"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </main>
  );
}
