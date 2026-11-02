"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import type { TimelineEvent } from "@indisoftpro/services/transactions";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  RefreshCwIcon,
  AlertTriangleIcon,
  PrinterIcon,
  ShareIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { VoucherEntryForm } from "@/components/vouchers/voucher-entry-form";
import { VoucherShareDialog } from "@/components/vouchers/voucher-share-dialog";

import {
  TaxDocumentsPanel,
  type TaxDocumentsInitial,
} from "@/modules/transactions/tax-documents-panel";
import {
  reverseVoucherAction,
  type InventoryMasters,
  type VoucherAccountOption,
  type VoucherDetail,
} from "../actions";

interface VoucherDetailClientProps extends VoucherDetail {
  accounts: VoucherAccountOption[];
  stockItems: InventoryMasters["stockItems"];
  godowns: InventoryMasters["godowns"];
  timeline: TimelineEvent[];
  taxDocuments: TaxDocumentsInitial | null;
}

type StatusVariant = "success" | "warning" | "destructive" | "secondary";

function statusVariant(status: string): StatusVariant {
  if (status === "posted") return "success";
  if (status === "draft") return "warning";
  if (status === "reversed") return "destructive";
  return "secondary";
}

/** Audit timestamps arrive as "2026-04-12 09:12:33+05:30"; the clock is chars 11–16. */
function clockOf(at: string): string {
  const clock = at.slice(11, 16);
  return clock.includes(":") ? clock : "";
}

export function VoucherDetailClient({
  voucher,
  lines,
  stockLines,
  billAllocations,
  accounts,
  stockItems,
  godowns,
  timeline,
  taxDocuments,
}: VoucherDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [isAmending, setIsAmending] = useState(false);
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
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
        <div className="border-b px-6 py-2.5 text-xs flex items-center justify-between gap-3">
          <span>
            Amending Voucher <strong>{voucher.voucherNumber}</strong>.
            Submitting will atomically reverse this original entry and post the
            amended entry.
          </span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs font-medium"
            onClick={() => setIsAmending(false)}
          >
            Cancel Amendment
          </Button>
        </div>
        <VoucherEntryForm
          initialVoucher={{ voucher, lines, stockLines, billAllocations }}
          amendingVoucherId={voucher.id}
          accounts={accounts}
          stockItems={stockItems}
          godowns={godowns}
        />
      </main>
    );
  }

  return (
    <main className="p-6 max-w-5xl mx-auto w-full space-y-6 print:max-w-none print:p-0">
      <div className="flex items-center justify-between text-xs text-muted-foreground print:hidden">
        <Link
          href="/vouchers"
          className="hover:underline flex items-center gap-1"
        >
          ← Back to entries
        </Link>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
          >
            <ShareIcon aria-hidden className="mr-1.5 size-3.5" />
            Share
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
          >
            <PrinterIcon aria-hidden className="mr-1.5 size-3.5" />
            Print
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-xs text-destructive flex items-center gap-2 print:hidden">
          <AlertTriangleIcon className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="rounded-xl border bg-card p-6 shadow-xs space-y-4 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {voucher.voucherNumber}
              </h1>
              {voucher.voucherType === "sales" && (
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tax Invoice
                </h2>
              )}
              <Badge
                variant={statusVariant(voucher.status)}
                className="capitalize"
              >
                {voucher.status}
              </Badge>
              {voucher.isOptional && <Badge variant="outline">Optional</Badge>}
            </div>
            <p className="text-xs text-muted-foreground capitalize">
              {voucher.voucherType.replace(/_/g, " ")} voucher • Date:{" "}
              <strong className="text-foreground">
                {formatDate(voucher.date)}
              </strong>
            </p>
          </div>

          <div className="text-right">
            <span className="text-xs text-muted-foreground block">
              Total amount
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-foreground">
              {formatINR(voucher.totalAmount)}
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

        {voucher.status === "posted" && (
          <div className="flex items-center justify-end gap-3 border-t pt-4 print:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReverseModalOpen(true)}
              className="text-destructive"
            >
              Cancel this entry
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsAmending(true)}
              className="gap-1.5"
            >
              <RefreshCwIcon className="size-3.5" />
              <span>Amend</span>
            </Button>
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card overflow-hidden shadow-xs print:shadow-none">
        <div className="p-4 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            Ledger postings
          </h2>
        </div>

        <Table className="text-xs">
          <TableHeader className="text-muted-foreground">
            <TableRow>
              <TableHead className="w-16">Dr / Cr</TableHead>
              <TableHead>Ledger account</TableHead>
              <TableHead className="w-36 text-right">Debit</TableHead>
              <TableHead className="w-36 text-right">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line) => {
              const lineBills = billAllocations.filter(
                (b) => b.voucherLineId === line.id,
              );
              const isDebit = new Decimal(line.debit || "0").gt(0);
              return (
                <React.Fragment key={line.id}>
                  <TableRow>
                    <TableCell className="tabular-nums font-bold">
                      {isDebit ? (
                        <Badge variant="success">Dr</Badge>
                      ) : (
                        <Badge variant="info">Cr</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">
                        {line.ledgerName || line.accountId}
                      </div>
                      {line.narration && (
                        <div className="text-xs text-muted-foreground italic mt-0.5">
                          {line.narration}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {isDebit ? formatINR(line.debit) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {isDebit ? "—" : formatINR(line.credit)}
                    </TableCell>
                  </TableRow>

                  {lineBills.length > 0 && (
                    <TableRow className="bg-muted/10">
                      <TableCell />
                      <TableCell colSpan={3} className="py-2">
                        <div className="text-muted-foreground font-medium uppercase tracking-wider text-xs">
                          Bill allocations
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-1">
                          {lineBills.map((b) => (
                            <div
                              key={b.id}
                              className="rounded border bg-background/80 p-1.5"
                            >
                              <span className="font-semibold capitalize text-foreground mr-1">
                                {(b.billType ?? "new_ref").replace(/_/g, " ")}:
                              </span>
                              <span className="tabular-nums">{b.billName}</span>
                              <span className="float-right tabular-nums font-bold text-foreground">
                                {formatINR(b.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              );
            })}
          </TableBody>
        </Table>
      </section>

      {stockLines.length > 0 && (
        <section className="rounded-xl border bg-card overflow-hidden shadow-xs print:shadow-none">
          <div className="p-4 bg-muted/40 border-b">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Item movements
            </h2>
          </div>

          <Table className="text-xs">
            <TableHeader className="text-muted-foreground">
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Godown</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stockLines.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium text-foreground">
                    {s.stockItemName}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {s.godownName || "Main location"}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {s.quantity} {s.unitSymbol || "Nos"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatINR(s.rate)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-bold text-foreground">
                    {formatINR(s.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      <section className="rounded-xl border bg-card overflow-hidden shadow-xs print:shadow-none">
        <div className="p-4 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
            History
          </h2>
        </div>
        {timeline.length === 0 ? (
          <p className="p-4 text-xs text-muted-foreground">
            Nothing recorded for this entry yet.
          </p>
        ) : (
          <ol className="divide-y">
            {timeline.map((event, index) => (
              <li
                key={`${event.at}-${index}`}
                className="flex flex-wrap items-center gap-3 px-4 py-3 text-xs"
              >
                <span
                  className="size-2 shrink-0 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <span className="font-medium text-foreground">
                  {event.label}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatDate(event.at.slice(0, 10))}
                  {clockOf(event.at) ? ` ${clockOf(event.at)}` : ""}
                </span>
                {event.amount !== null && (
                  <span className="tabular-nums text-muted-foreground">
                    {formatINR(event.amount)}
                  </span>
                )}
                {event.voucherNumber && event.voucherId !== voucher.id && (
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs font-medium"
                    render={<Link href={`/vouchers/${event.voucherId}`} />}
                  >
                    {event.voucherNumber}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {voucher.voucherType === "sales" &&
        voucher.status === "posted" &&
        taxDocuments && (
          <TaxDocumentsPanel voucherId={voucher.id} initial={taxDocuments} />
        )}

      <Dialog open={reverseModalOpen} onOpenChange={setReverseModalOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel voucher {voucher.voucherNumber}?</DialogTitle>
          </DialogHeader>

          <div className="p-6 pt-2 space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              This posts an offsetting entry that swaps every debit and credit
              and restores your balances. The original stays in your books as
              cancelled.
            </p>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Reason
              </label>
              <Input
                value={reversalNarration}
                onChange={(e) => setReversalNarration(e.target.value)}
                placeholder="Why is this entry being cancelled?"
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
              Keep it
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleReverse}
              disabled={isPending}
            >
              {isPending ? "Cancelling…" : "Confirm cancellation"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      <VoucherShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        voucherId={voucher.id}
        voucherNumber={voucher.voucherNumber ?? voucher.id}
        partyName="Customer"
        totalAmount={voucher.totalAmount?.toString() ?? "0"}
        voucherDate={voucher.date}
      />
    </main>
  );
}
