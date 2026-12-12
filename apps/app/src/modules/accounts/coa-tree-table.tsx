"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  useTable,
  type ColumnDef,
  type ExpandedState,
} from "@tanstack/react-table";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type {
  AccountGroupRow,
  LedgerRow,
} from "@coridawn/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaGroupNode,
  type CoaLedgerNode,
  type CoaRootBucket,
} from "@coridawn/services/reports/coa-tree";
import { getMessages, isLocale } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
  DataGridTableRowExpand,
} from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { Button } from "@coridawn/ui/components/ui/button";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import {
  EditIcon,
  ExternalLinkIcon,
  ListTreeIcon,
  LockIcon,
  MoreHorizontalIcon,
  PlusIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import { Money } from "@coridawn/ui/components/ui/money";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  FilterPill,
  TableFilterBar,
} from "@coridawn/ui/components/patterns/table-filter-bar";
import {
  natureBadgeVariant,
  natureLabel,
} from "@/components/patterns/account-group-combobox";

export type CoaBalanceFilter = "all" | "nonzero" | "zero";
export type CoaKindFilter = "all" | "general" | "customer" | "supplier";
export type CoaSortId =
  | "name-asc"
  | "name-desc"
  | "balance-desc"
  | "ledgers-desc";

export const COA_SORT_OPTIONS = [
  { id: "name-asc", label: "Name A–Z" },
  { id: "name-desc", label: "Name Z–A" },
  { id: "balance-desc", label: "Largest balance" },
  { id: "ledgers-desc", label: "Most ledgers" },
] as const;

type CoaGridRow = {
  id: string;
  kind: "group" | "ledger";
  name: string;
  code: string | null;
  nature: string;
  rootBucket: CoaRootBucket;
  openingSignedDr: string;
  periodDr: string;
  periodCr: string;
  closingSignedDr: string;
  displayAmount: string;
  displaySide: "Dr" | "Cr";
  subtreeLedgerCount: number;
  directLedgerCount: number;
  isNonZero: boolean;
  groupNode?: CoaGroupNode;
  ledgerNode?: CoaLedgerNode;
  subRows?: CoaGridRow[];
};

type PruneContext = {
  query: string;
  natureSet: Set<CoaRootBucket> | null;
  kindFilter: CoaKindFilter;
  balanceFilter: CoaBalanceFilter;
};

function ledgerMatches(
  ledger: CoaLedgerNode,
  groupName: string,
  path: string,
  ctx: PruneContext,
): boolean {
  if (ctx.kindFilter !== "all") {
    if ((ledger.ledger.ledgerKind ?? "general") !== ctx.kindFilter) {
      return false;
    }
  }
  if (ctx.balanceFilter === "nonzero" && !ledger.isNonZero) return false;
  if (ctx.balanceFilter === "zero" && ledger.isNonZero) return false;
  if (!ctx.query) return true;
  const q = ctx.query;
  return (
    ledger.name.toLowerCase().includes(q) ||
    (ledger.code ?? "").toLowerCase().includes(q) ||
    groupName.toLowerCase().includes(q) ||
    path.toLowerCase().includes(q)
  );
}

function sortRows(rows: CoaGridRow[], sortId: CoaSortId): CoaGridRow[] {
  const sorted = [...rows];
  switch (sortId) {
    case "name-desc":
      sorted.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case "balance-desc":
      sorted.sort((a, b) =>
        new Decimal(b.displayAmount).minus(a.displayAmount).toNumber(),
      );
      break;
    case "ledgers-desc":
      sorted.sort(
        (a, b) =>
          b.subtreeLedgerCount - a.subtreeLedgerCount ||
          a.name.localeCompare(b.name),
      );
      break;
    default:
      sorted.sort((a, b) => a.name.localeCompare(b.name));
  }
  return sorted;
}

function pruneGroup(
  node: CoaGroupNode,
  ctx: PruneContext,
  sortId: CoaSortId,
): CoaGridRow | null {
  if (ctx.natureSet && !ctx.natureSet.has(node.rootBucket)) return null;

  const childRows = node.children
    .map((child) => pruneGroup(child, ctx, sortId))
    .filter((row): row is CoaGridRow => row !== null);

  const ledgerRows: CoaGridRow[] = node.ledgers
    .filter((ledger) =>
      ledgerMatches(ledger, node.name, node.path, ctx),
    )
    .map((ledger) => ({
      id: ledger.id,
      kind: "ledger" as const,
      name: ledger.name,
      code: ledger.code,
      nature: ledger.nature,
      rootBucket: ledger.rootBucket,
      openingSignedDr: ledger.openingSignedDr,
      periodDr: ledger.periodDr,
      periodCr: ledger.periodCr,
      closingSignedDr: ledger.closingSignedDr,
      displayAmount: ledger.displayAmount,
      displaySide: ledger.displaySide,
      subtreeLedgerCount: 1,
      directLedgerCount: 1,
      isNonZero: ledger.isNonZero,
      ledgerNode: ledger,
    }));

  const selfQuery =
    !ctx.query ||
    node.name.toLowerCase().includes(ctx.query) ||
    node.path.toLowerCase().includes(ctx.query) ||
    (node.code ?? "").toLowerCase().includes(ctx.query);

  const balanceOk =
    ctx.balanceFilter === "all" ||
    (ctx.balanceFilter === "nonzero" ? node.isNonZero : !node.isNonZero);

  const hasDescendants = childRows.length > 0 || ledgerRows.length > 0;
  if (!hasDescendants && !(selfQuery && balanceOk)) return null;
  if (ctx.query && !selfQuery && !hasDescendants) return null;

  const subRows = [...sortRows(childRows, sortId), ...sortRows(ledgerRows, sortId)];

  return {
    id: node.id,
    kind: "group",
    name: node.name,
    code: node.code,
    nature: node.nature,
    rootBucket: node.rootBucket,
    openingSignedDr: node.openingSignedDr,
    periodDr: node.periodDr,
    periodCr: node.periodCr,
    closingSignedDr: node.closingSignedDr,
    displayAmount: node.displayAmount,
    displaySide: node.displaySide,
    subtreeLedgerCount: node.subtreeLedgerCount,
    directLedgerCount: node.directLedgerCount,
    isNonZero: node.isNonZero,
    groupNode: node,
    subRows: subRows.length > 0 ? subRows : undefined,
  };
}

function flattenLedgers(rows: CoaGridRow[]): CoaLedgerNode[] {
  const out: CoaLedgerNode[] = [];
  const walk = (list: CoaGridRow[]) => {
    for (const row of list) {
      if (row.kind === "ledger" && row.ledgerNode) out.push(row.ledgerNode);
      if (row.subRows) walk(row.subRows);
    }
  };
  walk(rows);
  return out;
}

function BalanceCell({
  signedDr,
  displaySide,
  strong = false,
}: {
  signedDr: string;
  displaySide: "Dr" | "Cr";
  strong?: boolean;
}) {
  const amount = new Decimal(signedDr || "0");
  if (amount.isZero()) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <span
      className={
        strong ? "inline-flex items-center gap-1.5 font-medium" : "inline-flex items-center gap-1.5"
      }
    >
      <Money value={amount.abs().toFixed(2)} alignRight={false} />
      <span className="text-xs text-muted-foreground">{displaySide}</span>
    </span>
  );
}

export interface CoaManagementHandlers {
  onViewVouchers: (target: { ledger: LedgerRow; groupName: string }) => void;
  onEditLedger: (ledger: LedgerRow, groupId: string) => void;
  onMoveLedger: (ledger: LedgerRow, groupId: string) => void;
  onEditOpeningBalance: (ledger: LedgerRow) => void;
  onMergeLedger: (ledger: LedgerRow, groupId: string) => void;
  onToggleArchiveLedger?: (ledger: LedgerRow) => void;
  onDeleteLedger: (ledger: LedgerRow) => void;
  onAddLedgerInGroup: (group: AccountGroupRow) => void;
  onAddSubGroup: (group: AccountGroupRow) => void;
  onEditGroup: (group: AccountGroupRow) => void;
  onMoveGroup: (group: AccountGroupRow) => void;
  onArchiveGroup: (group: AccountGroupRow) => void;
}

export function CoaTreeTable({
  groups,
  trialBalanceRows,
  activeNature,
  onSelectNature,
  showPeriodColumns = false,
  emptyCtaHref = "/accounts",
  includeArchived = false,
  canWrite = false,
  management,
  hideFilterBar = false,
  search,
  onSearchChange,
  natureBuckets,
  onNatureBucketsChange,
  kindFilter = "all",
  onKindFilterChange,
  balanceFilter = "all",
  onBalanceFilterChange,
  sortId = "name-asc",
  onSortIdChange,
  expanded,
  onExpandedChange,
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  /** Legacy single-bucket nature (reports page). Ignored when natureBuckets is set. */
  activeNature?: "all" | CoaRootBucket;
  onSelectNature?: (bucket: "all" | CoaRootBucket) => void;
  showPeriodColumns?: boolean;
  emptyCtaHref?: string;
  includeArchived?: boolean;
  canWrite?: boolean;
  management?: CoaManagementHandlers;
  hideFilterBar?: boolean;
  search?: string;
  onSearchChange?: (value: string) => void;
  natureBuckets?: CoaRootBucket[];
  onNatureBucketsChange?: (buckets: CoaRootBucket[]) => void;
  kindFilter?: CoaKindFilter;
  onKindFilterChange?: (value: CoaKindFilter) => void;
  balanceFilter?: CoaBalanceFilter;
  onBalanceFilterChange?: (value: CoaBalanceFilter) => void;
  sortId?: CoaSortId;
  onSortIdChange?: (value: CoaSortId) => void;
  expanded?: ExpandedState;
  onExpandedChange?: (value: ExpandedState) => void;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubReports;

  const [internalSearch, setInternalSearch] = React.useState("");
  const [internalBuckets, setInternalBuckets] = React.useState<
    CoaRootBucket[]
  >([]);
  const [internalKind, setInternalKind] = React.useState<CoaKindFilter>("all");
  const [internalBalance, setInternalBalance] =
    React.useState<CoaBalanceFilter>("all");
  const [internalSort, setInternalSort] = React.useState<CoaSortId>("name-asc");
  const [internalExpanded, setInternalExpanded] =
    React.useState<ExpandedState>(() =>
      Object.fromEntries(
        groups.filter((g) => !g.parentId).map((g) => [`group:${g.id}`, true]),
      ),
    );

  const controlled = search !== undefined;
  const effectiveSearch = controlled ? search : internalSearch;
  const effectiveBuckets = React.useMemo<CoaRootBucket[]>(
    () =>
      natureBuckets !== undefined
        ? natureBuckets
        : internalBuckets.length > 0
          ? internalBuckets
          : activeNature && activeNature !== "all"
            ? [activeNature]
            : [],
    [natureBuckets, internalBuckets, activeNature],
  );
  const effectiveKind = controlled ? kindFilter : internalKind;
  const effectiveBalance = controlled ? balanceFilter : internalBalance;
  const effectiveSort = controlled ? sortId : internalSort;
  const effectiveExpanded = expanded ?? internalExpanded;

  const setSearch = (value: string) => {
    if (onSearchChange) onSearchChange(value);
    else setInternalSearch(value);
  };
  const setBuckets = (buckets: CoaRootBucket[]) => {
    if (onNatureBucketsChange) {
      onNatureBucketsChange(buckets);
    } else {
      setInternalBuckets(buckets);
      if (buckets.length === 1) onSelectNature?.(buckets[0]!);
      else if (buckets.length === 0) onSelectNature?.("all");
    }
  };
  const setKind = (value: CoaKindFilter) => {
    if (onKindFilterChange) onKindFilterChange(value);
    else setInternalKind(value);
  };
  const setBalance = (value: CoaBalanceFilter) => {
    if (onBalanceFilterChange) onBalanceFilterChange(value);
    else setInternalBalance(value);
  };
  const setSort = (value: CoaSortId) => {
    if (onSortIdChange) onSortIdChange(value);
    else setInternalSort(value);
  };
  const setExpandedAll = (value: boolean) => {
    const next: ExpandedState = value ? true : {};
    if (onExpandedChange) onExpandedChange(next);
    else setInternalExpanded(next);
  };

  const tree = React.useMemo(
    () =>
      buildCoaTreeWithRollups(groups, { trialBalanceRows, includeArchived }),
    [groups, trialBalanceRows, includeArchived],
  );

  const ctx = React.useMemo<PruneContext>(
    () => ({
      query: effectiveSearch.trim().toLowerCase(),
      natureSet: effectiveBuckets.length > 0 ? new Set(effectiveBuckets) : null,
      kindFilter: effectiveKind,
      balanceFilter: effectiveBalance,
    }),
    [effectiveSearch, effectiveBuckets, effectiveKind, effectiveBalance],
  );

  const data = React.useMemo<CoaGridRow[]>(
    () =>
      tree.roots
        .map((root) => pruneGroup(root, ctx, effectiveSort))
        .filter((row): row is CoaGridRow => row !== null),
    [tree.roots, ctx, effectiveSort],
  );

  const visibleLedgers = React.useMemo(() => flattenLedgers(data), [data]);

  const totals = React.useMemo(() => {
    let debit = new Decimal(0);
    let credit = new Decimal(0);
    for (const ledger of visibleLedgers) {
      debit = debit.plus(ledger.closingDr || "0");
      credit = credit.plus(ledger.closingCr || "0");
    }
    return { debit: debit.toFixed(2), credit: credit.toFixed(2) };
  }, [visibleLedgers]);

  const hasActiveFilters =
    effectiveSearch.trim().length > 0 ||
    effectiveBuckets.length > 0 ||
    effectiveKind !== "all" ||
    effectiveBalance !== "all";

  const clearAll = () => {
    setSearch("");
    setBuckets([]);
    onSelectNature?.("all");
    setKind("all");
    setBalance("all");
  };

  const columns = React.useMemo<
    ColumnDef<DataGridFeatures, CoaGridRow, unknown>[]
  >(() => {
    const cols: ColumnDef<DataGridFeatures, CoaGridRow, unknown>[] = [
      {
        id: "account",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Account / Group" />
        ),
        meta: { skeleton: <Skeleton className="h-4 w-40" /> },
        cell: ({ row }) => {
          const dataRow = row.original;
          const isGroup = dataRow.kind === "group";
          const locked =
            !isGroup &&
            dataRow.ledgerNode &&
            (dataRow.ledgerNode.ledger.isSystem ||
              dataRow.ledgerNode.ledger.isPredefined);
          return (
            <div className="flex min-w-0 items-center gap-1.5 py-0.5">
              <DataGridTableRowExpand row={row} />
              {isGroup ? (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => row.toggleExpanded()}
                  className="h-auto min-w-0 truncate px-0 text-left text-sm font-semibold text-foreground hover:bg-transparent hover:text-primary"
                  title={dataRow.name}
                >
                  {dataRow.name}
                </Button>
              ) : management ? (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() =>
                    dataRow.ledgerNode &&
                    management.onViewVouchers({
                      ledger: dataRow.ledgerNode.ledger,
                      groupName: dataRow.ledgerNode.ledger.groupName ?? "",
                    })
                  }
                  className="h-auto min-w-0 truncate px-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:text-primary hover:underline"
                  title={dataRow.name}
                >
                  {dataRow.name}
                </Button>
              ) : (
                <Link
                  href={`/reports/ledger?account=${dataRow.id}`}
                  className="min-w-0 truncate text-sm font-medium text-foreground transition-colors hover:text-primary hover:underline"
                  title={dataRow.name}
                >
                  {dataRow.name}
                </Link>
              )}
              {dataRow.code && (
                <Badge variant="outline" size="xs" className="shrink-0">
                  {dataRow.code}
                </Badge>
              )}
              {isGroup ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {dataRow.subtreeLedgerCount}{" "}
                  {dataRow.subtreeLedgerCount === 1 ? "ledger" : "ledgers"}
                </span>
              ) : (
                <>
                  {dataRow.ledgerNode?.ledger.isParty && (
                    <Badge variant="info-light" size="xs" className="shrink-0">
                      Party
                    </Badge>
                  )}
                  {dataRow.ledgerNode?.ledger.isArchived && (
                    <Badge
                      variant="warning-light"
                      size="xs"
                      className="shrink-0"
                    >
                      Archived
                    </Badge>
                  )}
                  {locked && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <LockIcon aria-hidden="true" className="size-3" />
                      Built in
                    </span>
                  )}
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 360,
        minSize: 220,
      },
      {
        id: "nature",
        accessorFn: (row) => row.nature,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Nature" />
        ),
        meta: { skeleton: <Skeleton className="h-5 w-16 rounded-full" /> },
        cell: ({ row }) => (
          <Badge variant={natureBadgeVariant(row.original.nature)} size="xs">
            {natureLabel(row.original.nature)}
          </Badge>
        ),
        enableSorting: false,
        size: 110,
      },
    ];

    if (management) {
      cols.push({
        id: "type",
        accessorFn: (row) =>
          row.kind === "group"
            ? "Group"
            : (row.ledgerNode?.ledger.ledgerKind ?? "general"),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Type" />
        ),
        meta: { skeleton: <Skeleton className="h-5 w-16 rounded-full" /> },
        cell: ({ row }) => {
          if (row.original.kind === "group") {
            return (
              <span className="text-xs text-muted-foreground">
                Group · {row.original.directLedgerCount} direct
              </span>
            );
          }
          const kind = row.original.ledgerNode?.ledger.ledgerKind ?? "general";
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
        size: 140,
      });
    }

    cols.push(
      {
        id: "opening",
        accessorFn: (row) => row.openingSignedDr,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title={m.openingCol} />
        ),
        meta: {
          headerClassName: "text-end [&>div]:justify-end",
          cellClassName: "text-end tabular-nums",
          skeleton: <Skeleton className="ml-auto h-4 w-24" />,
        },
        cell: ({ row }) => (
          <BalanceCell
            signedDr={row.original.openingSignedDr}
            displaySide={
              new Decimal(row.original.openingSignedDr).lt(0) ? "Cr" : "Dr"
            }
          />
        ),
        size: 150,
      },
    );

    if (showPeriodColumns) {
      cols.push(
        {
          id: "periodDr",
          accessorFn: (row) => row.periodDr,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title={m.periodDrCol} />
          ),
          meta: {
            headerClassName: "text-end [&>div]:justify-end",
            cellClassName: "text-end tabular-nums",
            skeleton: <Skeleton className="ml-auto h-4 w-24" />,
          },
          cell: ({ row }) => {
            const value = new Decimal(row.original.periodDr || "0");
            return value.isZero() ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <Money value={value.abs().toFixed(2)} alignRight={false} />
            );
          },
          size: 140,
        },
        {
          id: "periodCr",
          accessorFn: (row) => row.periodCr,
          header: ({ column }) => (
            <DataGridColumnHeader column={column} title={m.periodCrCol} />
          ),
          meta: {
            headerClassName: "text-end [&>div]:justify-end",
            cellClassName: "text-end tabular-nums",
            skeleton: <Skeleton className="ml-auto h-4 w-24" />,
          },
          cell: ({ row }) => {
            const value = new Decimal(row.original.periodCr || "0");
            return value.isZero() ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <Money value={value.abs().toFixed(2)} alignRight={false} />
            );
          },
          size: 140,
        },
      );
    }

    cols.push(
      {
        id: "closing",
        accessorFn: (row) => row.closingSignedDr,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title={m.closingCol} />
        ),
        meta: {
          headerClassName: "text-end [&>div]:justify-end",
          cellClassName: "text-end tabular-nums",
          skeleton: <Skeleton className="ml-auto h-4 w-28" />,
        },
        cell: ({ row }) => (
          <BalanceCell
            signedDr={row.original.closingSignedDr}
            displaySide={row.original.displaySide}
            strong={row.original.kind === "group"}
          />
        ),
        size: 160,
      },
      {
        id: "actions",
        accessorFn: () => "",
        header: "",
        enableSorting: false,
        meta: {
          headerClassName: "text-end [&>div]:justify-end",
          cellClassName: "text-end",
          skeleton: <Skeleton className="ml-auto h-8 w-20" />,
        },
        cell: ({ row }) => {
          const dataRow = row.original;
          if (management && canWrite) {
            if (dataRow.kind === "group" && dataRow.groupNode) {
              const group = dataRow.groupNode.group;
              return (
                <div className="flex items-center justify-end gap-1">
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Actions for ${group.name}`}
                        >
                          <MoreHorizontalIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        </Button>
                      }
                    />
                    <MenuPopup align="end" className="w-48">
                      <MenuItem
                        onClick={() => management.onAddLedgerInGroup(group)}
                      >
                        <PlusIcon aria-hidden="true" className="size-3.5" />
                        Add ledger here
                      </MenuItem>
                      <MenuItem
                        onClick={() => management.onAddSubGroup(group)}
                      >
                        <PlusIcon aria-hidden="true" className="size-3.5" />
                        Add sub-group
                      </MenuItem>
                      {!group.isPredefined && (
                        <>
                          <MenuSeparator />
                          <MenuItem
                            onClick={() => management.onEditGroup(group)}
                          >
                            <EditIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            Edit group
                          </MenuItem>
                          <MenuItem
                            onClick={() => management.onMoveGroup(group)}
                          >
                            <ListTreeIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            Move group
                          </MenuItem>
                          <MenuItem
                            onClick={() => management.onArchiveGroup(group)}
                          >
                            {group.archivedAt
                              ? "Restore group"
                              : "Archive group"}
                          </MenuItem>
                        </>
                      )}
                    </MenuPopup>
                  </Menu>
                </div>
              );
            }
            if (dataRow.kind === "ledger" && dataRow.ledgerNode) {
              const ledger = dataRow.ledgerNode.ledger;
              const groupId = dataRow.ledgerNode.groupId;
              const locked = ledger.isSystem || ledger.isPredefined;
              const grpObj = groups.find((g) => g.id === groupId);
              const canMerge = Boolean(
                grpObj?.ledgers.some(
                  (candidate) =>
                    candidate.id !== ledger.id &&
                    !candidate.isSystem &&
                    !candidate.isPredefined,
                ),
              );
              return (
                <div className="flex items-center justify-end gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    aria-label={`View vouchers for ${ledger.name}`}
                    onClick={() =>
                      management.onViewVouchers({
                        ledger,
                        groupName: ledger.groupName ?? "",
                      })
                    }
                  >
                    Vouchers
                  </Button>
                  {!locked && (
                    <Menu>
                      <MenuTrigger
                        render={
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label={`More actions for ${ledger.name}`}
                          >
                            <MoreHorizontalIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </Button>
                        }
                      />
                      <MenuPopup align="end" className="w-52">
                        <MenuItem
                          onClick={() =>
                            management.onEditLedger(ledger, groupId)
                          }
                        >
                          <EditIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          Edit account
                        </MenuItem>
                        <MenuItem
                          onClick={() =>
                            management.onMoveLedger(ledger, groupId)
                          }
                        >
                          <ListTreeIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          Move to group
                        </MenuItem>
                        {!ledger.isParty && (
                          <MenuItem
                            onClick={() =>
                              management.onEditOpeningBalance(ledger)
                            }
                          >
                            <EditIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            Opening balance
                          </MenuItem>
                        )}
                        <MenuItem
                          disabled={!canMerge}
                          onClick={() =>
                            management.onMergeLedger(ledger, groupId)
                          }
                        >
                          Merge into another
                        </MenuItem>
                        {management.onToggleArchiveLedger &&
                          !ledger.isParty && (
                            <MenuItem
                              onClick={() =>
                                management.onToggleArchiveLedger?.(ledger)
                              }
                            >
                              {ledger.isArchived
                                ? "Restore account"
                                : "Archive account"}
                            </MenuItem>
                          )}
                        <MenuSeparator />
                        <MenuItem
                          className="text-destructive"
                          onClick={() =>
                            management.onDeleteLedger(ledger)
                          }
                        >
                          <TrashIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                          Delete account
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  )}
                  {locked && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <LockIcon aria-hidden="true" className="size-3" />
                      Built in
                    </span>
                  )}
                </div>
              );
            }
            return null;
          }
          if (dataRow.kind === "ledger") {
            return (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                render={<Link href={`/reports/ledger?account=${dataRow.id}`} />}
              >
                <span>{m.viewLedger}</span>
                <ExternalLinkIcon aria-hidden="true" className="size-3" />
              </Button>
            );
          }
          return null;
        },
        size: 170,
        minSize: 120,
      },
    );

    return cols;
  }, [management, canWrite, groups, showPeriodColumns, m]);

  const table = useTable({
    features: dataGridFeatures,
    data,
    columns,
    getRowId: (row) => `${row.kind}:${row.id}`,
    getSubRows: (row) => row.subRows,
    getRowCanExpand: (row) => row.original.kind === "group",
    manualPagination: true,
    rowCount: data.length,
    state: {
      expanded: ctx.query ? true : effectiveExpanded,
    },
    onExpandedChange: (updater) => {
      const next =
        typeof updater === "function"
          ? updater(effectiveExpanded)
          : updater;
      if (onExpandedChange) onExpandedChange(next);
      else setInternalExpanded(next);
    },
  });

  const recordCount = data.length;

  if (!hideFilterBar) {
    // Standalone (report) mode keeps its own Polaris filter bar.
  }

  const grid = (
    <FramePanel className="overflow-hidden p-0">
      {data.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
          <ListTreeIcon
            aria-hidden="true"
            className="size-8 text-muted-foreground"
          />
          <p className="text-sm font-medium text-foreground">
            No matching account groups or ledgers
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Adjust your search or filters, try a different nature, or toggle
            zero-balance accounts to inspect the full tree.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={clearAll}
            >
              Reset filters
            </Button>
            {management && canWrite ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const first = groups[0];
                  if (first) management.onAddSubGroup(first);
                }}
              >
                <PlusIcon aria-hidden="true" />
                Add group
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                render={<Link href={emptyCtaHref} />}
              >
                Manage Chart of Accounts
              </Button>
            )}
          </div>
        </div>
      ) : (
        <DataGrid
          table={table}
          recordCount={recordCount}
          onRowClick={(row) => {
            if (row.kind === "ledger" && management && row.ledgerNode) {
              management.onViewVouchers({
                ledger: row.ledgerNode.ledger,
                groupName: row.ledgerNode.ledger.groupName ?? "",
              });
            }
          }}
          tableLayout={{
            dense: true,
            headerSticky: true,
            columnsResizable: true,
            columnsVisibility: true,
            rowBorder: true,
            headerBackground: true,
          }}
          emptyMessage="No matching account groups or ledgers"
        >
          <DataGridContainer border={false}>
            <DataGridScrollArea>
              <DataGridTable
                footerContent={
                  <DataGridTableFootRow>
                    {table.getVisibleLeafColumns().map((column) => {
                      if (column.id === "account") {
                        return (
                          <DataGridTableFootRowCell
                            key={column.id}
                            column={column}
                            className="font-medium"
                          >
                            Total ({visibleLedgers.length}{" "}
                            {visibleLedgers.length === 1
                              ? "ledger"
                              : "ledgers"})
                          </DataGridTableFootRowCell>
                        );
                      }
                      if (column.id === "closing") {
                        return (
                          <DataGridTableFootRowCell
                            key={column.id}
                            column={column}
                            className="text-end font-medium tabular-nums"
                          >
                            Dr ₹{totals.debit} · Cr ₹{totals.credit}
                          </DataGridTableFootRowCell>
                        );
                      }
                      return (
                        <DataGridTableFootRowCell
                          key={column.id}
                          column={column}
                        />
                      );
                    })}
                  </DataGridTableFootRow>
                }
              />
            </DataGridScrollArea>
          </DataGridContainer>
        </DataGrid>
      )}
    </FramePanel>
  );

  if (hideFilterBar) return grid;

  return (
    <div className="flex flex-col gap-3">
      <TableFilterBar
        search={effectiveSearch}
        onSearchChange={setSearch}
        searchPlaceholder="Search groups, ledgers, or codes…"
        searchAriaLabel="Search account groups and ledgers"
        sortOptions={COA_SORT_OPTIONS.map((opt) => ({
          id: opt.id,
          label: opt.label,
          columnId: "account",
          direction:
            opt.id === "name-desc"
              ? ("desc" as const)
              : ("asc" as const),
        }))}
        sortValue={effectiveSort}
        onSortChange={(nextId) => setSort(nextId as CoaSortId)}
        hasActiveFilters={hasActiveFilters}
        onClearAll={clearAll}
        pills={
          <div className="flex flex-wrap items-center gap-1.5">
            <FilterPill
              label="Nature"
              options={[
                {
                  value: "assets",
                  label: m.assets,
                  count: tree.summaries.assets.ledgerCount,
                },
                {
                  value: "liabilities",
                  label: m.liabilities,
                  count: tree.summaries.liabilities.ledgerCount,
                },
                {
                  value: "equity",
                  label: m.equity,
                  count: tree.summaries.equity.ledgerCount,
                },
                {
                  value: "income",
                  label: m.income,
                  count: tree.summaries.income.ledgerCount,
                },
                {
                  value: "expenses",
                  label: m.expenses,
                  count: tree.summaries.expenses.ledgerCount,
                },
              ]}
              selectedValues={effectiveBuckets}
              onSelectedValuesChange={(vals) =>
                setBuckets(vals as CoaRootBucket[])
              }
            />
            <FilterPill
              label="Type"
              mode="single"
              value={effectiveKind}
              onValueChange={(value) => setKind(value as CoaKindFilter)}
              options={[
                { value: "all", label: "All types" },
                { value: "general", label: "Ledger" },
                { value: "customer", label: "Customer" },
                { value: "supplier", label: "Supplier" },
              ]}
            />
            <FilterPill
              label="Balance"
              mode="single"
              value={effectiveBalance}
              onValueChange={(value) =>
                setBalance(value as CoaBalanceFilter)
              }
              options={[
                { value: "all", label: "All balances" },
                { value: "nonzero", label: "Non-zero only" },
                { value: "zero", label: "Zero only" },
              ]}
            />
          </div>
        }
        rightControls={
          <div className="flex flex-wrap items-center gap-2">
            {(trialBalanceRows?.length ?? 0) > 0 && (
              <Badge variant="success-light">
                {m.varianceLabel}: ₹{tree.varianceDr}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setExpandedAll(true)}
            >
              {m.expandAll}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setExpandedAll(false)}
            >
              {m.collapseAll}
            </Button>
          </div>
        }
      />
      {grid}
    </div>
  );
}
