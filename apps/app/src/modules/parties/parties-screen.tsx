"use client";
"use no memo";

import Link from "next/link";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { companyHref } from "@coridawn/config/handles";
import { extractGstinAddressLines } from "@coridawn/contracts";
import { IndianAddressAutocomplete } from "@/components/integrations/indian-address-autocomplete";
import Decimal from "decimal.js";
import { TDS_TCS_RULES } from "@coridawn/tax";
import { validatePartyCandidate } from "@coridawn/validation";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useDuplicateCheck } from "@/components/duplicates/use-duplicate-check";
import { FormIssue } from "@/components/patterns/form-issue";
import { RecommendedFieldsNudge } from "@/components/patterns/recommended-fields-nudge";
import { CpcAnalysisDefaultsSection } from "@/components/patterns/cpc-defaults-fields";
import { getPartyDefaultOptionsAction } from "@/app/(shell)/items/actions";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import type {
  PartyInput,
  PartyRow,
  PartySide,
} from "@coridawn/services/parties";
import { AccountGroupCombobox } from "@/components/patterns/account-group-combobox";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { IndianStateCombobox } from "@/components/patterns/indian-state-combobox";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  BuildingIcon,
  EditIcon,
  RefreshCwIcon,
  UserIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  ChoiceCard,
  ChoiceCardGroup,
  FormWell,
  ProgressiveChip,
} from "@coridawn/ui/components/ui/progressive-well";
import { useOptionalShell } from "@/components/shell/shell-context";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  DataGrid,
  invalidateGridResource,
  type DataGridCacheConfig,
  type DataGridColumnDef,
  type GridResult,
} from "@coridawn/ui/components/data-grid";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import {
  StatStrip,
  type StatItem,
} from "@coridawn/ui/components/patterns/stat-strip";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import {
  createPartyAction,
  getPartiesAction,
  importPartiesAction,
  mergePartiesAction,
  previewPartiesAction,
  savePartyAction,
  verifyPartyBankAccountAction,
  verifyPartyPanLiveAction,
  verifyPartyUdyamLiveAction,
  type GstinCheck,
} from "@/app/(shell)/parties/actions";
import { useAiFormAutofill } from "@/hooks/use-ai-form-autofill";
import {
  normalizeGstinInput,
  useGstinAutofill,
} from "@/hooks/use-gstin-autofill";
import { normalizeIfscInput, useIfscAutofill } from "@/hooks/use-ifsc-autofill";
import { bulkVerifyPartyGstinsAction } from "@/app/(shell)/gst/actions";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { useCompanyHandle } from "@/lib/company-urls";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";

type PartyUpload = { name: string; text?: string; base64?: string };

function readPartyFile(file: File): Promise<PartyUpload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error("The file could not be read."));
    if (/\.xlsx$/i.test(file.name)) {
      reader.onload = () => {
        const value = String(reader.result ?? "");
        resolve({
          name: file.name,
          base64: value.includes(",")
            ? value.slice(value.indexOf(",") + 1)
            : value,
        });
      };
      reader.readAsDataURL(file);
    } else {
      reader.onload = () =>
        resolve({ name: file.name, text: String(reader.result ?? "") });
      reader.readAsText(file);
    }
  });
}

const PARTIES_TABLE_COLUMNS: ManagedColumnMeta[] = [
  {
    id: "name",
    label: "Party",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 226,
    minWidth: 190,
  },
  {
    id: "classification",
    label: "Account classification",
    defaultVisible: true,
    defaultWidth: 152,
    minWidth: 132,
  },
  {
    id: "side",
    label: "Type",
    defaultVisible: false,
    defaultWidth: 110,
    minWidth: 96,
  },
  {
    id: "gstin",
    label: "GSTIN",
    defaultVisible: false,
    defaultWidth: 170,
    minWidth: 155,
  },
  {
    id: "stateCode",
    label: "State",
    defaultVisible: false,
    defaultWidth: 90,
    minWidth: 76,
  },
  {
    id: "pan",
    label: "PAN",
    defaultVisible: false,
    defaultWidth: 125,
    minWidth: 115,
  },
  {
    id: "phone",
    label: "Phone",
    defaultVisible: true,
    defaultWidth: 128,
    minWidth: 112,
  },
  {
    id: "email",
    label: "Email",
    defaultVisible: false,
    defaultWidth: 190,
    minWidth: 140,
  },
  {
    id: "creditLimit",
    label: "Credit limit",
    defaultVisible: false,
    defaultWidth: 130,
    minWidth: 110,
  },
  {
    id: "creditPeriodDays",
    label: "Credit days",
    defaultVisible: false,
    defaultWidth: 110,
    minWidth: 95,
  },
  {
    id: "msmeCategory",
    label: "MSME category",
    defaultVisible: false,
    defaultWidth: 130,
    minWidth: 110,
  },
  {
    id: "defaultTaxSection",
    label: "Default TDS/TCS",
    defaultVisible: false,
    defaultWidth: 130,
    minWidth: 110,
  },
  {
    id: "openingBalance",
    label: "Opening balance",
    defaultVisible: false,
    defaultWidth: 150,
    minWidth: 130,
  },
  {
    id: "outstanding",
    label: "Balance",
    defaultVisible: true,
    defaultWidth: 140,
    minWidth: 120,
  },
  {
    id: "overdue",
    label: "Overdue",
    defaultVisible: true,
    defaultWidth: 116,
    minWidth: 100,
  },
  {
    id: "lastEntryDate",
    label: "Last entry",
    defaultVisible: true,
    defaultWidth: 116,
    minWidth: 104,
  },
  {
    id: "gstStatus",
    label: "Tags / Status",
    defaultVisible: false,
    defaultWidth: 140,
    minWidth: 110,
  },
  {
    id: "createdAt",
    label: "Created date",
    defaultVisible: false,
    defaultWidth: 130,
    minWidth: 110,
  },
  {
    id: "actions",
    label: "Actions",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 108,
    minWidth: 96,
  },
];

export function PartiesScreen({
  rows,
  accountGroups = [],
  side,
  search: initialSearch,
  asOf: _asOf,
  canWrite,
  initialCreateOpen = false,
  initialGstin,
}: {
  rows: PartyRow[];
  accountGroups?: AccountGroupRow[];
  side: PartySide | "all";
  search: string;
  asOf: string;
  canWrite: boolean;
  initialCreateOpen?: boolean;
  initialGstin?: string;
}) {
  const router = useRouter();
  const companyHandle = useCompanyHandle() ?? "default";
  const hrefFor = React.useCallback(
    (path: string) =>
      companyHref(companyHandle === "default" ? null : companyHandle, path),
    [companyHandle],
  );
  const [editing, setEditing] = useState<PartyRow | null>(null);
  const [createOpen, setCreateOpen] = useState(Boolean(initialCreateOpen));
  const [importOpen, setImportOpen] = useState(false);
  const [bulkVerifySummary, setBulkVerifySummary] = useState<{
    checkedCount: number;
    validCount: number;
    issueCount: number;
  } | null>(null);
  const [bulkVerifying, startBulkVerify] = useTransition();
  const [groupFilterId, setGroupFilterId] = useState("");
  const [includeSubgroups, setIncludeSubgroups] = useState(true);
  const colMgr = usePersistedTableColumns({
    tableKey: "parties",
    columns: PARTIES_TABLE_COLUMNS,
  });
  const [activeTab, setActiveTab] = useState<string>(
    side === "debtor" ? "customers" : side === "creditor" ? "suppliers" : "all",
  );

  useAssistantPageContext({
    pathname: "/parties",
    pageTitle: "Customers & Suppliers",
    module: "parties",
    visibleSummary: {
      activeTab,
      partyCount: rows.length,
      ...(initialSearch ? { searchQuery: initialSearch } : {}),
    },
  });

  const customerCount = rows.filter((r) => r.side === "debtor").length;
  const supplierCount = rows.filter((r) => r.side === "creditor").length;
  const overdueCount = rows.filter((r) =>
    new Decimal(r.overdue).greaterThan(0),
  ).length;

  const builtInTabs = [
    { id: "customers", label: "Customers", count: customerCount },
    { id: "suppliers", label: "Suppliers", count: supplierCount },
    { id: "all", label: "All", count: rows.length },
    { id: "overdue", label: "Overdue", count: overdueCount },
  ];
  const tabs = [
    ...builtInTabs,
    ...colMgr.savedViews.map((v) => ({
      id: v.id,
      label: v.label,
      isCustom: true,
    })),
  ];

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
    (r: PartyRow): boolean => {
      if (activeTab === "customers" && r.side !== "debtor") return false;
      if (activeTab === "suppliers" && r.side !== "creditor") return false;
      if (activeTab === "overdue" && !new Decimal(r.overdue).greaterThan(0))
        return false;
      if (groupFilterIds && !groupFilterIds.has(r.groupId)) return false;
      return true;
    },
    [activeTab, groupFilterIds],
  );

  const visibleRows = useMemo(() => rows.filter(rowFilter), [rows, rowFilter]);

  const exportCsv = useCallback(
    (targetRows: PartyRow[]) => {
      const headers = [
        "Name",
        "Type",
        "Phone",
        "GSTIN",
        "Outstanding",
        "Overdue",
        "Last Entry",
      ];
      const dataMatrix = targetRows.map((r) => [
        r.name,
        r.side === "debtor" ? "Customer" : "Supplier",
        r.phone ?? "",
        r.gstin ?? "",
        r.outstanding,
        r.overdue,
        r.lastEntryDate ?? "",
      ]);
      const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `parties-${activeTab}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [activeTab],
  );

  const initialGridResult = useMemo<GridResult<PartyRow>>(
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

  const cacheConfig = useMemo<DataGridCacheConfig<PartyRow>>(
    () => ({
      resourceKey: "parties",
      tenantKey: companyHandle,
      staleTimeMs: 15_000,
      refetchIntervalMs: 45_000,
      refetchOnWindowFocus: true,
      initialData: initialGridResult,
      fetcher: async () => {
        const res = await getPartiesAction(
          side === "all" ? undefined : side,
          undefined,
          undefined,
        );
        if (!res.ok) {
          throw new Error(res.error ?? "Failed to refresh parties");
        }
        return {
          rows: res.data.rows,
          nextCursor: null,
          total: res.data.rows.length,
          totalEstimated: false,
          aggregates: {},
          groups: [],
        };
      },
    }),
    [companyHandle, initialGridResult, side],
  );

  const columns = useMemo<DataGridColumnDef<PartyRow>[]>(() => {
    const cols: DataGridColumnDef<PartyRow>[] = [
      {
        id: "name",
        accessorFn: (party) => party.name,
        label: "Party",
        header: "Party",
        pin: "left",
        reference: {
          entity: "party",
          getId: (party) => party.accountId,
          getHref: (party) =>
            party.side === "creditor"
              ? `/purchases/suppliers/${party.accountId}`
              : `/sales/customers/${party.accountId}`,
          cellLabel: (party) => `Open party ${party.name}`,
        },
        cell: ({ row }) => {
          const party = row.original;
          const initials =
            party.name
              .split(" ")
              .map((w) => w[0])
              .filter(Boolean)
              .slice(0, 2)
              .join("")
              .toUpperCase() || "PA";
          const secondaryMeta = party.gstin
            ? `${party.side === "debtor" ? "Customer" : "Supplier"} • ${party.gstin}`
            : party.side === "debtor"
              ? "Customer"
              : "Supplier";
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                {initials}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <Link
                  className="font-medium text-foreground hover:underline truncate"
                  title={party.name}
                  href={hrefFor(
                    party.side === "creditor"
                      ? `/purchases/suppliers/${party.accountId}`
                      : `/sales/customers/${party.accountId}`,
                  )}
                  onClick={(e) => e.stopPropagation()}
                >
                  {party.name}
                </Link>
                <span
                  className="truncate text-xs text-muted-foreground"
                  title={secondaryMeta}
                >
                  {secondaryMeta}
                </span>
              </div>
            </div>
          );
        },
        size: 280,
        minSize: 220,
        meta: { headerTitle: "Party", dataType: "party", stickyOnMobile: true },
      },
      {
        id: "classification",
        accessorFn: (party) => party.groupPath,
        label: "Classification",
        header: "Classification",
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate text-xs text-muted-foreground"
            title={row.original.groupPath}
          >
            {row.original.groupPath}
          </span>
        ),
        size: 210,
        minSize: 160,
        meta: { headerTitle: "Classification", dataType: "text" },
      },
      {
        id: "side",
        accessorFn: (party) =>
          party.side === "debtor" ? "Customer" : "Supplier",
        label: "Type",
        header: "Type",
        cell: ({ row }) => (
          <Badge
            variant={
              row.original.side === "debtor" ? "info-light" : "warning-light"
            }
            size="xs"
          >
            {row.original.side === "debtor" ? "Customer" : "Supplier"}
          </Badge>
        ),
        size: 112,
        meta: { headerTitle: "Type", dataType: "enum" },
      },
      {
        id: "gstin",
        accessorFn: (party) => party.gstin ?? "",
        label: "GSTIN",
        header: "GSTIN",
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            {row.original.gstin ?? "—"}
          </span>
        ),
        size: 160,
        meta: { headerTitle: "GSTIN", dataType: "tax" },
      },
      {
        id: "stateCode",
        accessorFn: (party) => party.stateCode ?? "",
        label: "State",
        header: "State",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.stateCode ?? "—"}
          </span>
        ),
        size: 90,
        meta: { headerTitle: "State", dataType: "text" },
      },
      {
        id: "pan",
        accessorFn: (party) => party.pan ?? "",
        label: "PAN",
        header: "PAN",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.pan ?? "—"}
          </span>
        ),
        size: 120,
        meta: { headerTitle: "PAN", dataType: "text" },
      },
      {
        id: "phone",
        accessorFn: (party) => party.phone ?? "",
        label: "Phone",
        header: "Phone",
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs tabular-nums">
            {row.original.phone ?? "—"}
          </span>
        ),
        size: 140,
        meta: { headerTitle: "Phone", dataType: "text", tabularNums: true },
      },
      {
        id: "email",
        accessorFn: (party) => party.email ?? "",
        label: "Email",
        header: "Email",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.email ?? "—"}
          </span>
        ),
        size: 180,
        meta: { headerTitle: "Email", dataType: "text" },
      },
      {
        id: "creditLimit",
        accessorFn: (party) => party.creditLimit ?? "0",
        label: "Credit limit",
        header: "Credit limit",
        hiddenByDefault: true,
        cell: ({ row }) =>
          row.original.creditLimit ? (
            <Money value={row.original.creditLimit} tabular />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          ),
        meta: {
          headerTitle: "Credit limit",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
        size: 130,
      },
      {
        id: "creditPeriodDays",
        accessorFn: (party) => party.creditPeriodDays ?? 0,
        label: "Credit days",
        header: "Credit days",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            {row.original.creditPeriodDays !== null
              ? `${row.original.creditPeriodDays} d`
              : "—"}
          </span>
        ),
        meta: {
          headerTitle: "Credit days",
          dataType: "number",
          rightAlign: true,
          headerClassName: "text-right",
          cellClassName: "text-right",
        },
        size: 110,
      },
      {
        id: "msmeCategory",
        accessorFn: (party) => party.msmeCategory ?? "",
        label: "MSME",
        header: "MSME",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs capitalize text-muted-foreground">
            {row.original.msmeCategory ?? "—"}
          </span>
        ),
        size: 130,
        meta: { headerTitle: "MSME", dataType: "text" },
      },
      {
        id: "defaultTaxSection",
        accessorFn: (party) =>
          party.defaultTdsSection || party.defaultTcsSection || "",
        label: "TDS / TCS",
        header: "TDS / TCS",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.defaultTdsSection ||
              row.original.defaultTcsSection ||
              "—"}
          </span>
        ),
        size: 130,
        meta: { headerTitle: "TDS / TCS", dataType: "text" },
      },
      {
        id: "openingBalance",
        accessorFn: (party) => party.openingBalance ?? "0",
        label: "Opening balance",
        header: "Opening balance",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-1 text-xs tabular-nums text-muted-foreground">
            <Money value={row.original.openingBalance} alignRight={false} />
            <span>{row.original.openingBalanceType}</span>
          </span>
        ),
        meta: {
          headerTitle: "Opening balance",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
        size: 150,
      },
      {
        id: "outstanding",
        accessorFn: (party) => party.outstanding,
        label: "Balance",
        header: "Balance",
        aggregate: "sum",
        cell: ({ row }) => {
          const party = row.original;
          const hasOutstanding = new Decimal(party.outstanding).greaterThan(0);
          return hasOutstanding ? (
            <div className="flex flex-col items-end">
              <span className="font-medium">
                <Money value={party.outstanding} tabular />
              </span>
              <span className="text-xs text-muted-foreground">
                {party.side === "debtor" ? "owes you" : "you owe"}
              </span>
            </div>
          ) : (
            <span className="text-muted-foreground text-xs">Settled</span>
          );
        },
        size: 150,
        minSize: 130,
        meta: {
          headerTitle: "Balance",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "overdue",
        accessorFn: (party) => party.overdue,
        label: "Overdue",
        header: "Overdue",
        aggregate: "sum",
        cell: ({ row }) => {
          const party = row.original;
          const hasOverdue = new Decimal(party.overdue).greaterThan(0);
          return hasOverdue ? (
            <div className="flex flex-col items-end">
              <span className="font-medium text-destructive">
                <Money value={party.overdue} tabular />
              </span>
              <span className="text-xs text-destructive">overdue</span>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">Current</span>
          );
        },
        size: 130,
        minSize: 115,
        meta: {
          headerTitle: "Overdue",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "lastEntryDate",
        accessorFn: (party) => party.lastEntryDate ?? "",
        label: "Last entry",
        header: "Last entry",
        cell: ({ row }) =>
          row.original.lastEntryDate ? (
            <DateText value={row.original.lastEntryDate} />
          ) : (
            "—"
          ),
        minSize: 115,
        meta: {
          headerTitle: "Last entry",
          dataType: "date",
          rightAlign: true,
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 130,
      },
      {
        id: "gstStatus",
        accessorFn: (party) => party.gstinStatus ?? "",
        label: "Status",
        header: "Status",
        hiddenByDefault: true,
        cell: ({ row }) => (
          <span className="text-xs capitalize text-muted-foreground">
            {row.original.gstinStatus ??
              (row.original.gstin ? "Registered" : "Consumer")}
          </span>
        ),
        size: 140,
        meta: { headerTitle: "Status", dataType: "status" },
      },
      {
        id: "createdAt",
        accessorFn: (party) => party.createdAt ?? "",
        label: "Created date",
        header: "Created date",
        hiddenByDefault: true,
        cell: ({ row }) =>
          row.original.createdAt ? (
            <DateText value={row.original.createdAt.slice(0, 10)} />
          ) : (
            "—"
          ),
        size: 130,
        meta: { headerTitle: "Created date", dataType: "date" },
      },
    ];
    if (canWrite) {
      cols.push({
        id: "actions",
        label: "Actions",
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        pin: "right",
        size: 108,
        minSize: 96,
        cell: ({ row }) => (
          <div
            className="flex items-center justify-end gap-1 opacity-0 pointer-events-none transition-opacity duration-fast group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              size="icon"
              variant="tertiary"
              aria-label={`Edit ${row.original.name}`}
              onClick={() => setEditing(row.original)}
            >
              <EditIcon aria-hidden="true" className="size-3.5" />
            </Button>
            <Button
              size="sm"
              variant="secondary"
              render={
                <Link
                  href={hrefFor(
                    row.original.side === "creditor"
                      ? `/purchases/suppliers/${row.original.accountId}`
                      : `/sales/customers/${row.original.accountId}`,
                  )}
                />
              }
            >
              View
            </Button>
          </div>
        ),
        meta: { headerTitle: "Actions", resizable: false, rightAlign: true },
      });
    }
    return cols;
  }, [canWrite, hrefFor]);

  const toReceiveTotal = visibleRows
    .filter((p) => p.side === "debtor")
    .reduce((total, party) => total.plus(party.outstanding), new Decimal(0));
  const toPayTotal = visibleRows
    .filter((p) => p.side === "creditor")
    .reduce((total, party) => total.plus(party.outstanding), new Decimal(0));
  const netBalance = toReceiveTotal.minus(toPayTotal);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [merging, startMergeTransition] = useTransition();

  const stats: StatItem[] = [
    {
      id: "to_receive",
      label: "To receive (Customers)",
      value: <Money value={toReceiveTotal.toFixed(2)} tabular />,
      sub: `${visibleRows.filter((p) => p.side === "debtor").length} customer accounts`,
    },
    {
      id: "to_pay",
      label: "To pay (Suppliers)",
      value: <Money value={toPayTotal.toFixed(2)} tabular />,
      sub: `${visibleRows.filter((p) => p.side === "creditor").length} supplier accounts`,
    },
    {
      id: "net_balance",
      label: "Net balance",
      value: <Money value={netBalance.abs().toFixed(2)} tabular />,
      sub: netBalance.isZero()
        ? "Balanced (Recv − Pay)"
        : netBalance.isNegative()
          ? "Net payable (Recv − Pay)"
          : "Net receivable (Recv − Pay)",
    },
  ];

  const handleMergeSelected = (
    selected: PartyRow[],
    clearSelection: () => void,
  ) => {
    if (selected.length !== 2) return;
    const keepAccountId = selected[0]?.accountId;
    const mergeAccountId = selected[1]?.accountId;
    if (!keepAccountId || !mergeAccountId) return;
    setMergeError(null);
    startMergeTransition(async () => {
      const res = await mergePartiesAction({ keepAccountId, mergeAccountId });
      if (!res.ok) {
        setMergeError(res.error);
        return;
      }
      clearSelection();
      invalidateGridResource("parties");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <StatStrip items={stats} />
      {mergeError && (
        <p role="alert" className="text-xs text-destructive">
          {mergeError}
        </p>
      )}
      {bulkVerifySummary && (
        <Alert
          variant={bulkVerifySummary.issueCount > 0 ? "warning" : "success"}
        >
          <AlertTitle>Bulk GSTIN Verification Complete</AlertTitle>
          <AlertDescription>
            Checked {bulkVerifySummary.checkedCount} party GSTIN(s):{" "}
            {bulkVerifySummary.validCount} verified,{" "}
            {bulkVerifySummary.issueCount} issue(s) flagged.
          </AlertDescription>
        </Alert>
      )}

      <DataGrid
        headerTabs={
          <SavedViewTabs
            value={activeTab}
            tabs={tabs}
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
        getRowId={(party) => party.accountId}
        viewStorageKey="parties"
        exportFileName={`parties-${activeTab}`}
        density="comfortable"
        ariaLabel="Customers and Suppliers table"
        onRowClick={(party) =>
          router.push(
            hrefFor(
              party.side === "creditor"
                ? `/purchases/suppliers/${party.accountId}`
                : `/sales/customers/${party.accountId}`,
            ),
          )
        }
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
        renderBulkActions={(selectedRows, clearSelection) => (
          <>
            {selectedRows.length === 2 && canWrite && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={merging}
                onClick={() =>
                  handleMergeSelected(selectedRows, clearSelection)
                }
              >
                {merging ? "Merging…" : "Merge duplicate"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => exportCsv(selectedRows)}
            >
              Export selected ({selectedRows.length})
            </Button>
          </>
        )}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            {accountGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-44">
                  <AccountGroupCombobox
                    groups={accountGroups}
                    value={groupFilterId}
                    size="sm"
                    allowAllOption
                    allOptionLabel="All account groups"
                    allowCreateGroup={false}
                    ariaLabel="Filter by account group"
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
            )}
            {canWrite && (
              <>
                <Button
                  size="sm"
                  shape="control"
                  variant="secondary"
                  disabled={bulkVerifying}
                  onClick={() => {
                    startBulkVerify(async () => {
                      const res = await bulkVerifyPartyGstinsAction();
                      if (res.ok) {
                        setBulkVerifySummary({
                          checkedCount: res.data.checkedCount,
                          validCount: res.data.validCount,
                          issueCount: res.data.issueCount,
                        });
                        invalidateGridResource("parties");
                        router.refresh();
                      }
                    });
                  }}
                  loading={bulkVerifying}
                >
                  Verify GSTINs
                </Button>
                <UniversalImportDialog
                  entityType="parties"
                  triggerLabel="Smart Import"
                  size="sm"
                  onSuccess={() => {
                    invalidateGridResource("parties");
                    router.refresh();
                  }}
                />
                <Button
                  size="sm"
                  shape="control"
                  variant="secondary"
                  onClick={() => setImportOpen(true)}
                >
                  Import CSV/Excel
                </Button>
                <Button
                  primaryCta
                  size="sm"
                  shape="control"
                  onClick={() => setCreateOpen(true)}
                >
                  New party
                </Button>
              </>
            )}
          </div>
        }
        emptyContent={
          activeTab !== "all" || Boolean(groupFilterId) ? (
            <EmptyState
              illustration="system-search-empty"
              illustrationSize="sm"
              title="No matching parties"
              description="No parties match your active view or group filter."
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
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              illustration="parties-empty"
              title="No parties yet"
              description="No parties in this view yet."
            />
          )
        }
      />

      {/* Edit Party Dialog */}
      <EditPartyDialog
        open={Boolean(editing)}
        party={editing}
        accountGroups={accountGroups}
        existingParties={rows}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      {/* New Party Dialog */}
      <EditPartyDialog
        open={createOpen}
        party={null}
        accountGroups={accountGroups}
        existingParties={rows}
        defaultSide={side === "all" ? "debtor" : side}
        initialGstin={initialGstin}
        onOpenChange={setCreateOpen}
      />

      {/* Import Dialog */}
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function Row({
  label,
  id,
  children,
}: {
  label: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function EditPartyDialog({
  open,
  party,
  accountGroups = [],
  existingParties = [],
  defaultSide = "debtor",
  initialGstin,
  onOpenChange,
}: {
  open: boolean;
  party: PartyRow | null;
  accountGroups?: AccountGroupRow[];
  existingParties?: PartyRow[];
  defaultSide?: PartySide;
  initialGstin?: string;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";
  const [isPending, startTransition] = useTransition();
  const [showContactPerson, setShowContactPerson] = useState(() =>
    Boolean(party?.contactPerson?.trim()),
  );
  const [showClassification, setShowClassification] = useState(() =>
    Boolean(party),
  );
  const [showCreditTerms, setShowCreditTerms] = useState(() =>
    Boolean(party?.creditLimit || party?.creditPeriodDays != null),
  );
  const [showOpeningBalance, setShowOpeningBalance] = useState(() => {
    try {
      return new Decimal(party?.openingBalance || "0").gt(0);
    } catch {
      return false;
    }
  });
  const [showBankCompliance, setShowBankCompliance] = useState(() =>
    Boolean(
      party?.pan ||
      party?.bankAccountNumber ||
      party?.msmeNumber ||
      party?.defaultTdsSection ||
      party?.defaultTcsSection,
    ),
  );
  const contactPersonVisible = isCaPro || showContactPerson;
  const classificationVisible = isCaPro || showClassification;
  const creditTermsVisible = isCaPro || showCreditTerms;
  const openingBalanceVisible = isCaPro || showOpeningBalance;
  const bankComplianceVisible = isCaPro || showBankCompliance;
  const resolvedDefaultSide = party?.side ?? defaultSide;
  const cleanInitialGstin =
    !party && initialGstin ? initialGstin.trim().toUpperCase() : "";
  const [formSide, setFormSide] = useState<PartySide>(resolvedDefaultSide);
  const [typeMismatchNote, setTypeMismatchNote] = useState<string | null>(null);
  const defaultGroupForSide = (s: PartySide) =>
    accountGroups.find(
      (g) =>
        g.reservedKey ===
        (s === "creditor" ? "sundry_creditors" : "sundry_debtors"),
    )?.id ?? "";
  const [form, setForm] = useState<Partial<PartyInput>>(() => ({
    name: party?.name ?? "",
    groupId: party?.groupId ?? defaultGroupForSide(resolvedDefaultSide),
    openingBalance: party?.openingBalance ?? "0.00",
    openingBalanceType:
      party?.openingBalanceType ??
      (resolvedDefaultSide === "creditor" ? "Cr" : "Dr"),
    gstin: party?.gstin ?? cleanInitialGstin,
    pan:
      party?.pan ??
      (cleanInitialGstin.length === 15 ? cleanInitialGstin.slice(2, 12) : ""),
    msmeNumber: party?.msmeNumber ?? "",
    msmeCategory: party?.msmeCategory ?? null,
    entityStatus: party?.entityStatus ?? null,
    defaultTdsSection: party?.defaultTdsSection ?? "",
    defaultTcsSection: party?.defaultTcsSection ?? "",
    stateCode:
      party?.stateCode ??
      (cleanInitialGstin.length >= 2 ? cleanInitialGstin.slice(0, 2) : ""),
    email: party?.email ?? "",
    phone: party?.phone ?? "",
    address: party?.address ?? "",
    addressLine1: party?.addressLine1 ?? "",
    addressLine2: party?.addressLine2 ?? "",
    city: party?.city ?? "",
    pincode: party?.pincode ?? "",
    placeId: party?.placeId ?? null,
    latitude: party?.latitude ?? null,
    longitude: party?.longitude ?? null,
    geoRefreshedAt: party?.geoRefreshedAt ?? null,
    geocodePrecision: party?.geocodePrecision ?? null,
    contactPerson: party?.contactPerson ?? "",
    bankName: party?.bankName ?? "",
    bankAccountNumber: party?.bankAccountNumber ?? "",
    bankIfsc: party?.bankIfsc ?? "",
    bankBranch: party?.bankBranch ?? "",
    creditLimit: party?.creditLimit ?? "",
    creditPeriodDays: party?.creditPeriodDays ?? null,
    defaultCostCentreId: party?.defaultCostCentreId ?? null,
    defaultProfitCentreId: party?.defaultProfitCentreId ?? null,
    defaultGodownId: party?.defaultGodownId ?? null,
    defaultSalesperson: party?.defaultSalesperson ?? null,
    defaultExpenseLedgerId: party?.defaultExpenseLedgerId ?? null,
    billWiseEnabled: party?.billWiseEnabled ?? true,
    notes: party?.notes ?? "",
  }));
  const [partyDefaultOpts, setPartyDefaultOpts] = useState<{
    godowns: Array<{ id: string; name: string }>;
    expenseLedgers: Array<{ id: string; name: string; code: string | null }>;
    salespersons: Array<{ id: string; name: string }>;
  }>({ godowns: [], expenseLedgers: [], salespersons: [] });

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getPartyDefaultOptionsAction().then((res) => {
      if (active && res.ok) {
        setPartyDefaultOpts(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [open]);
  const [error, setError] = useState<string | null>(null);
  const [gstinCheck, setGstinCheck] = useState<GstinCheck | null>(null);
  const [gstinLookupNote, setGstinLookupNote] = useState<string | null>(null);
  const [panVerifyBusy, setPanVerifyBusy] = useState(false);
  const [panVerifyNote, setPanVerifyNote] = useState<{
    text: string;
    isInoperative: boolean;
  } | null>(null);
  const [udyamVerifyBusy, setUdyamVerifyBusy] = useState(false);
  const [udyamNote, setUdyamNote] = useState<string | null>(null);
  const [bankVerifyBusy, setBankVerifyBusy] = useState(false);
  const [bankVerifyNote, setBankVerifyNote] = useState<{
    text: string;
    ok: boolean;
  } | null>(null);
  const [addressSearch, setAddressSearch] = useState("");
  const [placesFillActive, setPlacesFillActive] = useState(false);
  const lastGstinGeocodeRef = useRef("");

  const aiAutofill = useAiFormAutofill({
    formType: "party",
    triggerKey: `${form.name ?? ""}|${form.gstin ?? ""}|${form.pan ?? ""}`,
    values: form as Record<string, unknown>,
    context: { side: formSide },
    enabled: open && !party,
    onApplyFields: (fields) => {
      setForm((prev) => ({
        ...prev,
        ...(fields as Partial<PartyInput>),
      }));
    },
  });

  const duplicateCheck = useDuplicateCheck({
    entity: "party",
    candidate: {
      name: form.name,
      gstin: form.gstin,
      pan: form.pan,
    },
    excludeId: party?.accountId ?? null,
    enabled: open,
  });

  const gstinAutofill = useGstinAutofill({
    value: form.gstin ?? "",
    excludeAccountId: party?.accountId,
    disabled: !open,
    findLocalDuplicate: (clean) => {
      const hit = existingParties.find(
        (p) =>
          p.accountId !== party?.accountId &&
          (p.gstin ?? "").trim().toUpperCase() === clean,
      );
      return hit ? { id: hit.accountId, name: hit.name, side: hit.side } : null;
    },
    onResolved: (res) => {
      const appliedKeys: string[] = [];
      const extractedAddr = extractGstinAddressLines({
        address: res.address,
        city: res.city,
        pincode: res.pincode,
        stateName: res.stateName,
      });
      const resolvedLine1 =
        res.addressLine1 || extractedAddr.addressLine1 || res.address || null;
      const resolvedLine2 =
        res.addressLine2 || extractedAddr.addressLine2 || null;
      const resolvedCity = res.city || extractedAddr.city || null;
      const resolvedPin = res.pincode || extractedAddr.pincode || null;
      const resolvedFormatted =
        extractedAddr.formattedAddress || res.address || null;

      setForm((prev) => {
        const next = { ...prev, gstin: res.gstin };
        const fillEmpty = (
          key: keyof PartyInput,
          val: string | null | undefined,
        ) => {
          const cur = prev[key];
          const isEmpty =
            cur === null ||
            cur === undefined ||
            (typeof cur === "string" && cur.trim() === "");
          if (
            val &&
            !aiAutofill.manuallyEdited.has(String(key)) &&
            (isEmpty || aiAutofill.isAiField(String(key)))
          ) {
            (next as Record<string, unknown>)[String(key)] = val;
            appliedKeys.push(String(key));
          }
        };
        fillEmpty("pan", res.pan);
        fillEmpty("stateCode", res.stateCode);
        fillEmpty(
          "name",
          res.displayTradeName ||
            res.tradeName ||
            res.displayLegalName ||
            res.legalName,
        );
        fillEmpty("address", resolvedFormatted);
        fillEmpty("addressLine1", resolvedLine1);
        fillEmpty("addressLine2", resolvedLine2);
        fillEmpty("city", resolvedCity);
        fillEmpty("pincode", resolvedPin);
        return next;
      });
      if (appliedKeys.length > 0) {
        aiAutofill.markAiApplied(appliedKeys);
      }

      const geoKey = `${res.gstin}|${resolvedFormatted ?? ""}`;
      if (
        resolvedFormatted &&
        lastGstinGeocodeRef.current !== geoKey &&
        !placesFillActive
      ) {
        lastGstinGeocodeRef.current = geoKey;
        void fetch("/api/integrations/maps/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            address: resolvedFormatted,
            entityName:
              res.displayTradeName ||
              res.tradeName ||
              res.displayLegalName ||
              res.legalName ||
              undefined,
            locality: resolvedLine2 ?? undefined,
            city: resolvedCity ?? undefined,
            stateCode: res.stateCode ?? undefined,
            pincode: resolvedPin ?? undefined,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then(
            (
              geo: {
                placeId?: string | null;
                latitude?: string | null;
                longitude?: string | null;
                geoRefreshedAt?: string | null;
                geocodePrecision?: string | null;
              } | null,
            ) => {
              if (!geo || !geo.latitude || !geo.longitude) return;
              setForm((prev) => {
                if (prev.geocodePrecision === "PLACE_ID") return prev;
                return {
                  ...prev,
                  placeId: geo.placeId ?? prev.placeId,
                  latitude: geo.latitude ?? null,
                  longitude: geo.longitude ?? null,
                  geoRefreshedAt:
                    geo.geoRefreshedAt ?? new Date().toISOString(),
                  geocodePrecision: geo.geocodePrecision ?? null,
                };
              });
            },
          )
          .catch(() => {});
      }
      setGstinCheck({
        valid: true,
        stateName: res.stateName ?? undefined,
        stateCode: res.stateCode ?? undefined,
      } as GstinCheck);
      setGstinLookupNote(
        res.isMock
          ? `Mock Verification: ${res.entityType ?? "Verified"} (${res.stateName ?? ""})`
          : res.providerNotice
            ? res.providerNotice
            : res.requiresManualEntry
              ? `Mod-36 & PAN derived (${res.entityType ?? "Verified"}). Enter business legal name manually or connect GSP.`
              : `${res.status}${res.taxpayerType ? ` · ${res.taxpayerType}` : ""}${res.constitution ? ` · ${res.constitution}` : ""}: ${res.displayLegalName ?? res.legalName ?? res.stateName ?? ""}`,
      );
    },
  });

  const ifscAutofill = useIfscAutofill({
    value: form.bankIfsc ?? "",
    disabled: !open,
    onResolved: (res) => {
      const appliedKeys: string[] = [];
      setForm((prev) => {
        const next = { ...prev, bankIfsc: res.ifsc };
        const fill = (key: "bankName" | "bankBranch", val: string) => {
          const cur = prev[key] ?? "";
          if (
            val &&
            !aiAutofill.manuallyEdited.has(key) &&
            (!cur.trim() || aiAutofill.isAiField(key))
          ) {
            next[key] = val;
            appliedKeys.push(key);
          }
        };
        fill("bankName", res.bank);
        fill("bankBranch", [res.branch, res.city].filter(Boolean).join(", "));
        return next;
      });
      if (appliedKeys.length > 0) {
        aiAutofill.markAiApplied(appliedKeys);
      }
    },
  });

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setAddressSearch("");
      setPlacesFillActive(false);
      lastGstinGeocodeRef.current = "";
    }
  }

  const [prevParty, setPrevParty] = useState(party);
  if (party !== prevParty) {
    setPrevParty(party);
    setForm({
      name: party?.name ?? "",
      groupId: party?.groupId ?? defaultGroupForSide(party?.side ?? "debtor"),
      openingBalance: party?.openingBalance ?? "0.00",
      openingBalanceType:
        party?.openingBalanceType ??
        ((party?.side ?? "debtor") === "creditor" ? "Cr" : "Dr"),
      gstin: party?.gstin ?? "",
      pan: party?.pan ?? "",
      msmeNumber: party?.msmeNumber ?? "",
      msmeCategory: party?.msmeCategory ?? null,
      entityStatus: party?.entityStatus ?? null,
      defaultTdsSection: party?.defaultTdsSection ?? "",
      defaultTcsSection: party?.defaultTcsSection ?? "",
      stateCode: party?.stateCode ?? "",
      email: party?.email ?? "",
      phone: party?.phone ?? "",
      address: party?.address ?? "",
      addressLine1: party?.addressLine1 ?? "",
      addressLine2: party?.addressLine2 ?? "",
      city: party?.city ?? "",
      pincode: party?.pincode ?? "",
      placeId: party?.placeId ?? null,
      latitude: party?.latitude ?? null,
      longitude: party?.longitude ?? null,
      geoRefreshedAt: party?.geoRefreshedAt ?? null,
      geocodePrecision: party?.geocodePrecision ?? null,
      contactPerson: party?.contactPerson ?? "",
      bankName: party?.bankName ?? "",
      bankAccountNumber: party?.bankAccountNumber ?? "",
      bankIfsc: party?.bankIfsc ?? "",
      bankBranch: party?.bankBranch ?? "",
      creditLimit: party?.creditLimit ?? "",
      creditPeriodDays: party?.creditPeriodDays ?? null,
      defaultCostCentreId: party?.defaultCostCentreId ?? null,
      defaultProfitCentreId: party?.defaultProfitCentreId ?? null,
      defaultGodownId: party?.defaultGodownId ?? null,
      defaultSalesperson: party?.defaultSalesperson ?? null,
      defaultExpenseLedgerId: party?.defaultExpenseLedgerId ?? null,
      billWiseEnabled: party?.billWiseEnabled ?? true,
      notes: party?.notes ?? "",
    });
    setFormSide(party?.side ?? "debtor");
    setError(null);
    setGstinCheck(null);
    setGstinLookupNote(null);
    setPanVerifyNote(null);
    setUdyamNote(null);
    setBankVerifyNote(null);
    setAddressSearch("");
    setPlacesFillActive(false);
    lastGstinGeocodeRef.current = "";
  }

  const set = (patch: Partial<PartyInput>) => {
    for (const k of Object.keys(patch)) {
      aiAutofill.markUserEdited(k);
    }
    setForm((prev) => ({ ...prev, ...patch }));
  };

  async function verifyPanLive() {
    const value = (form.pan ?? "").trim().toUpperCase();
    if (value.length !== 10 || panVerifyBusy) return;
    setError(null);
    setPanVerifyBusy(true);
    try {
      const res = await verifyPartyPanLiveAction({
        pan: value,
        nameAsPerPan: form.name ?? undefined,
        accountId: party?.accountId,
        forceRefresh: true,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setForm((prev) => ({
        ...prev,
        pan: res.data.pan,
        entityStatus:
          res.data.tdsSectionSuggestion === "194C_1%"
            ? "individual_huf"
            : "company_firm_other",
        defaultTdsSection:
          res.data.recommendedTdsCode === "206AA"
            ? "206AA"
            : prev.defaultTdsSection || res.data.recommendedTdsCode,
      }));
      setPanVerifyNote({
        isInoperative: res.data.isInoperative,
        text: `${res.data.category} · Aadhaar ${res.data.aadhaarSeedingStatus} · ${
          res.data.tdsWarning ??
          `Recommended TDS: ${res.data.tdsSectionSuggestion}`
        }`,
      });
    } finally {
      setPanVerifyBusy(false);
    }
  }

  async function verifyUdyamLive() {
    const value = (form.msmeNumber ?? "").trim().toUpperCase();
    if (!value || udyamVerifyBusy) return;
    setError(null);
    setUdyamVerifyBusy(true);
    try {
      const res = await verifyPartyUdyamLiveAction({
        udyamNumber: value,
        claimedCategory: form.msmeCategory ?? null,
        accountId: party?.accountId,
        forceRefresh: true,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setForm((prev) => ({
        ...prev,
        msmeNumber: res.data.udyamNumber,
        msmeCategory: res.data.category,
      }));
      setUdyamNote(res.data.note);
    } finally {
      setUdyamVerifyBusy(false);
    }
  }

  async function verifyBankAccountLive() {
    const ifsc = (form.bankIfsc ?? "").trim().toUpperCase();
    const accountNumber = (form.bankAccountNumber ?? "").trim();
    if (ifsc.length !== 11 || accountNumber.length < 6 || bankVerifyBusy)
      return;
    setError(null);
    setBankVerifyBusy(true);
    try {
      const res = await verifyPartyBankAccountAction({
        ifsc,
        accountNumber,
        expectedName: form.name ?? undefined,
        accountId: party?.accountId,
        forceRefresh: true,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setBankVerifyNote({
        ok: res.data.accountExists && res.data.nameMatch.verdict !== "mismatch",
        text: res.data.accountExists
          ? `Account Active · Bank Holder: ${res.data.nameAtBank ?? "Verified"} (${res.data.nameMatch.verdict})`
          : "Account could not be verified at bank.",
      });
    } finally {
      setBankVerifyBusy(false);
    }
  }

  function save() {
    if (!form.name?.trim()) {
      setError("Please enter the party name.");
      return;
    }
    if (!duplicateCheck.canSubmit) {
      setError(
        duplicateCheck.hard.length > 0
          ? "Resolve the duplicate match before saving."
          : "Tick Keep both to confirm creating a similar party.",
      );
      return;
    }
    startTransition(async () => {
      const result = party
        ? await savePartyAction(party.accountId, {
            ...form,
            creditLimit: (form.creditLimit ?? "").trim() || null,
            gstin: (form.gstin ?? "").trim() || null,
            acknowledgeSimilar: duplicateCheck.acknowledged,
            acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
          })
        : await createPartyAction(formSide, {
            ...form,
            name: form.name ?? "",
            creditLimit: (form.creditLimit ?? "").trim() || null,
            gstin: (form.gstin ?? "").trim() || null,
            acknowledgeSimilar: duplicateCheck.acknowledged,
            acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
          });
      if (!result.ok) {
        duplicateCheck.applyServerDuplicateError(
          result.code,
          result.duplicateMatches,
        );
        setError(result.error);
        return;
      }
      onOpenChange(false);
      invalidateGridResource("parties");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onOpenChange(false)}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{party ? "Edit party" : "New party"}</DialogTitle>
          <DialogDescription>
            {party
              ? "These details print on documents and drive reminder drafts."
              : "Add a customer or supplier. You can link transactions immediately."}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {error && (
            <Alert variant="error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {(() => {
            const partyValidation = validatePartyCandidate({
              name: form.name,
              gstin: form.gstin,
              pan: form.pan,
              stateCode: form.stateCode,
              bankIfsc: form.bankIfsc,
            });
            return partyValidation.issues.length > 0 && form.name ? (
              <FormIssue
                issues={partyValidation.issues}
                onApplyFix={(issue) => {
                  if (issue.fix?.patch) {
                    set(issue.fix.patch as Partial<PartyInput>);
                  }
                }}
              />
            ) : null;
          })()}
          <RecommendedFieldsNudge
            entityType="party"
            values={{
              name: form.name,
              gstin: form.gstin,
              gstRegistrationType: party?.gstRegistrationType ?? null,
              pan: form.pan,
              stateCode: form.stateCode,
              phone: form.phone,
              email: form.email,
              creditPeriodDays: form.creditPeriodDays,
            }}
            onApplyPatch={(patch) => set(patch as Partial<PartyInput>)}
          />

          <FormWell
            title="Identity & tax"
            description="Party type, GSTIN, and primary contact."
          >
            {!party && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Type</Label>
                  <ChoiceCardGroup columns={2} aria-label="Party type">
                    <ChoiceCard
                      selected={formSide === "debtor"}
                      onSelect={() => {
                        if (formSide === "debtor") return;
                        const prevRoot = defaultGroupForSide(formSide);
                        const nextRoot = defaultGroupForSide("debtor");
                        if (
                          form.groupId &&
                          form.groupId !== prevRoot &&
                          form.groupId !== nextRoot
                        ) {
                          setTypeMismatchNote(
                            "Changed to Customer: previous group no longer fits and was reset to Sundry Debtors.",
                          );
                        } else {
                          setTypeMismatchNote(null);
                        }
                        setFormSide("debtor");
                        set({
                          groupId: nextRoot,
                          openingBalanceType: "Dr",
                        });
                      }}
                      icon={<UserIcon className="size-4" />}
                      title="Customer"
                      description="Receives sales invoices & statements"
                    />
                    <ChoiceCard
                      selected={formSide === "creditor"}
                      onSelect={() => {
                        if (formSide === "creditor") return;
                        const prevRoot = defaultGroupForSide(formSide);
                        const nextRoot = defaultGroupForSide("creditor");
                        if (
                          form.groupId &&
                          form.groupId !== prevRoot &&
                          form.groupId !== nextRoot
                        ) {
                          setTypeMismatchNote(
                            "Changed to Supplier: previous group no longer fits and was reset to Sundry Creditors.",
                          );
                        } else {
                          setTypeMismatchNote(null);
                        }
                        setFormSide("creditor");
                        set({
                          groupId: nextRoot,
                          openingBalanceType: "Cr",
                        });
                      }}
                      icon={<BuildingIcon className="size-4" />}
                      title="Supplier"
                      description="Sends bills & payment vouchers"
                    />
                  </ChoiceCardGroup>
                </div>

                {classificationVisible && accountGroups.length > 0 && (
                  <Row label="Account classification" id="party-classification">
                    <AccountGroupCombobox
                      id="party-classification"
                      groups={accountGroups}
                      value={form.groupId ?? defaultGroupForSide(formSide)}
                      subtreeRootKey={
                        formSide === "creditor"
                          ? "sundry_creditors"
                          : "sundry_debtors"
                      }
                      placeholder="Choose group..."
                      onValueChange={(id) => {
                        setTypeMismatchNote(null);
                        set({ groupId: id });
                      }}
                    />
                  </Row>
                )}
              </div>
            )}

            {party && accountGroups.length > 0 && (
              <Row
                label="Account classification"
                id="party-classification-edit"
              >
                <AccountGroupCombobox
                  id="party-classification-edit"
                  groups={accountGroups}
                  value={form.groupId ?? defaultGroupForSide(formSide)}
                  subtreeRootKey={
                    formSide === "creditor"
                      ? "sundry_creditors"
                      : "sundry_debtors"
                  }
                  placeholder="Choose group..."
                  onValueChange={(id) => set({ groupId: id })}
                />
              </Row>
            )}

            {typeMismatchNote && (
              <Alert variant="warning">
                <AlertDescription>{typeMismatchNote}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Row label="Party name" id="party-name">
                  <div className="flex w-full flex-col gap-1.5">
                    <Input
                      id="party-name"
                      size="lg"
                      data-assist-field="party.name"
                      ai={aiAutofill.isAiField("name")}
                      value={form.name ?? ""}
                      onChange={(e) => set({ name: e.target.value })}
                      placeholder="e.g. Meera Handicrafts Pvt Ltd"
                    />
                    <DuplicateHint state={duplicateCheck} compact />
                  </div>
                </Row>
              </div>
              {contactPersonVisible && (
                <Row label="Contact person" id="party-contact-person">
                  <Input
                    id="party-contact-person"
                    value={form.contactPerson ?? ""}
                    onChange={(e) => set({ contactPerson: e.target.value })}
                  />
                </Row>
              )}
              <Row label="GSTIN" id="party-gstin">
                <div className="flex flex-col gap-1.5 w-full">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      id="party-gstin"
                      data-assist-field="party.gstin"
                      data-assist-context={JSON.stringify({
                        partyName: form.name ?? "",
                      })}
                      maxLength={15}
                      loading={gstinAutofill.loading}
                      invalid={gstinAutofill.status === "invalid"}
                      className="min-w-44 flex-1 tabular-nums"
                      placeholder="e.g. 27AAACP2997H1Z3"
                      value={form.gstin ?? ""}
                      onChange={(e) =>
                        set({ gstin: normalizeGstinInput(e.target.value) })
                      }
                    />
                    {gstinAutofill.clean.length === 15 &&
                      gstinAutofill.validation?.valid && (
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          disabled={gstinAutofill.loading}
                          aria-label="Refresh GSTIN details"
                          title="Refresh Live GSTIN"
                          onClick={() => gstinAutofill.refresh(true)}
                        >
                          <RefreshCwIcon
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        </Button>
                      )}
                    {gstinAutofill.status === "verified" && (
                      <Badge variant="success-light" size="xs">
                        {gstinAutofill.lookupResult?.stateName ?? "Verified"}
                      </Badge>
                    )}
                    {gstinAutofill.status === "error" &&
                      gstinAutofill.validation?.valid && (
                        <Badge variant="success-light" size="xs">
                          {gstinAutofill.validation.stateName ??
                            "Valid checksum"}
                        </Badge>
                      )}
                    {gstinAutofill.status === "inactive" && (
                      <Badge variant="destructive-light" size="xs">
                        {gstinAutofill.lookupResult?.status ?? "Inactive"}
                      </Badge>
                    )}
                    {gstinAutofill.status === "invalid" && (
                      <Badge variant="destructive-light" size="xs">
                        Invalid
                      </Badge>
                    )}
                  </div>
                  {gstinAutofill.duplicateParty && (
                    <Alert variant="warning">
                      <AlertDescription>
                        Duplicate GSTIN already linked to{" "}
                        <strong>{gstinAutofill.duplicateParty.name}</strong>.
                      </AlertDescription>
                    </Alert>
                  )}
                  {gstinLookupNote && (
                    <p className="text-xs text-muted-foreground">
                      {gstinLookupNote}
                    </p>
                  )}
                  {gstinAutofill.error && gstinAutofill.validation?.valid && (
                    <p className="text-xs text-muted-foreground">
                      Checksum verified ({gstinAutofill.validation.stateName}
                      ). Live portal unreachable ({gstinAutofill.error}) — click
                      refresh to retry.
                    </p>
                  )}
                  {((gstinAutofill.status === "invalid" &&
                    gstinAutofill.validation?.reason) ||
                    (gstinCheck && !gstinCheck.valid && gstinCheck.reason)) && (
                    <p
                      aria-live="polite"
                      className="text-xs text-destructive"
                      role="status"
                    >
                      {gstinAutofill.validation?.reason ?? gstinCheck?.reason}
                    </p>
                  )}
                </div>
              </Row>
              <Row label="Email" id="party-email">
                <Input
                  id="party-email"
                  value={form.email ?? ""}
                  onChange={(e) => set({ email: e.target.value })}
                />
              </Row>
              <Row label="Phone" id="party-phone">
                <Input
                  id="party-phone"
                  value={form.phone ?? ""}
                  onChange={(e) => set({ phone: e.target.value })}
                />
              </Row>
            </div>
            {!isCaPro &&
              (!contactPersonVisible ||
                (!party &&
                  accountGroups.length > 0 &&
                  !classificationVisible)) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!contactPersonVisible && (
                    <ProgressiveChip
                      label="Contact person"
                      onClick={() => setShowContactPerson(true)}
                    />
                  )}
                  {!party &&
                    accountGroups.length > 0 &&
                    !classificationVisible && (
                      <ProgressiveChip
                        label="Account classification"
                        onClick={() => setShowClassification(true)}
                      />
                    )}
                </div>
              )}
          </FormWell>

          <FormWell
            title="Billing address"
            description="Appears on invoices and bills."
            action={
              placesFillActive ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="success-light" size="xs">
                    Filled from Google Maps
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setAddressSearch("");
                      setPlacesFillActive(false);
                      set({
                        placeId: null,
                        latitude: null,
                        longitude: null,
                        geoRefreshedAt: null,
                        geocodePrecision: null,
                      });
                    }}
                  >
                    Clear
                  </Button>
                </div>
              ) : form.geocodePrecision === "ROOFTOP" ||
                form.geocodePrecision === "RANGE_INTERPOLATED" ||
                form.geocodePrecision === "PLACE_ID" ? (
                <Badge variant="success-light" size="xs">
                  Location pinned
                </Badge>
              ) : undefined
            }
          >
            <Row label="Address search (optional)" id="party-address">
              <IndianAddressAutocomplete
                id="party-address"
                value={addressSearch}
                stateCode={form.stateCode}
                pincode={form.pincode}
                clearOnSelect
                placeholder="Search building, street, or business on Google Maps..."
                onChange={setAddressSearch}
                onPlaceResolved={(place) => {
                  setAddressSearch("");
                  setPlacesFillActive(true);
                  setForm((prev) => ({
                    ...prev,
                    address: place.formattedAddress,
                    addressLine1: place.addressLine1 || place.formattedAddress,
                    addressLine2: place.addressLine2 ?? "",
                    placeId: place.placeId,
                    latitude: place.latitude,
                    longitude: place.longitude,
                    geoRefreshedAt: place.geoRefreshedAt,
                    geocodePrecision: place.geocodePrecision ?? "PLACE_ID",
                    ...(place.gstStateCode
                      ? { stateCode: place.gstStateCode }
                      : {}),
                    ...(place.city ? { city: place.city } : {}),
                    ...(place.pincode ? { pincode: place.pincode } : {}),
                  }));
                }}
              />
            </Row>

            <Row label="Address line 1" id="party-address-line1">
              <Input
                id="party-address-line1"
                ai={aiAutofill.isAiField("addressLine1")}
                placeholder="Building, floor, plot, street"
                value={form.addressLine1 ?? ""}
                onChange={(e) => {
                  const nextLine1 = e.target.value;
                  setPlacesFillActive(false);
                  set({
                    addressLine1: nextLine1,
                    address: [
                      nextLine1,
                      form.addressLine2,
                      form.city,
                      form.pincode,
                    ]
                      .filter((p) => Boolean(p && p.trim()))
                      .join(", "),
                    placeId: null,
                    latitude: null,
                    longitude: null,
                    geoRefreshedAt: null,
                    geocodePrecision: null,
                  });
                }}
              />
            </Row>

            <div className="grid gap-4 sm:grid-cols-2">
              <Row label="Locality / area" id="party-address-line2">
                <Input
                  id="party-address-line2"
                  placeholder="Locality, area, landmark"
                  value={form.addressLine2 ?? ""}
                  onChange={(e) => {
                    const nextLine2 = e.target.value;
                    setPlacesFillActive(false);
                    set({
                      addressLine2: nextLine2,
                      address: [
                        form.addressLine1,
                        nextLine2,
                        form.city,
                        form.pincode,
                      ]
                        .filter((p) => Boolean(p && p.trim()))
                        .join(", "),
                      placeId: null,
                      latitude: null,
                      longitude: null,
                      geoRefreshedAt: null,
                      geocodePrecision: null,
                    });
                  }}
                />
              </Row>
              <Row label="City / district" id="party-city">
                <Input
                  id="party-city"
                  ai={aiAutofill.isAiField("city")}
                  placeholder="City or district"
                  value={form.city ?? ""}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    setPlacesFillActive(false);
                    set({
                      city: nextCity,
                      address: [
                        form.addressLine1,
                        form.addressLine2,
                        nextCity,
                        form.pincode,
                      ]
                        .filter((p) => Boolean(p && p.trim()))
                        .join(", "),
                      placeId: null,
                      latitude: null,
                      longitude: null,
                      geoRefreshedAt: null,
                      geocodePrecision: null,
                    });
                  }}
                />
              </Row>
              <Row label="State / UT" id="party-state-code">
                <IndianStateCombobox
                  id="party-state-code"
                  value={form.stateCode ?? ""}
                  allowClear
                  onValueChange={(code) => set({ stateCode: code })}
                />
              </Row>
              <Row label="PIN code" id="party-pincode">
                <Input
                  id="party-pincode"
                  ai={aiAutofill.isAiField("pincode")}
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit PIN"
                  className="tabular-nums"
                  value={form.pincode ?? ""}
                  onChange={(e) => {
                    const nextPin = e.target.value
                      .replace(/\D/g, "")
                      .slice(0, 6);
                    setPlacesFillActive(false);
                    set({
                      pincode: nextPin,
                      address: [
                        form.addressLine1,
                        form.addressLine2,
                        form.city,
                        nextPin,
                      ]
                        .filter((p) => Boolean(p && p.trim()))
                        .join(", "),
                      placeId: null,
                      latitude: null,
                      longitude: null,
                      geoRefreshedAt: null,
                      geocodePrecision: null,
                    });
                  }}
                />
              </Row>
            </div>
          </FormWell>

          <FormWell
            title="Commercial terms"
            description="Credit limits, opening balance, banking, and statutory defaults."
          >
            {(creditTermsVisible || openingBalanceVisible) && (
              <div className="grid gap-4 sm:grid-cols-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                {openingBalanceVisible && (
                  <>
                    <Row label="Opening balance (₹)" id="party-opening-balance">
                      <Input
                        id="party-opening-balance"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={form.openingBalance ?? ""}
                        onChange={(e) =>
                          set({ openingBalance: e.target.value })
                        }
                      />
                    </Row>
                    <Row label="Opening Dr / Cr" id="party-opening-drcr">
                      <Select
                        items={[
                          { value: "Dr", label: "Dr (Receivable)" },
                          { value: "Cr", label: "Cr (Payable)" },
                        ]}
                        value={
                          form.openingBalanceType ??
                          (formSide === "creditor" ? "Cr" : "Dr")
                        }
                        onValueChange={(val) => {
                          if (val === "Dr" || val === "Cr") {
                            set({ openingBalanceType: val });
                          }
                        }}
                      >
                        <SelectTrigger
                          aria-label="Opening Dr or Cr"
                          className="w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="Dr">Dr (Receivable)</SelectItem>
                          <SelectItem value="Cr">Cr (Payable)</SelectItem>
                        </SelectPopup>
                      </Select>
                    </Row>
                  </>
                )}
                {creditTermsVisible && (
                  <>
                    <Row label="Credit limit" id="party-credit-limit">
                      <Input
                        id="party-credit-limit"
                        inputMode="decimal"
                        value={form.creditLimit ?? ""}
                        onChange={(e) => set({ creditLimit: e.target.value })}
                      />
                    </Row>
                    <Row label="Credit days" id="party-credit-days">
                      <Input
                        id="party-credit-days"
                        inputMode="numeric"
                        ai={aiAutofill.isAiField("creditPeriodDays")}
                        value={
                          form.creditPeriodDays === null
                            ? ""
                            : String(form.creditPeriodDays ?? "")
                        }
                        onChange={(e) =>
                          set({
                            creditPeriodDays: e.target.value.trim()
                              ? Number(e.target.value)
                              : null,
                          })
                        }
                      />
                    </Row>
                  </>
                )}
              </div>
            )}

            {!isCaPro &&
              (!creditTermsVisible ||
                !openingBalanceVisible ||
                !bankComplianceVisible) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!creditTermsVisible && (
                    <ProgressiveChip
                      label="Credit limit & days"
                      onClick={() => setShowCreditTerms(true)}
                    />
                  )}
                  {!openingBalanceVisible && (
                    <ProgressiveChip
                      label="Opening balance"
                      onClick={() => setShowOpeningBalance(true)}
                    />
                  )}
                  {!bankComplianceVisible && (
                    <ProgressiveChip
                      label="Bank, PAN, MSME & TDS/TCS"
                      onClick={() => setShowBankCompliance(true)}
                    />
                  )}
                </div>
              )}

            {bankComplianceVisible && (
              <div className="flex flex-col gap-4 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Row label="Bank name" id="party-bank-name">
                    <Input
                      id="party-bank-name"
                      ai={aiAutofill.isAiField("bankName")}
                      value={form.bankName ?? ""}
                      onChange={(e) => set({ bankName: e.target.value })}
                    />
                  </Row>
                  <Row label="Bank account" id="party-bank-account">
                    <div className="flex flex-col gap-1 w-full">
                      <div className="flex gap-2">
                        <Input
                          id="party-bank-account"
                          value={form.bankAccountNumber ?? ""}
                          onChange={(e) =>
                            set({ bankAccountNumber: e.target.value })
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            bankVerifyBusy ||
                            (form.bankIfsc ?? "").trim().length !== 11 ||
                            (form.bankAccountNumber ?? "").trim().length < 6
                          }
                          onClick={verifyBankAccountLive}
                          loading={bankVerifyBusy}
                        >
                          Verify Beneficiary
                        </Button>
                      </div>
                      {bankVerifyNote && (
                        <p
                          className={
                            bankVerifyNote.ok
                              ? "text-xs text-muted-foreground"
                              : "text-xs text-destructive"
                          }
                        >
                          {bankVerifyNote.text}
                        </p>
                      )}
                    </div>
                  </Row>
                  <Row label="IFSC" id="party-ifsc">
                    <div className="flex flex-col gap-1 w-full">
                      <Input
                        id="party-ifsc"
                        maxLength={11}
                        loading={ifscAutofill.loading}
                        invalid={ifscAutofill.validFormat === false}
                        value={form.bankIfsc ?? ""}
                        onChange={(e) =>
                          set({ bankIfsc: normalizeIfscInput(e.target.value) })
                        }
                        placeholder="e.g. HDFC0000001"
                        className="uppercase tabular-nums"
                      />
                      {form.bankBranch && (
                        <p className="text-xs text-muted-foreground">
                          {form.bankBranch}
                        </p>
                      )}
                    </div>
                  </Row>
                  <Row label="PAN" id="party-pan">
                    <div className="flex flex-col gap-1 w-full">
                      <div className="flex gap-2">
                        <Input
                          id="party-pan"
                          maxLength={10}
                          ai={aiAutofill.isAiField("pan")}
                          placeholder="AAAAA0000A (or auto from GSTIN)"
                          value={form.pan ?? ""}
                          onChange={(e) =>
                            set({ pan: e.target.value.toUpperCase() })
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            panVerifyBusy ||
                            (form.pan ?? "").trim().length !== 10
                          }
                          onClick={verifyPanLive}
                          loading={panVerifyBusy}
                        >
                          Verify PAN
                        </Button>
                      </div>
                      {panVerifyNote && (
                        <p
                          className={
                            panVerifyNote.isInoperative
                              ? "text-xs text-destructive"
                              : "text-xs text-muted-foreground"
                          }
                        >
                          {panVerifyNote.text}
                        </p>
                      )}
                    </div>
                  </Row>
                  <Row label="MSME Udyam #" id="party-msme">
                    <div className="flex flex-col gap-1 w-full">
                      <div className="flex gap-2">
                        <Input
                          id="party-msme"
                          maxLength={30}
                          placeholder="e.g. UDYAM-MH-01-0001234 (for Sec. 43B(h))"
                          value={form.msmeNumber ?? ""}
                          onChange={(e) =>
                            set({ msmeNumber: e.target.value.toUpperCase() })
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            udyamVerifyBusy || !(form.msmeNumber ?? "").trim()
                          }
                          onClick={verifyUdyamLive}
                          loading={udyamVerifyBusy}
                        >
                          Verify Udyam
                        </Button>
                      </div>
                      {udyamNote && (
                        <p className="text-xs text-muted-foreground">
                          {udyamNote}
                        </p>
                      )}
                    </div>
                  </Row>
                  <Row label="MSME Category">
                    <Select
                      items={[
                        { value: "", label: "Not applicable / Unregistered" },
                        { value: "micro", label: "Micro (43B(h) 45d tracked)" },
                        { value: "small", label: "Small (43B(h) 45d tracked)" },
                        { value: "medium", label: "Medium" },
                      ]}
                      value={form.msmeCategory ?? ""}
                      onValueChange={(val) =>
                        set({
                          msmeCategory:
                            val === "micro" ||
                            val === "small" ||
                            val === "medium"
                              ? val
                              : null,
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label="MSME Category"
                        className="w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="">
                          Not applicable / Unregistered
                        </SelectItem>
                        <SelectItem value="micro">
                          Micro (43B(h) 45d tracked)
                        </SelectItem>
                        <SelectItem value="small">
                          Small (43B(h) 45d tracked)
                        </SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                      </SelectPopup>
                    </Select>
                  </Row>
                  <Row label="Entity status">
                    <Select
                      items={[
                        { value: "", label: "Not specified" },
                        { value: "individual_huf", label: "Individual / HUF" },
                        {
                          value: "company_firm_other",
                          label: "Company / Firm / Others",
                        },
                      ]}
                      value={form.entityStatus ?? ""}
                      onValueChange={(val) =>
                        set({
                          entityStatus:
                            val === "individual_huf" ||
                            val === "company_firm_other"
                              ? val
                              : null,
                        })
                      }
                    >
                      <SelectTrigger
                        ai={aiAutofill.isAiField("entityStatus")}
                        className="w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="">Not specified</SelectItem>
                        <SelectItem value="individual_huf">
                          Individual / HUF
                        </SelectItem>
                        <SelectItem value="company_firm_other">
                          Company / Firm / Others
                        </SelectItem>
                      </SelectPopup>
                    </Select>
                  </Row>
                  <Row label="Default TDS section">
                    <EntityCombobox
                      ariaLabel="Default TDS section"
                      options={TDS_TCS_RULES.filter(
                        (r) => r.kind === "tds" && !r.isRepealed,
                      ).map((r) => ({
                        id: r.code,
                        label: r.label,
                        keywords: `${r.code} ${r.label}`,
                      }))}
                      value={form.defaultTdsSection ?? ""}
                      onValueChange={(val) =>
                        set({ defaultTdsSection: val || null })
                      }
                      placeholder="None (no default TDS)"
                      searchPlaceholder="Search TDS section (e.g. 194C, 194J)…"
                      entityNoun="TDS section"
                      entityPlural="TDS sections"
                      allowClear
                      clearLabel="None"
                      aiSuggested={aiAutofill.isAiField("defaultTdsSection")}
                    />
                  </Row>
                  <Row label="Default TCS section">
                    <EntityCombobox
                      ariaLabel="Default TCS section"
                      options={TDS_TCS_RULES.filter(
                        (r) => r.kind === "tcs" && !r.isRepealed,
                      ).map((r) => ({
                        id: r.code,
                        label: r.label,
                        keywords: `${r.code} ${r.label}`,
                      }))}
                      value={form.defaultTcsSection ?? ""}
                      onValueChange={(val) =>
                        set({ defaultTcsSection: val || null })
                      }
                      placeholder="None (no default TCS)"
                      searchPlaceholder="Search TCS section (e.g. 206C)…"
                      entityNoun="TCS section"
                      entityPlural="TCS sections"
                      allowClear
                      clearLabel="None"
                    />
                  </Row>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="flex flex-col gap-0.5">
                    <Label
                      htmlFor="party-billwise-enabled"
                      className="cursor-pointer"
                    >
                      Bill-wise tracking (maintain balances bill by bill)
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Track due dates, ageing buckets, and against-reference
                      settlements.
                    </span>
                  </div>
                  <Switch
                    id="party-billwise-enabled"
                    checked={form.billWiseEnabled ?? true}
                    onCheckedChange={(checked) =>
                      set({ billWiseEnabled: checked })
                    }
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {formSide === "debtor" ? (
                    <Row label="Default salesperson / rep">
                      <EntityCombobox
                        allowClear
                        ariaLabel="Default salesperson"
                        clearLabel="None"
                        entityNoun="salesperson"
                        entityPlural="salespersons"
                        options={partyDefaultOpts.salespersons.map((s) => ({
                          id: s.name,
                          label: s.name,
                          keywords: s.name,
                        }))}
                        placeholder="None (choose on invoice)"
                        searchPlaceholder="Search team member / salesperson…"
                        value={form.defaultSalesperson ?? ""}
                        onValueChange={(val) =>
                          set({ defaultSalesperson: val || null })
                        }
                      />
                    </Row>
                  ) : (
                    <Row label="Default expense ledger">
                      <EntityCombobox
                        allowClear
                        ariaLabel="Default expense ledger"
                        clearLabel="None"
                        entityNoun="expense ledger"
                        entityPlural="expense ledgers"
                        options={partyDefaultOpts.expenseLedgers.map((l) => ({
                          id: l.id,
                          label: l.code ? `${l.name} (${l.code})` : l.name,
                          keywords: `${l.name} ${l.code ?? ""}`,
                        }))}
                        placeholder="None (choose per bill)"
                        searchPlaceholder="Search expense ledger…"
                        value={form.defaultExpenseLedgerId ?? ""}
                        onValueChange={(val) =>
                          set({ defaultExpenseLedgerId: val || null })
                        }
                      />
                    </Row>
                  )}
                  <Row label="Default warehouse / godown">
                    <EntityCombobox
                      allowClear
                      ariaLabel="Default warehouse"
                      clearLabel="Company default"
                      entityNoun="warehouse"
                      entityPlural="warehouses"
                      options={partyDefaultOpts.godowns.map((g) => ({
                        id: g.id,
                        label: g.name,
                        keywords: g.name,
                      }))}
                      placeholder="Company default"
                      searchPlaceholder="Search warehouse / godown…"
                      value={form.defaultGodownId ?? ""}
                      onValueChange={(val) =>
                        set({ defaultGodownId: val || null })
                      }
                    />
                  </Row>
                </div>
                <CpcAnalysisDefaultsSection
                  defaultCostCentreId={form.defaultCostCentreId ?? null}
                  defaultProfitCentreId={form.defaultProfitCentreId ?? null}
                  onDefaultCostCentreChange={(id) =>
                    set({ defaultCostCentreId: id })
                  }
                  onDefaultProfitCentreChange={(id) =>
                    set({ defaultProfitCentreId: id })
                  }
                  helperText={
                    formSide === "debtor"
                      ? "Pre-fills territory / sales cost centre and profit centre on invoices when line or salesperson selection is not specified."
                      : "Pre-fills departmental cost centre and profit centre on service bills and purchases when item selection is not specified."
                  }
                />
              </div>
            )}
          </FormWell>
        </DialogPanel>
        <DialogFooter>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || !duplicateCheck.canSubmit}
            size="sm"
            onClick={save}
          >
            {party ? "Save party" : "Create party"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reading, setReading] = useState(false);
  const [upload, setUpload] = useState<PartyUpload | null>(null);
  const [preview, setPreview] = useState<{
    rows: unknown[];
    problems: { line: number; message: string }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    inserted: number;
    problems: { line: number; message: string }[];
  } | null>(null);

  function reset() {
    setUpload(null);
    setPreview(null);
    setError(null);
    setResult(null);
  }

  function chooseFile(file?: File | null) {
    if (!file) return;
    setError(null);
    setResult(null);
    setPreview(null);
    setReading(true);
    void readPartyFile(file)
      .then(async (next) => {
        setUpload(next);
        const response = await previewPartiesAction(next);
        if (!response.ok) {
          setError(response.error);
          return;
        }
        setPreview(response.data);
      })
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "The file could not be read.",
        ),
      )
      .finally(() => {
        setReading(false);
      });
  }

  function runImport() {
    if (!upload) return;
    startTransition(async () => {
      setError(null);
      const outcome = await importPartiesAction(upload);
      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }
      setResult(outcome.data);
      invalidateGridResource("parties");
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Import parties</DialogTitle>
          <DialogDescription>
            Upload a CSV or Excel file with Name, Side (Customer / Supplier),
            Phone, and GSTIN columns.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {result ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-medium text-success" role="status">
                Imported {result.inserted}{" "}
                {result.inserted === 1 ? "party" : "parties"}.
                {result.problems.length > 0
                  ? ` ${result.problems.length} row(s) need attention.`
                  : " No row errors."}
              </p>
              {result.problems.length > 0 && (
                <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">
                    {result.problems.length} rows had issues:
                  </p>
                  <ul
                    aria-label="Party import row errors"
                    className="list-disc pl-4"
                  >
                    {result.problems.map((p, i) => (
                      <li key={i}>
                        Row {p.line}: {p.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="party-import-file">File</Label>
                <Input
                  id="party-import-file"
                  type="file"
                  accept=".csv, .xlsx"
                  className="cursor-pointer"
                  disabled={reading || isPending}
                  onChange={(e) => chooseFile(e.target.files?.[0])}
                />
              </div>
              {preview && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm" role="status">
                    Preview: {preview.rows.length} valid{" "}
                    {preview.rows.length === 1 ? "party" : "parties"}.
                    {preview.problems.length > 0
                      ? ` ${preview.problems.length} row(s) need attention.`
                      : " No row errors."}
                  </p>
                  {preview.problems.length > 0 && (
                    <ul
                      aria-label="Party import row errors"
                      className="list-disc pl-4 text-xs text-muted-foreground"
                    >
                      {preview.problems.map((p, i) => (
                        <li key={i}>
                          Row {p.line}: {p.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
          {!result && (
            <Button
              disabled={!upload || isPending || reading}
              size="sm"
              onClick={runImport}
            >
              {isPending
                ? "Importing…"
                : preview && preview.problems.length > 0
                  ? "Import valid rows"
                  : "Import"}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
