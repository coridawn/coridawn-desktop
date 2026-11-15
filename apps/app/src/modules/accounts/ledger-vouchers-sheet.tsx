"use client";
"use no memo";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  LedgerRow,
  LedgerVoucherEntryRow,
} from "@indisoftpro/services/accounts";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import {
  ArrowRightIcon,
  BookOpenIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@indisoftpro/ui/components/ui/sheet";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { getLedgerVouchersAction } from "@/app/(shell)/accounts/actions";

export type LedgerDrillTarget = {
  ledger: LedgerRow;
  groupName: string;
};

export function LedgerVouchersSheet({
  target,
  onOpenChange,
}: {
  target: LedgerDrillTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [entries, setEntries] = useState<LedgerVoucherEntryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (accountId: string) => {
    setLoading(true);
    setError(null);
    const res = await getLedgerVouchersAction(accountId);
    if (!res.ok) {
      setError(res.error);
      setEntries([]);
    } else {
      setEntries(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (target?.ledger.id) {
      void load(target.ledger.id);
    } else {
      setEntries([]);
      setError(null);
    }
  }, [target, load]);

  const totals = useMemo(() => {
    let debit = new Decimal(0);
    let credit = new Decimal(0);
    for (const entry of entries) {
      debit = debit.plus(entry.debit || "0");
      credit = credit.plus(entry.credit || "0");
    }
    return {
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
    };
  }, [entries]);

  const columns = useMemo<
    ColumnDef<DataGridFeatures, LedgerVoucherEntryRow, unknown>[]
  >(
    () => [
      {
        id: "date",
        accessorKey: "date",
        header: "Date",
        size: 100,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.date}
          </span>
        ),
      },
      {
        id: "voucher",
        accessorFn: (row) => row.voucherNumber,
        header: "Voucher",
        size: 170,
        cell: ({ row }) => (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/vouchers/${row.original.voucherId}`}
              className="inline-flex items-center gap-1 text-sm font-medium text-foreground underline-offset-4 transition-colors hover:underline"
            >
              <span>{row.original.voucherNumber}</span>
              <ArrowRightIcon className="size-3" aria-hidden="true" />
            </Link>
            <div className="flex items-center gap-1.5">
              <Badge variant="outline" className="capitalize">
                {row.original.voucherType.replace(/_/g, " ")}
              </Badge>
              {row.original.narration && (
                <span className="truncate text-xs text-muted-foreground">
                  {row.original.narration}
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "debit",
        accessorFn: (row) => Number(row.debit),
        header: "Debit",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 110,
        cell: ({ row }) => (
          <Money value={row.original.debit} zeroAsDash />
        ),
      },
      {
        id: "credit",
        accessorFn: (row) => Number(row.credit),
        header: "Credit",
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 110,
        cell: ({ row }) => (
          <Money value={row.original.credit} zeroAsDash />
        ),
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: entries,
    columns,
    getRowId: (row, idx) => `${row.voucherId}-${idx}`,
  });

  const visibleColumns = table.getVisibleLeafColumns();

  const footerContent =
    entries.length > 0 ? (
      <DataGridTableFootRow>
        {visibleColumns.map((col) => {
          if (col.id === "date") {
            return (
              <DataGridTableFootRowCell
                key={col.id}
                className="text-xs font-medium text-foreground"
              >
                {entries.length} posted
              </DataGridTableFootRowCell>
            );
          }
          if (col.id === "debit") {
            return (
              <DataGridTableFootRowCell
                key={col.id}
                className="text-right text-xs font-medium text-foreground"
              >
                <Money value={totals.debit} />
              </DataGridTableFootRowCell>
            );
          }
          if (col.id === "credit") {
            return (
              <DataGridTableFootRowCell
                key={col.id}
                className="text-right text-xs font-medium text-foreground"
              >
                <Money value={totals.credit} />
              </DataGridTableFootRowCell>
            );
          }
          return <DataGridTableFootRowCell key={col.id} />;
        })}
      </DataGridTableFootRow>
    ) : undefined;

  return (
    <Sheet open={Boolean(target)} onOpenChange={onOpenChange}>
      <SheetPopup side="right" className="max-w-2xl">
        <SheetHeader>
          <SheetTitle>{target?.ledger.name ?? "Ledger vouchers"}</SheetTitle>
          <SheetDescription>
            {target
              ? `${target.groupName} · Net balance ${target.ledger.netBalance ?? target.ledger.openingBalance} ${target.ledger.netBalanceType ?? target.ledger.openingBalanceType}`
              : "Posted voucher entries for this ledger"}
          </SheetDescription>
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-4">
          {error && (
            <Alert variant="error">
              <AlertTitle>Could not load ledger vouchers</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
              {target && (
                <AlertAction>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void load(target.ledger.id)}
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    Retry
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}

          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : entries.length === 0 && !error ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BookOpenIcon />
                </EmptyMedia>
                <EmptyTitle>No posted vouchers yet</EmptyTitle>
                <EmptyDescription>
                  Opening balance is carried forward; posted transactions for this
                  ledger will appear here.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : entries.length > 0 ? (
            <FramePanel className="p-0">
              <DataGrid
                table={table}
                recordCount={entries.length}
                tableLayout={{
                  dense: true,
                  cellBorder: true,
                  rowBorder: true,
                  headerBackground: true,
                  headerBorder: true,
                  width: "fixed",
                }}
              >
                <DataGridContainer>
                  <DataGridScrollArea>
                    <DataGridTable footerContent={footerContent} />
                  </DataGridScrollArea>
                </DataGridContainer>
              </DataGrid>
            </FramePanel>
          ) : null}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
