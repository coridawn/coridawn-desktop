"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import type { InvoiceRow } from "@indisoftpro/services/gst";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  bulkGenerateEInvoicesAction,
  generateEInvoiceAction,
} from "@/app/(shell)/gst/actions";

type Chip = {
  label: string;
  variant: "success" | "warning" | "destructive" | "secondary" | "outline";
};

function chipOf(invoice: InvoiceRow, applicable: boolean): Chip {
  if (!applicable) return { label: "Not required", variant: "secondary" };
  switch (invoice.status) {
    case "generated":
      return { label: "Generated", variant: "success" };
    case "cancelled":
      return { label: "Cancelled", variant: "destructive" };
    case "failed":
      return { label: "Failed", variant: "destructive" };
    default:
      return { label: "Ready", variant: "warning" };
  }
}

export function InvoiceQueue({
  invoices,
  from,
  to,
  applicable,
  canWrite,
}: {
  invoices: InvoiceRow[];
  from: string;
  to: string;
  applicable: boolean;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingRows = invoices.filter(
    (invoice) =>
      invoice.status !== "generated" && invoice.status !== "cancelled",
  );

  function generateOne(invoice: InvoiceRow) {
    setError(null);
    setNotice(null);
    setBusyId(invoice.voucherId);
    startTransition(async () => {
      const result = await generateEInvoiceAction(invoice.voucherId);
      setBusyId(null);
      if (result.ok) {
        setNotice(
          `Invoice ${invoice.voucherNumber} has a mock IRN. It is not filed with the government.`,
        );
        router.refresh();
      } else {
        setError(`${invoice.voucherNumber}: ${result.error}`);
      }
    });
  }

  function generateAll() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await bulkGenerateEInvoicesAction(from, to);
      if (result.ok) {
        const { generated, failed, errors } = result.data;
        setNotice(
          `${generated} invoice${generated === 1 ? "" : "s"} got a mock IRN${
            failed > 0 ? `, ${failed} failed` : ""
          }.`,
        );
        if (errors.length > 0) setError(errors.join(" "));
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {applicable
            ? "The mock provider returns a deterministic IRN. Nothing is sent to the NIC."
            : "E-invoices are switched off for this company. Turn them on in tax settings."}
        </p>
        {canWrite && applicable && pendingRows.length > 0 && (
          <Button
            disabled={pending}
            onClick={generateAll}
            size="sm"
            variant="outline"
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            Generate all ready ({pendingRows.length})
          </Button>
        )}
      </div>

      {notice && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon aria-hidden="true" className="size-4" />
          {notice}
        </p>
      )}
      {error && (
        <p
          className="flex items-start gap-2 text-xs text-destructive"
          role="alert"
        >
          <AlertTriangleIcon aria-hidden="true" className="size-4 shrink-0" />
          {error}
        </p>
      )}

      <section className="rounded-lg border bg-card overflow-hidden">
        <div className="px-4 py-2.5 bg-muted/40 border-b">
          <h2 className="text-xs font-semibold uppercase tracking-wider">
            Sales invoices
          </h2>
        </div>
        {invoices.length === 0 ? (
          <p className="px-4 py-6 text-xs text-muted-foreground">
            No sales invoices were recorded in this period.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>IRN</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => {
                const chip = chipOf(invoice, applicable);
                const done =
                  invoice.status === "generated" ||
                  invoice.status === "cancelled";
                return (
                  <TableRow key={invoice.voucherId}>
                    <TableCell>
                      <Button
                        className="h-auto p-0 tabular-nums text-xs"
                        variant="link"
                        render={
                          <Link href={`/vouchers/${invoice.voucherId}`} />
                        }
                      >
                        {invoice.voucherNumber}
                      </Button>
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatDate(invoice.date)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {invoice.partyName ?? "Walk-in customer"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {formatINR(invoice.grandTotal)}
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1.5">
                        <Badge variant={chip.variant}>{chip.label}</Badge>
                        {(invoice.status === "generated" ||
                          invoice.status === "cancelled") && (
                          <Badge variant="outline">MOCK</Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-40 truncate tabular-nums text-xs text-muted-foreground">
                      {invoice.irn ?? "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {applicable && canWrite && !done && (
                        <Button
                          disabled={pending && busyId === invoice.voucherId}
                          onClick={() => generateOne(invoice)}
                          size="sm"
                          variant="outline"
                        >
                          {invoice.status === "failed" ? "Retry" : "Generate"}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Every IRN here is generated by the mock provider and marked MOCK. Do not
        treat it as filed. Cancelling needs a reason and is done from the
        invoice.
      </p>
    </div>
  );
}
