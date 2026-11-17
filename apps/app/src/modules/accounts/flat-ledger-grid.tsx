"use client";
"use no memo";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import {
  useTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import type {
  AccountGroupRow,
  LedgerRow,
} from "@indisoftpro/services/accounts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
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
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import {
  BookOpenIcon,
  EditIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";

export type FlatLedgerEntry = {
  ledger: LedgerRow;
  groupId: string;
  groupName: string;
  nature: string;
};

export function FlatLedgerGrid({
  groups,
  canWrite,
  onViewVouchers,
  onEditOpeningBalance,
  onEdit,
  onDelete,
  onMerge,
  onToggleArchive,
}: {
  groups: AccountGroupRow[];
  canWrite: boolean;
  onViewVouchers: (entry: { ledger: LedgerRow; groupName: string }) => void;
  onEditOpeningBalance: (ledger: LedgerRow) => void;
  onEdit: (ledger: LedgerRow, groupId: string) => void;
  onDelete: (ledger: LedgerRow) => void;
  onMerge: (ledger: LedgerRow, groupId: string) => void;
  onToggleArchive?: (ledger: LedgerRow) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const rows = useMemo<FlatLedgerEntry[]>(() => {
    const out: FlatLedgerEntry[] = [];
    for (const group of groups) {
      for (const ledger of group.ledgers) {
        out.push({
          ledger,
          groupId: group.id,
          groupName: group.name,
          nature: group.nature,
        });
      }
    }
    return out;
  }, [groups]);

  const totals = useMemo(() => {
    let debit = new Decimal(0);
    let credit = new Decimal(0);
    for (const item of rows) {
      const val = new Decimal(
        item.ledger.netBalance ?? item.ledger.openingBalance ?? "0",
      );
      const side =
        item.ledger.netBalanceType ?? item.ledger.openingBalanceType;
      if (side === "Cr") credit = credit.plus(val.abs());
      else debit = debit.plus(val.abs());
    }
    return {
      debitTotal: debit.toFixed(2),
      creditTotal: credit.toFixed(2),
    };
  }, [rows]);

  const columns = useMemo<
    ColumnDef<DataGridFeatures, FlatLedgerEntry, unknown>[]
  >(() => {
    const cols: ColumnDef<DataGridFeatures, FlatLedgerEntry, unknown>[] = [
      {
        id: "name",
        accessorFn: (row) => row.ledger.name,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Ledger" />
        ),
        cell: ({ row }) => {
          const { ledger } = row.original;
          return (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() =>
                  onViewVouchers({
                    ledger,
                    groupName: row.original.groupName,
                  })
                }
                className="justify-start font-medium text-foreground"
              >
                {ledger.name}
              </Button>
              {ledger.code && (
                <span className="tabular-nums text-xs text-muted-foreground">
                  {ledger.code}
                </span>
              )}
              {ledger.isPredefined && <Badge variant="secondary">Built in</Badge>}
              {ledger.isParty && <Badge variant="outline">Party</Badge>}
              {ledger.isArchived && <Badge variant="warning-outline">Archived</Badge>}
            </div>
          );
        },
        size: 280,
        minSize: 200,
      },
      {
        id: "groupName",
        accessorFn: (row) => row.groupName,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Group" />
        ),
        cell: ({ row }) => (
          <span className="text-sm text-foreground">
            {row.original.groupName}
          </span>
        ),
        size: 180,
        minSize: 130,
      },
      {
        id: "nature",
        accessorFn: (row) => row.nature,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Nature" />
        ),
        cell: ({ row }) => (
          <Badge variant="outline" className="capitalize">
            {row.original.nature}
          </Badge>
        ),
        size: 120,
        minSize: 100,
      },
      {
        id: "opening",
        accessorFn: (row) =>
          Number(row.ledger.openingBalance) *
          (row.ledger.openingBalanceType === "Cr" ? -1 : 1),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Opening balance" />
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => {
          const { ledger } = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Money value={ledger.openingBalance} />
              <span className="w-5 text-left text-xs text-muted-foreground">
                {ledger.openingBalanceType}
              </span>
              {canWrite && !ledger.isParty && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onEditOpeningBalance(ledger)}
                >
                  Edit
                </Button>
              )}
            </div>
          );
        },
        size: 185,
        minSize: 160,
      },
      {
        id: "netBalance",
        accessorFn: (row) =>
          Number(row.ledger.netBalance ?? row.ledger.openingBalance) *
          ((row.ledger.netBalanceType ?? row.ledger.openingBalanceType) === "Cr"
            ? -1
            : 1),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Net balance" />
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => {
          const { ledger, groupName } = row.original;
          const amount = ledger.netBalance ?? ledger.openingBalance;
          const side = ledger.netBalanceType ?? ledger.openingBalanceType;
          return (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onViewVouchers({ ledger, groupName })}
              className="ml-auto justify-end tabular-nums"
            >
              <Money value={amount} className="font-medium" />
              <span className="w-5 text-left text-xs text-muted-foreground">
                {side}
              </span>
            </Button>
          );
        },
        size: 165,
        minSize: 140,
      },
    ];

    cols.push({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      meta: {
        headerClassName: "text-right",
        cellClassName: "text-right tabular-nums",
      },
      enableSorting: false,
      size: canWrite ? 210 : 120,
      minSize: canWrite ? 190 : 110,
      cell: ({ row }) => {
        const { ledger, groupId, groupName } = row.original;
        const canModify =
          canWrite && !ledger.isSystem && !ledger.isPredefined && !ledger.isParty;
        return (
          <div className="flex items-center justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onViewVouchers({ ledger, groupName })}
            >
              Vouchers
            </Button>
            {canModify && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onEdit(ledger, groupId)}
                >
                  <EditIcon className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Rename {ledger.name}</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onDelete(ledger)}
                >
                  <TrashIcon className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Delete {ledger.name}</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onMerge(ledger, groupId)}
                >
                  Merge
                </Button>
                {onToggleArchive && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onToggleArchive(ledger)}
                  >
                    {ledger.isArchived ? "Restore" : "Archive"}
                  </Button>
                )}
              </>
            )}
          </div>
        );
      },
    });

    return cols;
  }, [
    canWrite,
    onDelete,
    onEdit,
    onEditOpeningBalance,
    onMerge,
    onToggleArchive,
    onViewVouchers,
  ]);

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.ledger.id,
    manualPagination: true,
    state: { sorting },
    onSortingChange: (updater) =>
      setSorting((prev) =>
        typeof updater === "function" ? updater(prev) : updater,
      ),
  });

  const visibleColumns = table.getVisibleLeafColumns();

  const footerContent =
    rows.length > 0 ? (
      <DataGridTableFootRow>
        {visibleColumns.map((column) => {
          if (column.id === "name") {
            return (
              <DataGridTableFootRowCell
                key={column.id}
                className="text-xs font-semibold text-foreground"
              >
                Register total · {rows.length} ledgers
              </DataGridTableFootRowCell>
            );
          }
          if (column.id === "opening") {
            return (
              <DataGridTableFootRowCell
                key={column.id}
                className="text-right text-xs text-muted-foreground"
              >
                Dr <Money value={totals.debitTotal} alignRight={false} />
              </DataGridTableFootRowCell>
            );
          }
          if (column.id === "netBalance") {
            return (
              <DataGridTableFootRowCell
                key={column.id}
                className="text-right text-xs text-muted-foreground"
              >
                Cr <Money value={totals.creditTotal} alignRight={false} />
              </DataGridTableFootRowCell>
            );
          }
          return <DataGridTableFootRowCell key={column.id} />;
        })}
      </DataGridTableFootRow>
    ) : undefined;

  return (
    <FramePanel className="p-0">
      <DataGrid
        table={table}
        recordCount={rows.length}
        emptyMessage={
          <EmptyState
            icon={BookOpenIcon}
            title="No ledgers match your filters"
            description="Adjust the nature tab or search term to view ledgers."
          />
        }
        tableLayout={{
          dense: true,
          cellBorder: true,
          rowBorder: true,
          headerBackground: true,
          headerBorder: true,
          headerSticky: true,
          width: "fixed",
          columnsResizable: true,
        }}
      >
        <DataGridContainer>
          <DataGridScrollArea>
            <DataGridTable footerContent={footerContent} />
          </DataGridScrollArea>
        </DataGridContainer>
      </DataGrid>
    </FramePanel>
  );
}
