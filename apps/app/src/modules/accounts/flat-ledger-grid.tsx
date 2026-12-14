"use client";
"use no memo";

import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import {
  useTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import type { AccountGroupRow, LedgerRow } from "@coridawn/services/accounts";
import { formatDate } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { Button } from "@coridawn/ui/components/ui/button";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  BookOpenIcon,
  EditIcon,
  ListTreeIcon,
  LockIcon,
  MoreHorizontalIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  ColumnManager,
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import {
  natureBadgeVariant,
  natureLabel,
} from "@/components/patterns/account-group-combobox";

export type FlatLedgerEntry = {
  ledger: LedgerRow;
  groupId: string;
  groupName: string;
  groupPath: string;
  nature: string;
};

export const ACCOUNTS_TABLE_COLUMNS: ManagedColumnMeta[] = [
  {
    id: "name",
    label: "Ledger",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 250,
    minWidth: 200,
  },
  {
    id: "code",
    label: "Code",
    defaultVisible: true,
    defaultWidth: 110,
    minWidth: 90,
  },
  {
    id: "groupPath",
    label: "Group path",
    defaultVisible: true,
    defaultWidth: 220,
    minWidth: 160,
  },
  {
    id: "nature",
    label: "Nature",
    defaultVisible: true,
    defaultWidth: 110,
    minWidth: 96,
  },
  {
    id: "ledgerKind",
    label: "Type",
    defaultVisible: true,
    defaultWidth: 110,
    minWidth: 96,
  },
  {
    id: "openingBalance",
    label: "Opening balance",
    defaultVisible: true,
    defaultWidth: 150,
    minWidth: 130,
  },
  {
    id: "netBalance",
    label: "Net balance",
    defaultVisible: true,
    defaultWidth: 150,
    minWidth: 130,
  },
  {
    id: "lastEntryDate",
    label: "Last entry",
    defaultVisible: false,
    defaultWidth: 130,
    minWidth: 110,
  },
  {
    id: "gstType",
    label: "GST type",
    defaultVisible: false,
    defaultWidth: 140,
    minWidth: 110,
  },
  {
    id: "actions",
    label: "Actions",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 220,
    minWidth: 205,
  },
];

function groupHeaderTint(nature: string): string {
  switch (nature.toLowerCase()) {
    case "asset":
      return "bg-badge-info/30 text-foreground border-border";
    case "liability":
      return "bg-badge-warning/30 text-foreground border-border";
    case "equity":
      return "bg-primary/10 text-foreground border-border";
    case "income":
      return "bg-badge-success/30 text-foreground border-border";
    case "expense":
      return "bg-badge-caution/30 text-foreground border-border";
    default:
      return "bg-muted/60 text-foreground border-border";
  }
}

function LedgerRowActions({
  ledger,
  groupId: _groupId,
  canWrite,
  canMerge,
  onViewVouchers,
  onEdit,
  onMoveToGroup,
  onEditOpeningBalance,
  onMerge,
  onToggleArchive,
  onDelete,
}: {
  ledger: LedgerRow;
  groupId: string;
  canWrite: boolean;
  canMerge: boolean;
  onViewVouchers: () => void;
  onEdit: () => void;
  onMoveToGroup: () => void;
  onEditOpeningBalance: () => void;
  onMerge: () => void;
  onToggleArchive?: () => void;
  onDelete: () => void;
}) {
  const locked = ledger.isSystem || ledger.isPredefined;

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        aria-label={`View vouchers for ${ledger.name}`}
        size="sm"
        variant="tertiary"
        onClick={onViewVouchers}
      >
        Vouchers
      </Button>
      {canWrite && !locked && (
        <Button
          aria-label={`Edit account ${ledger.name}`}
          size="sm"
          variant="tertiary"
          onClick={onEdit}
        >
          <EditIcon aria-hidden="true" className="size-3.5" />
          Edit
        </Button>
      )}
      {locked ? (
        <span
          title="Built-in system ledger"
          className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
        >
          <LockIcon aria-hidden="true" className="size-3" />
          Built in
        </span>
      ) : (
        canWrite && (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label={`More actions for ${ledger.name}`}
                >
                  <MoreHorizontalIcon aria-hidden="true" className="size-3.5" />
                </Button>
              }
            />
            <MenuPopup align="end" className="w-48">
              <MenuItem onClick={onMoveToGroup}>
                <ListTreeIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                Move to group
              </MenuItem>
              {!ledger.isParty && (
                <MenuItem onClick={onEditOpeningBalance}>
                  <EditIcon
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground"
                  />
                  Opening balance
                </MenuItem>
              )}
              <MenuItem disabled={!canMerge} onClick={onMerge}>
                Merge into another
              </MenuItem>
              {onToggleArchive && !ledger.isParty && (
                <MenuItem onClick={onToggleArchive}>
                  {ledger.isArchived ? "Restore account" : "Archive account"}
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                className="text-destructive"
                onClick={() => void onDelete()}
              >
                <TrashIcon aria-hidden="true" className="size-3.5" />
                Delete account
              </MenuItem>
            </MenuPopup>
          </Menu>
        )
      )}
    </div>
  );
}

export function FlatLedgerGrid({
  groups,
  allGroups,
  viewMode = "flat",
  canWrite,
  onViewVouchers,
  onEditOpeningBalance,
  onEdit,
  onMoveToGroup,
  onDelete,
  onMerge,
  onToggleArchive,
  toolbarExtra,
  onCreateAccount,
}: {
  groups: AccountGroupRow[];
  allGroups: AccountGroupRow[];
  viewMode?: "flat" | "grouped";
  canWrite: boolean;
  onViewVouchers: (entry: { ledger: LedgerRow; groupName: string }) => void;
  onEditOpeningBalance: (ledger: LedgerRow) => void;
  onEdit: (ledger: LedgerRow, groupId: string) => void;
  onMoveToGroup: (ledger: LedgerRow, groupId: string) => void;
  onDelete: (ledger: LedgerRow) => void;
  onMerge: (ledger: LedgerRow, groupId: string) => void;
  onToggleArchive?: (ledger: LedgerRow) => void;
  toolbarExtra?: React.ReactNode;
  onCreateAccount?: () => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const colMgr = usePersistedTableColumns({
    tableKey: "accounts",
    columns: ACCOUNTS_TABLE_COLUMNS,
  });

  const rows = useMemo<FlatLedgerEntry[]>(() => {
    const out: FlatLedgerEntry[] = [];
    for (const group of groups) {
      for (const ledger of group.ledgers) {
        out.push({
          ledger,
          groupId: group.id,
          groupName: group.name,
          groupPath: ledger.groupPath || group.path || group.name,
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
      const side = item.ledger.netBalanceType ?? item.ledger.openingBalanceType;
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
  >(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.ledger.name,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Ledger" />
        ),
        cell: ({ row }) => {
          const { ledger } = row.original;
          return (
            <div className="flex min-w-0 items-center gap-2 py-1">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                title={ledger.name}
                onClick={() =>
                  onViewVouchers({
                    ledger,
                    groupName: row.original.groupName,
                  })
                }
                className="h-auto min-w-0 truncate px-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:underline"
              >
                {ledger.name}
              </Button>
              {ledger.isParty && (
                <Badge variant="info-light" size="xs" className="shrink-0">
                  Party
                </Badge>
              )}
              {ledger.isArchived && (
                <Badge variant="warning-light" size="xs" className="shrink-0">
                  Archived
                </Badge>
              )}
            </div>
          );
        },
        size: colMgr.columnSizing.name ?? 250,
        minSize: 200,
      },
      {
        id: "code",
        accessorFn: (row) => row.ledger.code ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Code" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.ledger.code ?? "—"}
          </span>
        ),
        size: colMgr.columnSizing.code ?? 110,
      },
      {
        id: "groupPath",
        accessorFn: (row) => row.groupPath,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Group path" />
        ),
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate text-xs text-muted-foreground"
            title={row.original.groupPath}
          >
            {row.original.groupPath}
          </span>
        ),
        size: colMgr.columnSizing.groupPath ?? 220,
        minSize: 160,
      },
      {
        id: "nature",
        accessorFn: (row) => row.nature,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Nature" />
        ),
        cell: ({ row }) => (
          <Badge variant={natureBadgeVariant(row.original.nature)} size="xs">
            {natureLabel(row.original.nature)}
          </Badge>
        ),
        size: colMgr.columnSizing.nature ?? 110,
      },
      {
        id: "ledgerKind",
        accessorFn: (row) => row.ledger.ledgerKind ?? "general",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Type" />
        ),
        cell: ({ row }) => {
          const kind = row.original.ledger.ledgerKind ?? "general";
          return (
            <Badge
              variant={
                kind === "customer"
                  ? "info-light"
                  : kind === "supplier"
                    ? "warning-light"
                    : "neutral"
              }
              size="xs"
            >
              {kind === "customer"
                ? "Customer"
                : kind === "supplier"
                  ? "Supplier"
                  : "Ledger"}
            </Badge>
          );
        },
        size: colMgr.columnSizing.ledgerKind ?? 110,
      },
      {
        id: "openingBalance",
        accessorFn: (row) => Number(row.ledger.openingBalance || 0),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Opening balance" />
        ),
        meta: {
          headerClassName: "text-end",
          cellClassName: "text-end",
        },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1.5 tabular-nums text-xs text-muted-foreground">
            <Money
              value={row.original.ledger.openingBalance}
              alignRight={false}
            />
            <span>{row.original.ledger.openingBalanceType}</span>
          </div>
        ),
        size: colMgr.columnSizing.openingBalance ?? 150,
      },
      {
        id: "netBalance",
        accessorFn: (row) =>
          Number(row.ledger.netBalance ?? row.ledger.openingBalance ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Net balance" />
        ),
        meta: {
          headerClassName: "text-end",
          cellClassName: "text-end",
        },
        cell: ({ row }) => {
          const { ledger, groupName } = row.original;
          const amount = ledger.netBalance ?? ledger.openingBalance;
          const side = ledger.netBalanceType ?? ledger.openingBalanceType;
          return (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => onViewVouchers({ ledger, groupName })}
              className="h-auto px-0 inline-flex items-center justify-end gap-1.5 text-sm font-medium text-foreground tabular-nums hover:bg-transparent hover:underline"
            >
              <Money value={amount} alignRight={false} />
              <span className="text-xs text-muted-foreground">{side}</span>
            </Button>
          );
        },
        size: colMgr.columnSizing.netBalance ?? 150,
      },
      {
        id: "lastEntryDate",
        accessorFn: (row) => row.ledger.lastEntryDate ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Last entry" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.ledger.lastEntryDate
              ? formatDate(row.original.ledger.lastEntryDate)
              : "—"}
          </span>
        ),
        size: colMgr.columnSizing.lastEntryDate ?? 130,
      },
      {
        id: "gstType",
        accessorFn: (row) => row.ledger.gstType ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="GST type" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.ledger.gstType ?? "—"}
          </span>
        ),
        size: colMgr.columnSizing.gstType ?? 140,
      },
      {
        id: "actions",
        accessorFn: () => "",
        header: "",
        enableSorting: false,
        meta: {
          headerClassName: "text-end",
          cellClassName: "text-end",
        },
        cell: ({ row }) => {
          const { ledger, groupId, groupName } = row.original;
          const grpObj = allGroups.find((c) => c.id === groupId);
          const canMerge = Boolean(
            grpObj?.ledgers.some(
              (candidate) =>
                candidate.id !== ledger.id &&
                !candidate.isSystem &&
                !candidate.isPredefined,
            ),
          );
          return (
            <LedgerRowActions
              ledger={ledger}
              groupId={groupId}
              canWrite={canWrite}
              canMerge={canMerge}
              onViewVouchers={() => onViewVouchers({ ledger, groupName })}
              onEdit={() => onEdit(ledger, groupId)}
              onMoveToGroup={() => onMoveToGroup(ledger, groupId)}
              onEditOpeningBalance={() => onEditOpeningBalance(ledger)}
              onMerge={() => onMerge(ledger, groupId)}
              onToggleArchive={
                onToggleArchive ? () => onToggleArchive(ledger) : undefined
              }
              onDelete={() => onDelete(ledger)}
            />
          );
        },
        enableResizing: false,
        size: Math.max(colMgr.columnSizing.actions ?? 220, 205),
        minSize: 205,
      },
    ],
    [
      allGroups,
      canWrite,
      colMgr.columnSizing,
      onDelete,
      onEdit,
      onEditOpeningBalance,
      onMerge,
      onMoveToGroup,
      onToggleArchive,
      onViewVouchers,
    ],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.ledger.id,
    state: {
      sorting,
      columnVisibility: colMgr.columnVisibility,
      columnOrder: colMgr.columnOrder,
      columnSizing: colMgr.columnSizing,
      columnPinning: colMgr.columnPinning,
    },
    onSortingChange: setSorting,
    onColumnOrderChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(colMgr.columnOrder) : updater;
      colMgr.setState({ ...colMgr.state, columnOrder: next });
    },
    onColumnSizingChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(colMgr.columnSizing) : updater;
      colMgr.setState({ ...colMgr.state, columnWidths: next });
    },
    manualPagination: true,
    rowCount: rows.length,
  });

  if (rows.length === 0) {
    return (
      <FramePanel className="p-8">
        <EmptyState
          icon={BookOpenIcon}
          title="No ledgers in this view"
          description="Select another group on the left or add a ledger to start posting."
          primaryAction={
            canWrite && onCreateAccount ? (
              <Button type="button" size="sm" onClick={onCreateAccount}>
                Add account
              </Button>
            ) : undefined
          }
        />
      </FramePanel>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <span>
            {rows.length} {rows.length === 1 ? "ledger" : "ledgers"}
          </span>
          <span>·</span>
          <span>Dr total: ₹{totals.debitTotal}</span>
          <span>·</span>
          <span>Cr total: ₹{totals.creditTotal}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbarExtra}
          <ColumnManager
            columns={ACCOUNTS_TABLE_COLUMNS}
            state={colMgr.state}
            onChange={colMgr.setState}
            onReset={colMgr.resetToDefault}
            isSaving={colMgr.isSaving}
          />
        </div>
      </div>

      {viewMode === "grouped" ? (
        <div className="flex flex-col gap-3">
          {groups
            .filter((g) => g.ledgers.length > 0)
            .map((grp) => {
              let netDr = new Decimal(0);
              for (const l of grp.ledgers) {
                const v = new Decimal(l.netBalance ?? l.openingBalance ?? "0");
                const s = l.netBalanceType ?? l.openingBalanceType;
                netDr = netDr.plus(s === "Cr" ? v.neg() : v);
              }
              return (
                <FramePanel key={grp.id} className="overflow-hidden">
                  <div
                    className={`sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${groupHeaderTint(grp.nature)}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">
                        {grp.path || grp.name}
                      </span>
                      <Badge variant={natureBadgeVariant(grp.nature)} size="xs">
                        {natureLabel(grp.nature)}
                      </Badge>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {grp.ledgers.length}{" "}
                        {grp.ledgers.length === 1 ? "ledger" : "ledgers"}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                      <Money
                        value={netDr.abs().toFixed(2)}
                        alignRight={false}
                      />
                      <span className="text-xs text-muted-foreground">
                        {netDr.isNegative() ? "Cr" : "Dr"}
                      </span>
                    </div>
                  </div>
                  <GroupSubTable
                    group={grp}
                    allGroups={allGroups}
                    colMgr={colMgr}
                    canWrite={canWrite}
                    onViewVouchers={onViewVouchers}
                    onEdit={onEdit}
                    onMoveToGroup={onMoveToGroup}
                    onEditOpeningBalance={onEditOpeningBalance}
                    onMerge={onMerge}
                    onToggleArchive={onToggleArchive}
                    onDelete={onDelete}
                  />
                </FramePanel>
              );
            })}
        </div>
      ) : (
        <FramePanel className="overflow-hidden p-0">
          <DataGrid
            table={table}
            recordCount={rows.length}
            tableLayout={{
              dense: true,
              headerSticky: true,
              columnsResizable: true,
              columnsPinnable: true,
              columnsVisibility: true,
              rowBorder: true,
              headerBackground: true,
            }}
            emptyMessage="No ledgers in this view"
          >
            <DataGridContainer border={false}>
              <DataGridScrollArea>
                <DataGridTable
                  footerContent={
                    <DataGridTableFootRow>
                      <DataGridTableFootRowCell
                        colSpan={2}
                        className="font-medium"
                      >
                        Total ({rows.length}{" "}
                        {rows.length === 1 ? "ledger" : "ledgers"})
                      </DataGridTableFootRowCell>
                      <DataGridTableFootRowCell
                        colSpan={Math.max(
                          1,
                          colMgr.state.visibleColumns.length - 2,
                        )}
                        className="text-end font-medium tabular-nums"
                      >
                        Dr ₹{totals.debitTotal} · Cr ₹{totals.creditTotal}
                      </DataGridTableFootRowCell>
                    </DataGridTableFootRow>
                  }
                />
              </DataGridScrollArea>
            </DataGridContainer>
          </DataGrid>
        </FramePanel>
      )}
    </div>
  );
}

function GroupSubTable({
  group,
  allGroups,
  colMgr,
  canWrite,
  onViewVouchers,
  onEdit,
  onMoveToGroup,
  onEditOpeningBalance,
  onMerge,
  onToggleArchive,
  onDelete,
}: {
  group: AccountGroupRow;
  allGroups: AccountGroupRow[];
  colMgr: ReturnType<typeof usePersistedTableColumns>;
  canWrite: boolean;
  onViewVouchers: (entry: { ledger: LedgerRow; groupName: string }) => void;
  onEdit: (ledger: LedgerRow, groupId: string) => void;
  onMoveToGroup: (ledger: LedgerRow, groupId: string) => void;
  onEditOpeningBalance: (ledger: LedgerRow) => void;
  onMerge: (ledger: LedgerRow, groupId: string) => void;
  onToggleArchive?: (ledger: LedgerRow) => void;
  onDelete: (ledger: LedgerRow) => void;
}) {
  const rows = useMemo<FlatLedgerEntry[]>(
    () =>
      group.ledgers.map((ledger) => ({
        ledger,
        groupId: group.id,
        groupName: group.name,
        groupPath: ledger.groupPath || group.path || group.name,
        nature: group.nature,
      })),
    [group],
  );

  const columns = useMemo<
    ColumnDef<DataGridFeatures, FlatLedgerEntry, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorFn: (r) => r.ledger.name,
        header: "Ledger",
        cell: ({ row }) => {
          const { ledger } = row.original;
          return (
            <div className="flex flex-wrap items-center gap-2 py-1">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() =>
                  onViewVouchers({ ledger, groupName: group.name })
                }
                className="h-auto px-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:underline"
              >
                {ledger.name}
              </Button>
              {ledger.isParty && (
                <Badge variant="info-light" size="xs">
                  Party
                </Badge>
              )}
              {ledger.isArchived && (
                <Badge variant="warning-light" size="xs">
                  Archived
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: "code",
        accessorFn: (r) => r.ledger.code ?? "",
        header: "Code",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.ledger.code ?? "—"}
          </span>
        ),
      },
      {
        id: "groupPath",
        accessorFn: (r) => r.groupPath,
        header: "Group path",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.groupPath}
          </span>
        ),
      },
      {
        id: "nature",
        accessorFn: (r) => r.nature,
        header: "Nature",
        cell: ({ row }) => (
          <Badge variant={natureBadgeVariant(row.original.nature)} size="xs">
            {natureLabel(row.original.nature)}
          </Badge>
        ),
      },
      {
        id: "openingBalance",
        accessorFn: (r) => Number(r.ledger.openingBalance || 0),
        header: "Opening",
        meta: { headerClassName: "text-end", cellClassName: "text-end" },
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-1 text-xs tabular-nums text-muted-foreground">
            <Money
              value={row.original.ledger.openingBalance}
              alignRight={false}
            />
            <span>{row.original.ledger.openingBalanceType}</span>
          </span>
        ),
      },
      {
        id: "netBalance",
        accessorFn: (r) =>
          Number(r.ledger.netBalance ?? r.ledger.openingBalance ?? 0),
        header: "Balance",
        meta: { headerClassName: "text-end", cellClassName: "text-end" },
        cell: ({ row }) => {
          const l = row.original.ledger;
          return (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() =>
                onViewVouchers({ ledger: l, groupName: group.name })
              }
              className="h-auto px-0 inline-flex items-center justify-end gap-1 text-sm font-medium tabular-nums hover:bg-transparent hover:underline"
            >
              <Money
                value={l.netBalance ?? l.openingBalance}
                alignRight={false}
              />
              <span className="text-xs text-muted-foreground">
                {l.netBalanceType ?? l.openingBalanceType}
              </span>
            </Button>
          );
        },
      },
      {
        id: "lastEntryDate",
        accessorFn: (r) => r.ledger.lastEntryDate ?? "",
        header: "Last entry",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.ledger.lastEntryDate
              ? formatDate(row.original.ledger.lastEntryDate)
              : "—"}
          </span>
        ),
      },
      {
        id: "gstType",
        accessorFn: (r) => r.ledger.gstType ?? "",
        header: "GST type",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.ledger.gstType ?? "—"}
          </span>
        ),
      },
      {
        id: "actions",
        accessorFn: () => "",
        header: "",
        enableSorting: false,
        meta: { headerClassName: "text-end", cellClassName: "text-end" },
        cell: ({ row }) => {
          const l = row.original.ledger;
          const canMerge = Boolean(
            allGroups
              .find((g) => g.id === group.id)
              ?.ledgers.some(
                (c) => c.id !== l.id && !c.isSystem && !c.isPredefined,
              ),
          );
          return (
            <LedgerRowActions
              ledger={l}
              groupId={group.id}
              canWrite={canWrite}
              canMerge={canMerge}
              onViewVouchers={() =>
                onViewVouchers({ ledger: l, groupName: group.name })
              }
              onEdit={() => onEdit(l, group.id)}
              onMoveToGroup={() => onMoveToGroup(l, group.id)}
              onEditOpeningBalance={() => onEditOpeningBalance(l)}
              onMerge={() => onMerge(l, group.id)}
              onToggleArchive={
                onToggleArchive ? () => onToggleArchive(l) : undefined
              }
              onDelete={() => onDelete(l)}
            />
          );
        },
      },
    ],
    [
      allGroups,
      canWrite,
      group.id,
      group.name,
      onDelete,
      onEdit,
      onEditOpeningBalance,
      onMerge,
      onMoveToGroup,
      onToggleArchive,
      onViewVouchers,
    ],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (r) => r.ledger.id,
    state: {
      columnVisibility: colMgr.columnVisibility,
      columnOrder: colMgr.columnOrder,
      columnSizing: colMgr.columnSizing,
      columnPinning: colMgr.columnPinning,
    },
    manualPagination: true,
    rowCount: rows.length,
  });

  return (
    <DataGrid
      table={table}
      recordCount={rows.length}
      tableLayout={{ rowBorder: true, columnsResizable: true }}
    >
      <DataGridContainer border={false}>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </DataGridContainer>
    </DataGrid>
  );
}
