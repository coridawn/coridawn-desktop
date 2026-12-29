"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatVoucherType } from "@coridawn/contracts";
import { Money } from "@coridawn/ui/components/ui/money";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "@coridawn/ui/components/ui/menu";
import {
  PlusIcon,
  FileTextIcon,
  ReceiptIcon,
  EyeIcon,
  DownloadIcon,
} from "@coridawn/ui/components/ui/icons";
import { getAddEntryMenuItems, type RouteContext } from "@/config/navigation";
import { getNavEntryMeta, getPageCreateAction } from "@/config/nav-manifest";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  invalidateGridResource,
  type DataGridCacheConfig,
  type DataGridColumnDef,
  type GridResult,
} from "@coridawn/ui/components/data-grid";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@coridawn/ui/components/patterns/saved-view-tabs";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import { AccountGroupCombobox } from "@/components/patterns/account-group-combobox";
import {
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { useCompanyHandle, useCompanyHref } from "@/lib/company-urls";
import { getVouchersAction } from "@/app/(shell)/vouchers/actions";
import { SceneHeader } from "@/components/shell/scene-header";
import { toUserFriendlyError } from "@/lib/safe-error";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";

/** One row of the day book. Money stays a decimal string all the way to the cell. */
export type EntryRow = {
  id: string;
  voucherNumber: string;
  date: string;
  voucherType: string;
  partyName: string | null;
  narration: string | null;
  referenceNo: string | null;
  status: string;
  totalAmount: string;
  groupIds?: string[];
};

export interface EntriesGridProps {
  rows: EntryRow[];
  accountGroups?: AccountGroupRow[];
  error?: string | null;
  /** Manifest entry ID owning this screen (defaults to "accounting.entries"). */
  navId?: string;
  /** When set, locks this page to a single voucher type and hides the cross-type tab strip. */
  lockedVoucherType?:
    "sales" | "receipt" | "credit_note" | "purchase" | "payment" | "debit_note";
  /** Base path for detail links (e.g. "/sales/invoices" or "/vouchers"). */
  detailBasePath?: string;
  /** Optional header slot next to H1 (e.g. StarToggle). */
  headerSlot?: React.ReactNode;
}

const ENTRIES_TABLE_COLUMNS: ManagedColumnMeta[] = [
  {
    id: "voucherNumber",
    label: "Number",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 130,
    minWidth: 116,
  },
  {
    id: "date",
    label: "Date",
    defaultVisible: true,
    defaultWidth: 102,
    minWidth: 94,
  },
  {
    id: "voucherType",
    label: "Type",
    defaultVisible: true,
    defaultWidth: 104,
    minWidth: 94,
  },
  {
    id: "partyName",
    label: "Party",
    defaultVisible: true,
    defaultWidth: 172,
    minWidth: 136,
  },
  {
    id: "referenceNo",
    label: "Reference",
    defaultVisible: false,
    defaultWidth: 124,
    minWidth: 104,
  },
  {
    id: "narration",
    label: "Note",
    defaultVisible: true,
    defaultWidth: 96,
    minWidth: 88,
  },
  {
    id: "totalAmount",
    label: "Amount",
    defaultVisible: true,
    defaultWidth: 140,
    minWidth: 128,
  },
  {
    id: "status",
    label: "Status",
    defaultVisible: true,
    defaultWidth: 112,
    minWidth: 104,
  },
  {
    id: "actions",
    label: "Actions",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 44,
  },
];

export function EntriesGrid({
  rows,
  accountGroups = [],
  error,
  navId = "accounting.entries",
  lockedVoucherType,
  detailBasePath = "/vouchers",
  headerSlot,
}: EntriesGridProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const initialTypeParam = searchParams?.get("type");
  const companyHandle = useCompanyHandle() ?? "default";
  const hrefFor = useCompanyHref(companyHandle);

  const isSectionScoped = Boolean(lockedVoucherType);
  const navMeta = useMemo(() => {
    try {
      return getNavEntryMeta(navId);
    } catch {
      return {
        title: "All transactions",
        description:
          "Complete voucher daybook across sales, purchases, receipts, and journals.",
      };
    }
  }, [navId]);

  const pageCreateAction = useMemo(() => getPageCreateAction(navId), [navId]);

  const tabFromType = (raw: string | null): string => {
    if (isSectionScoped) return "all";
    if (raw === "sales") return "sales";
    if (raw === "purchases" || raw === "purchase") return "purchase";
    if (
      raw === "receipt" ||
      raw === "payment" ||
      raw === "journal" ||
      raw === "credit_note" ||
      raw === "debit_note"
    ) {
      return raw;
    }
    return "all";
  };

  const [activeTab, setActiveTab] = useState(() =>
    tabFromType(initialTypeParam),
  );
  useEffect(() => {
    if (!isSectionScoped) {
      setActiveTab(tabFromType(initialTypeParam));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTypeParam, isSectionScoped]);

  const [groupFilterId, setGroupFilterId] = useState("");
  const [includeSubgroups, setIncludeSubgroups] = useState(true);
  const colMgr = usePersistedTableColumns({
    tableKey: isSectionScoped ? `entries:${navId}` : "entries",
    columns: ENTRIES_TABLE_COLUMNS,
  });

  useAssistantPageContext({
    pathname: detailBasePath,
    pageTitle: navMeta.title,
    module: "vouchers",
    visibleSummary: {
      viewTab: activeTab,
      visibleEntries: rows.length,
      draftCount: rows.filter((r) => r.status === "draft").length,
    },
  });

  const draftCount = useMemo(
    () => rows.filter((r) => r.status === "draft").length,
    [rows],
  );

  const builtInTabs: SavedViewTabItem[] = useMemo(() => {
    if (isSectionScoped) {
      return [
        {
          id: "all",
          label: `All ${navMeta.title.toLowerCase()}`,
          count: rows.length,
        },
        { id: "draft", label: "Drafts", count: draftCount },
      ];
    }
    return [
      { id: "all", label: "All transactions", count: rows.length },
      { id: "sales", label: "Sales" },
      { id: "purchase", label: "Purchases" },
      { id: "receipt", label: "Money in" },
      { id: "payment", label: "Money out" },
      { id: "journal", label: "Adjustments" },
      { id: "draft", label: "Drafts", count: draftCount },
    ];
  }, [isSectionScoped, navMeta.title, rows.length, draftCount]);

  const tabs: SavedViewTabItem[] = useMemo(
    () => [
      ...builtInTabs,
      ...colMgr.savedViews.map((v) => ({
        id: v.id,
        label: v.label,
        isCustom: true,
      })),
    ],
    [builtInTabs, colMgr.savedViews],
  );

  const groupFilterIds = useMemo(() => {
    if (!groupFilterId) return null;
    if (!includeSubgroups) return new Set([groupFilterId]);
    const allowed = new Set<string>([groupFilterId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const g of accountGroups) {
        if (g.parentId && allowed.has(g.parentId) && !allowed.has(g.id)) {
          allowed.add(g.id);
          grew = true;
        }
      }
    }
    return allowed;
  }, [accountGroups, groupFilterId, includeSubgroups]);

  const rowFilter = useCallback(
    (r: EntryRow): boolean => {
      if (lockedVoucherType) {
        if (lockedVoucherType === "purchase") {
          if (r.voucherType !== "purchase" && r.voucherType !== "purchases") {
            return false;
          }
        } else if (r.voucherType !== lockedVoucherType) {
          return false;
        }
      }
      if (groupFilterIds) {
        if (!(r.groupIds ?? []).some((gid) => groupFilterIds.has(gid))) {
          return false;
        }
      }
      if (activeTab === "draft") {
        return r.status === "draft";
      }
      if (!isSectionScoped && activeTab !== "all") {
        if (activeTab === "purchase") {
          return r.voucherType === "purchase" || r.voucherType === "purchases";
        }
        return r.voucherType === activeTab;
      }
      return true;
    },
    [lockedVoucherType, groupFilterIds, activeTab, isSectionScoped],
  );

  const downloadExport = useCallback((subset: EntryRow[]) => {
    const headers = [
      "Number",
      "Date",
      "Type",
      "Party",
      "Note",
      "Amount",
      "Status",
    ];
    const dataMatrix = subset.map((r) => [
      r.voucherNumber,
      r.date,
      formatVoucherType(r.voucherType, "founder"),
      r.partyName ?? "",
      r.narration ?? r.referenceNo ?? "",
      r.totalAmount,
      r.status,
    ]);
    const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const initialGridResult = useMemo<GridResult<EntryRow>>(
    () => ({
      rows,
      nextCursor: null,
      total: rows.length,
      totalEstimated: false,
      aggregates: {},
      groups: [],
    }),
    [rows],
  );

  const cacheConfig = useMemo<DataGridCacheConfig<EntryRow>>(
    () => ({
      resourceKey: isSectionScoped ? `vouchers:${navId}` : "vouchers:all",
      tenantKey: companyHandle,
      staleTimeMs: 30_000,
      refetchIntervalMs: 120_000,
      refetchOnWindowFocus: true,
      initialData: initialGridResult,
      fetcher: async () => {
        const res = await getVouchersAction({
          voucherType: lockedVoucherType,
          page: 1,
          pageSize: 200,
        });
        if (!res.ok) {
          throw new Error(res.error ?? "Failed to refresh vouchers");
        }
        const mapped: EntryRow[] = res.data.vouchers.map((v) => ({
          id: v.id,
          voucherNumber: v.voucherNumber,
          date: v.date,
          voucherType: v.voucherType,
          partyName: v.partyName,
          narration: v.narration,
          referenceNo: v.referenceNo,
          status: v.status,
          totalAmount: v.totalAmount,
          groupIds: res.data.voucherGroupIds[v.id] ?? [],
        }));
        return {
          rows: mapped,
          nextCursor: null,
          total: mapped.length,
          totalEstimated: false,
          aggregates: {},
          groups: [],
        };
      },
    }),
    [
      isSectionScoped,
      navId,
      companyHandle,
      initialGridResult,
      lockedVoucherType,
    ],
  );

  const columns = useMemo<DataGridColumnDef<EntryRow>[]>(
    () => [
      {
        id: "voucherNumber",
        accessorKey: "voucherNumber",
        label: "Number",
        header: "Number",
        size: 130,
        minSize: 116,
        pin: "left",
        reference: {
          entity: "voucher",
          getId: (row) => row.id,
          getHref: (row) => `${detailBasePath}/${row.id}`,
          cellLabel: (row) => `Open voucher ${row.voucherNumber}`,
        },
        cell: ({ row }) => (
          <Link
            href={`${detailBasePath}/${row.original.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-foreground hover:underline tabular-nums"
          >
            {row.original.voucherNumber}
          </Link>
        ),
        meta: { headerTitle: "Number", dataType: "reference", stickyOnMobile: true },
      },
      {
        id: "date",
        accessorKey: "date",
        label: "Date",
        header: "Date",
        cell: ({ row }) => <DateText value={row.original.date} />,
        size: 102,
        minSize: 94,
        meta: { headerTitle: "Date", dataType: "date" },
      },
      ...(!isSectionScoped
        ? [
            {
              id: "voucherType",
              accessorFn: (row: EntryRow) =>
                formatVoucherType(row.voucherType, "founder"),
              label: "Type",
              header: "Type",
              cell: ({ row }: { row: { original: EntryRow } }) => (
                <span className="text-sm">
                  {formatVoucherType(row.original.voucherType, "founder")}
                </span>
              ),
              size: 124,
              minSize: 108,
              meta: { headerTitle: "Type", dataType: "enum" as const },
            },
          ]
        : []),
      {
        id: "partyName",
        accessorFn: (row) => row.partyName ?? "",
        label:
          lockedVoucherType === "purchase"
            ? "Supplier"
            : lockedVoucherType === "sales"
              ? "Customer"
              : "Party",
        header:
          lockedVoucherType === "purchase"
            ? "Supplier"
            : lockedVoucherType === "sales"
              ? "Customer"
              : "Party",
        reference: {
          entity: "party",
          variant: "inline",
          getHref: (row) => {
            if (!row.partyName) return null;
            const sideParam =
              lockedVoucherType === "purchase" ? "&side=creditor" : "";
            return hrefFor(
              `/parties?q=${encodeURIComponent(row.partyName)}${sideParam}`,
            );
          },
          columnHref: hrefFor(
            lockedVoucherType === "purchase"
              ? "/purchases/suppliers"
              : lockedVoucherType === "sales"
                ? "/sales/customers"
                : "/parties",
          ),
          cellLabel: (row) =>
            row.partyName ? `Open ${row.partyName}` : "Open party",
          columnLabel:
            lockedVoucherType === "purchase"
              ? "Open Suppliers"
              : lockedVoucherType === "sales"
                ? "Open Customers"
                : "Open Parties register",
        },
        cell: ({ row }) => (
          <span className="truncate block">
            {row.original.partyName ?? "—"}
          </span>
        ),
        size: 196,
        minSize: 148,
        meta: {
          headerTitle:
            lockedVoucherType === "purchase"
              ? "Supplier"
              : lockedVoucherType === "sales"
                ? "Customer"
                : "Party",
          dataType: "party",
        },
      },
      {
        id: "referenceNo",
        accessorFn: (row) => row.referenceNo ?? "",
        label: "Reference",
        header: "Reference",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-muted-foreground truncate block">
            {row.original.referenceNo || "—"}
          </span>
        ),
        size: 130,
        meta: { headerTitle: "Reference", dataType: "text" },
      },
      {
        id: "narration",
        accessorFn: (row) => row.narration ?? row.referenceNo ?? "",
        label: "Note",
        header: "Note",
        hiddenByDefault: isSectionScoped,
        cell: ({ row }) => (
          <span className="text-muted-foreground truncate block">
            {row.original.narration ?? row.original.referenceNo ?? "—"}
          </span>
        ),
        size: 140,
        minSize: 100,
        meta: { headerTitle: "Note", dataType: "note" },
      },
      {
        id: "totalAmount",
        accessorFn: (row) => row.totalAmount,
        label: "Amount",
        header: "Amount",
        cell: ({ row }) => <Money value={row.original.totalAmount} tabular />,
        size: 140,
        minSize: 128,
        aggregate: "sum",
        meta: {
          headerTitle: "Amount",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "status",
        accessorKey: "status",
        label: "Status",
        header: "Status",
        cell: ({ row }) => {
          const statusTitle =
            row.original.status === "posted"
              ? "Posted"
              : row.original.status === "reversed" ||
                  row.original.status === "cancelled"
                ? "Cancelled"
                : row.original.status === "amended"
                  ? "Amended"
                  : "Draft";
          return (
            <Badge
              className="shrink-0 whitespace-nowrap"
              variant={
                statusTitle === "Posted"
                  ? "success-light"
                  : statusTitle === "Cancelled"
                    ? "destructive-light"
                    : "secondary"
              }
            >
              {statusTitle}
            </Badge>
          );
        },
        size: 112,
        minSize: 104,
        meta: { headerTitle: "Status", dataType: "status" },
      },
      {
        id: "actions",
        label: "Actions",
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        size: 44,
        minSize: 40,
        maxSize: 48,
        cell: ({ row }) => (
          <Button
            variant="tertiary"
            size="icon"
            className="opacity-0 pointer-events-none transition-opacity duration-fast group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto"
            render={<Link href={`${detailBasePath}/${row.original.id}`} />}
            aria-label="View transaction"
            onClick={(e) => e.stopPropagation()}
          >
            <EyeIcon
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        ),
        meta: { headerTitle: "Actions", resizable: false },
      },
    ],
    [detailBasePath, hrefFor],
  );

  const hasActiveFilters =
    activeTab !== "all" || Boolean(groupFilterId);

  const emptyCreateLabel = pageCreateAction?.pageButtonLabel ?? "Add entry";
  const emptyCreateHref = pageCreateAction?.href ?? "/sales/invoices/new";

  return (
    <div className="flex flex-col gap-5">
      <SceneHeader
        variant="index"
        title={navMeta.title}
        description={navMeta.description}
        hideStarToggle={Boolean(headerSlot)}
        badge={headerSlot}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UniversalImportDialog
              entityType="vouchers"
              triggerLabel="Import"
              onSuccess={() => {
                invalidateGridResource("vouchers");
                router.refresh();
              }}
            />
            {isSectionScoped && pageCreateAction ? (
              <Button
                primaryCta
                size="md"
                className="gap-1.5"
                render={<Link href={pageCreateAction.href} />}
              >
                <PlusIcon aria-hidden="true" />
                {pageCreateAction.pageButtonLabel}
              </Button>
            ) : (
              <AddEntryMenu context="all" />
            )}
          </div>
        }
      />

      {error && (
        <Alert variant="error">
          <AlertDescription>
            {toUserFriendlyError(
              error,
              "We could not load transactions right now. Nothing in your books was changed.",
            )}
          </AlertDescription>
          <AlertAction>
            <Button
              onClick={() => startTransition(() => router.refresh())}
              size="sm"
              variant="secondary"
            >
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      <DataGrid
        headerTabs={
          <SavedViewTabs
            tabs={tabs}
            value={activeTab}
            onValueChange={(nextId) => {
              setActiveTab(nextId);
              const applied = colMgr.applyView(nextId);
              if (applied) {
                if (applied.groupId !== undefined) {
                  setGroupFilterId(applied.groupId ?? "");
                }
                if (applied.includeSubgroups !== undefined) {
                  setIncludeSubgroups(applied.includeSubgroups);
                }
              }
            }}
            onSaveView={(name) => {
              const created = colMgr.saveView(name, {
                groupId: groupFilterId || null,
                includeSubgroups,
              });
              setActiveTab(created.id);
            }}
            onRenameView={(id, newName) => colMgr.renameView(id, newName)}
            onDeleteView={(id) => colMgr.deleteView(id)}
          />
        }
        cache={cacheConfig}
        columns={columns}
        rowFilter={rowFilter}
          getRowId={(row) => row.id}
          viewStorageKey={isSectionScoped ? `entries:${navId}` : "entries"}
          exportFileName={`transactions-${new Date().toISOString().slice(0, 10)}`}
          density="comfortable"
          ariaLabel={navMeta.title}
          onRowClick={(row) => router.push(`${detailBasePath}/${row.id}`)}
          features={{
            sorting: true,
            multiSort: true,
            columnResizing: true,
            columnPinning: true,
            columnReordering: true,
            columnVisibility: true,
            stickyHeader: true,
            densityControl: true,
            savedViews: false,
            filterBuilder: true,
            grouping: true,
            rowSelection: true,
            bulkActions: true,
            footerAggregates: true,
            export: true,
            pagination: true,
            virtualize: "auto",
            contextMenu: true,
            mobileCardView: true,
          }}
          bulkActions={[
            {
              id: "export-selected",
              label: "Export selected",
              icon: <DownloadIcon className="size-3.5" aria-hidden="true" />,
              onAction: (selectedRows) => downloadExport(selectedRows),
            },
          ]}
          toolbarExtra={
            accountGroups.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-36">
                  <AccountGroupCombobox
                    groups={accountGroups}
                    value={groupFilterId}
                    size="sm"
                    allowAllOption
                    allOptionLabel="All groups"
                    allowCreateGroup={false}
                    ariaLabel="Filter transactions by account group"
                    onValueChange={(id) => setGroupFilterId(id)}
                  />
                </div>
                {groupFilterId && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                    <Switch
                      aria-label="Include sub-groups"
                      checked={includeSubgroups}
                      onCheckedChange={(checked) =>
                        setIncludeSubgroups(Boolean(checked))
                      }
                    />
                    <span>Include sub-groups</span>
                  </label>
                )}
              </div>
            ) : undefined
          }
          emptyContent={
            hasActiveFilters ? (
              <EmptyState
                illustration="system-search-empty"
                illustrationSize="sm"
                title="No matching transactions"
                description="No transactions match your active view or group filter."
                primaryAction={
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setActiveTab("all");
                      setGroupFilterId("");
                    }}
                  >
                    Clear view filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                illustration={
                  lockedVoucherType === "credit_note" ||
                  lockedVoucherType === "debit_note"
                    ? "debit-credit-notes-empty"
                    : "sales-invoices-empty"
                }
                icon={ReceiptIcon}
                title="Nothing recorded yet"
                description={navMeta.description}
                primaryAction={
                  <Button
                    render={<Link href={emptyCreateHref} />}
                    size="md"
                    variant="secondary"
                  >
                    {emptyCreateLabel}
                  </Button>
                }
              />
            )
          }
        />
    </div>
  );
}

/**
 * The contextual Add menu driven from src/config/navigation.ts.
 */
function AddEntryMenu({ context }: { context: RouteContext }) {
  const items = getAddEntryMenuItems(context);
  const salesItems = items.filter((i) => i.group === "sales");
  const purchaseItems = items.filter((i) => i.group === "purchases");
  const accountingItems = items.filter((i) => i.group === "accounting");

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button primaryCta size="md" className="gap-1.5">
            <PlusIcon aria-hidden="true" />
            Add entry
          </Button>
        }
      />
      <MenuPopup align="end" className="w-64">
        {context !== "all" ? (
          items.map((item) => (
            <MenuItem key={item.id} render={<Link href={item.href} />}>
              <FileTextIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              {item.label}
            </MenuItem>
          ))
        ) : (
          <>
            <MenuGroup>
              <MenuGroupLabel>Sales</MenuGroupLabel>
              {salesItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Purchases</MenuGroupLabel>
              {purchaseItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Accounting</MenuGroupLabel>
              {accountingItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}
