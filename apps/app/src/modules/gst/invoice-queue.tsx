"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import type { InvoiceRow } from "@indisoftpro/services/gst";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
  gspConnected = false,
}: {
  invoices: InvoiceRow[];
  from: string;
  to: string;
  applicable: boolean;
  canWrite: boolean;
  gspConnected?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const generateOne = useCallback(
    (invoice: InvoiceRow) => {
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
    },
    [router, startTransition],
  );

  const pendingRows = invoices.filter(
    (invoice) =>
      invoice.status !== "generated" && invoice.status !== "cancelled",
  );
  const columns = useMemo<ColumnDef<DataGridFeatures, InvoiceRow, unknown>[]>(
    () => [
      {
        id: "invoice",
        accessorFn: (invoice) => invoice.voucherNumber,
        header: "Invoice",
        cell: ({ row }) => (
          <Button
            className="h-auto p-0 tabular-nums text-xs"
            variant="link"
            render={<Link href={`/vouchers/${row.original.voucherId}`} />}
          >
            {row.original.voucherNumber}
          </Button>
        ),
      },
      {
        id: "date",
        accessorFn: (invoice) => invoice.date,
        header: "Date",
        cell: ({ row }) => (
          <span className="text-xs">{formatDate(row.original.date)}</span>
        ),
      },
      {
        id: "customer",
        accessorFn: (invoice) => invoice.partyName ?? "Walk-in customer",
        header: "Customer",
        cell: ({ row }) => (
          <span className="text-xs">
            {row.original.partyName ?? "Walk-in customer"}
          </span>
        ),
      },
      {
        id: "total",
        accessorFn: (invoice) => invoice.grandTotal,
        header: "Total",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => (
          <span className="text-xs">{formatINR(row.original.grandTotal)}</span>
        ),
      },
      {
        id: "status",
        accessorFn: (invoice) => chipOf(invoice, applicable).label,
        header: "Status",
        cell: ({ row }) => {
          const chip = chipOf(row.original, applicable);
          const done =
            row.original.status === "generated" ||
            row.original.status === "cancelled";
          return (
            <span className="flex items-center gap-1.5">
              <Badge variant={chip.variant}>{chip.label}</Badge>
              {done && <Badge variant="outline">MOCK</Badge>}
            </span>
          );
        },
      },
      {
        id: "irn",
        accessorFn: (invoice) => invoice.irn ?? "",
        header: "IRN",
        cell: ({ row }) => (
          <span className="max-w-40 truncate tabular-nums text-xs text-muted-foreground">
            {row.original.irn ?? "—"}
          </span>
        ),
      },
      {
        id: "action",
        accessorFn: () => "",
        header: "Action",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right",
        },
        cell: ({ row }) => {
          const invoice = row.original;
          const done =
            invoice.status === "generated" || invoice.status === "cancelled";
          return applicable && canWrite && !done ? (
            <Button
              disabled={pending && busyId === invoice.voucherId}
              onClick={() => generateOne(invoice)}
              size="sm"
              variant="outline"
            >
              {invoice.status === "failed" ? "Retry" : "Generate"}
            </Button>
          ) : null;
        },
        enableSorting: false,
      },
    ],
    [applicable, busyId, canWrite, generateOne, pending],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: invoices,
    columns,
    getRowId: (invoice) => invoice.voucherId,
  });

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
      {!gspConnected && (
        <Alert variant="warning">
          <AlertTitle>Connect GSP for Live NIC IRP</AlertTitle>
          <AlertDescription>
            Live NIC / GSP credentials are not configured, so production IRN filing is paused. Sandbox actions below generate deterministic test IRNs explicitly labelled MOCK.{" "}
            <Link href="/gst/settings" className="font-medium underline">
              Review GST settings
            </Link>
          </AlertDescription>
        </Alert>
      )}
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
          <DataGrid
            table={table}
            recordCount={invoices.length}
          >
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
          </DataGrid>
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
