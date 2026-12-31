"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatDate, formatINR } from "@coridawn/i18n";
import type { InvoiceRow } from "@coridawn/services/gst";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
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
  irpConfigured = false,
  sandboxMode = "auto",
}: {
  invoices: InvoiceRow[];
  from: string;
  to: string;
  applicable: boolean;
  canWrite: boolean;
  gspConnected?: boolean;
  irpConfigured?: boolean;
  sandboxMode?: "auto" | "sandbox" | "mock";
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
            result.data.provider === "nic"
              ? `Invoice ${invoice.voucherNumber} registered with live NIC IRP (IRN ${result.data.irn?.slice(0, 12)}...).`
              : `Invoice ${invoice.voucherNumber} has a mock IRN. It is not filed with the government.`,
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
        id: "__row_number",
        accessorFn: (_invoice, idx) => idx + 1,
        header: "#",
        size: 48,
        minSize: 44,
        maxSize: 56,
        enableSorting: false,
        meta: {
          headerClassName: "w-11 text-center text-xs text-muted-foreground/75",
          cellClassName:
            "w-11 text-center text-xs text-muted-foreground/80 tabular-nums",
        },
        cell: ({ row }) => (
          <span className="block w-full text-center tabular-nums">
            {row.index + 1}
          </span>
        ),
      },
      {
        id: "invoice",
        accessorFn: (invoice) => invoice.voucherNumber,
        header: "Invoice",
        cell: ({ row }) => (
          <Button
            className="h-auto p-0 tabular-nums text-xs"
            variant="tertiary"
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
              variant="secondary"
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
      {!gspConnected ? (
        <Alert variant="warning">
          <AlertTitle>Connect GSP for Live NIC IRP</AlertTitle>
          <AlertDescription>
            Live gstinapi.in keys are not configured on this server, so
            production IRN filing uses offline mock mode. Configure
            GSTINAPI_API_KEY or{" "}
            <Link href="/gst/settings" className="font-medium underline">
              review GST settings
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : sandboxMode !== "mock" && !irpConfigured ? (
        <Alert variant="warning">
          <AlertTitle>NIC IRP Sub-User Credentials Needed</AlertTitle>
          <AlertDescription>
            gstinapi.in GSP is connected. Enter your NIC IRP API Username and
            Password in{" "}
            <Link href="/gst/settings" className="font-medium underline">
              Tax settings
            </Link>{" "}
            to generate live IRNs (or switch GSP Mode to Offline Mock for test
            invoices).
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {!applicable
            ? "E-invoices are switched off for this company. Turn them on in tax settings."
            : gspConnected && irpConfigured && sandboxMode !== "mock"
              ? "Connected to NIC IRP via gstinapi.in."
              : "Offline deterministic mock provider active. Switch to Live NIC IRP in tax settings when ready."}
        </p>
        {canWrite && applicable && pendingRows.length > 0 && (
          <Button
            disabled={pending}
            onClick={generateAll}
            size="sm"
            variant="secondary"
          >
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            Generate all ready ({pendingRows.length})
          </Button>
        )}
      </div>

      {notice && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon aria-hidden="true" />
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
          <h2 className="text-xs font-semibold">Sales invoices</h2>
        </div>
        {invoices.length === 0 ? (
          <EmptyState
            illustration="sales-invoices-empty"
            icon={FileTextIcon}
            title="No sales invoices in this period"
            description="No sales invoices were recorded in this period."
          />
        ) : (
          <DataGrid table={table} recordCount={invoices.length}>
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
