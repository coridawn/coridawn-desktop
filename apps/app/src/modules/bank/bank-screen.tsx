"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { BankOverview } from "@/app/(shell)/banking/actions";
import {
  bankCategorySuggestionAction,
  confirmMatchAction,
  createBankAccountAction,
  deleteBankAccountAction,
  ignoreBankRowAction,
  importStatementAction,
  previewStatementAction,
  rejectMatchAction,
  setBankCategoryAction,
  suggestMatchesAction,
  teachBankRuleAction,
  updateBankAccountAction,
  verifyBankAccountAction,
} from "@/app/(shell)/banking/actions";
import { normalizeIfscInput, useIfscAutofill } from "@/hooks/use-ifsc-autofill";
import type { VoucherAccountOption } from "@/app/(shell)/vouchers/actions";
import type {
  BankAccountRow,
  BankMapping,
  BankRow,
  MatchSuggestion,
  PreviewResult,
} from "@coridawn/services/bank";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { formatINR } from "@coridawn/i18n";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Money } from "@coridawn/ui/components/ui/money";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  EditIcon,
  LandmarkIcon,
  PaperclipIcon,
  TrashIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import { DataToolbar } from "@coridawn/ui/components/patterns/data-toolbar";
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
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import {
  filterRowsByQuery,
  serializeFormulaSafeCsv,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@coridawn/ui/lib/table-query";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  compareDecimalValues,
  fromSortingState,
  resolveTableUpdater,
  toSortingState,
} from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";

type Upload = { name: string; text?: string; base64?: string };
type Feedback = { kind: "ok" | "error"; text: string };

const NONE = "__none";

const MAPPING_FIELDS: Array<{
  key: keyof BankMapping;
  label: string;
  required?: boolean;
}> = [
  { key: "date", label: "Date", required: true },
  { key: "description", label: "Description" },
  { key: "reference", label: "Reference" },
  { key: "debit", label: "Money out" },
  { key: "credit", label: "Money in" },
  { key: "amount", label: "Amount (single column)" },
  { key: "type", label: "Money in / out column" },
  { key: "balance", label: "Balance" },
];

function readFile(file: File): Promise<Upload> {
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

function mappingOf(guess: BankMapping): Record<keyof BankMapping, string> {
  return {
    date: guess.date ?? "",
    description: guess.description ?? "",
    reference: guess.reference ?? "",
    debit: guess.debit ?? "",
    credit: guess.credit ?? "",
    amount: guess.amount ?? "",
    type: guess.type ?? "",
    balance: guess.balance ?? "",
  };
}

function cleanMapping(form: Record<keyof BankMapping, string>): BankMapping {
  const out: BankMapping = { date: form.date };
  for (const field of MAPPING_FIELDS) {
    if (field.key === "date") continue;
    const value = form[field.key];
    if (value && value !== NONE) {
      out[field.key] = value;
    }
  }
  return out;
}

export function BankScreen({
  overview,
  accounts,
}: {
  overview: BankOverview;
  accounts: VoucherAccountOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<BankAccountRow | null>(null);
  const [deleteBank, setDeleteBank] = useState<BankAccountRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [matchState, setMatchState] = useState<{
    row: BankRow;
    suggestions: MatchSuggestion[];
  } | null>(null);
  const [categoryState, setCategoryState] = useState<{
    row: BankRow;
    suggestion: { accountId: string; accountName: string } | null;
  } | null>(null);
  const [loadingRow, setLoadingRow] = useState<string | null>(null);

  function openMatch(row: BankRow) {
    setLoadingRow(row.id);
    void suggestMatchesAction(row.id)
      .then((result) => {
        if (result.ok) setMatchState({ row, suggestions: result.data });
        else setFeedback({ kind: "error", text: result.error });
      })
      .finally(() => setLoadingRow(null));
  }

  function openCategory(row: BankRow) {
    setLoadingRow(row.id);
    void bankCategorySuggestionAction(row.id)
      .then((result) => {
        if (result.ok) setCategoryState({ row, suggestion: result.data });
        else setFeedback({ kind: "error", text: result.error });
      })
      .finally(() => setLoadingRow(null));
  }

  const canWrite = overview.canWrite;
  const [accountId, setAccountId] = useState(overview.accounts[0]?.id ?? "");

  useAssistantPageContext({
    pathname: "/banking",
    pageTitle: "Money & Banking",
    module: "banking",
    visibleSummary: {
      bankAccountCount: overview.accounts.length,
      statementLines: overview.rows.length,
      unmatchedLines: overview.rows.filter((r) => r.status === "unmatched")
        .length,
    },
  });
  const [upload, setUpload] = useState<Upload | null>(null);
  const [preview, setPreview] = useState<
    (PreviewResult & { mapping: BankMapping }) | null
  >(null);
  const [mappingForm, setMappingForm] = useState<Record<
    keyof BankMapping,
    string
  > | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  function loadPreview(file: Upload, target: string, mapping?: BankMapping) {
    setReading(true);
    setFileError(null);
    void previewStatementAction(target, file, mapping)
      .then((result) => {
        if (result.ok) {
          setPreview(result.data);
          setMappingForm(mappingOf(result.data.mapping));
        } else {
          setFileError(result.error);
        }
      })
      .finally(() => setReading(false));
  }

  function onFile(file: File | undefined) {
    if (!file || !accountId) return;
    void readFile(file)
      .then((next) => {
        setUpload(next);
        loadPreview(next, accountId);
      })
      .catch((error: unknown) =>
        setFileError(
          error instanceof Error
            ? error.message
            : "The file could not be read.",
        ),
      );
  }

  function reapplyMapping() {
    if (!upload || !mappingForm?.date) {
      setFileError("Choose the column that holds the date.");
      return;
    }
    loadPreview(upload, accountId, cleanMapping(mappingForm));
  }

  function doImport() {
    if (!upload || !mappingForm?.date) return;
    startTransition(async () => {
      setFeedback(null);
      const result = await importStatementAction(
        accountId,
        upload,
        cleanMapping(mappingForm),
      );
      if (result.ok) {
        setFeedback({
          kind: "ok",
          text: `Imported ${result.data.inserted} line(s), skipped ${result.data.skipped} duplicate or invalid line(s).`,
        });
        setPreview(null);
        setMappingForm(null);
        setUpload(null);
        setImportOpen(false);
        router.refresh();
      } else {
        setFeedback({ kind: "error", text: result.error });
      }
    });
  }

  const unmatchedCount = overview.rows.filter(
    (r) => r.status === "unmatched",
  ).length;
  const matchedCount = overview.rows.filter(
    (r) => r.status === "matched",
  ).length;

  const [search, setSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [density, setDensity] = useState<"comfortable" | "compact">("compact");

  const filterFields = useMemo<FilterFieldDef[]>(
    () => [
      {
        id: "status",
        label: "Status",
        type: "status",
        options: [
          { value: "unmatched", label: "Open / Unmatched" },
          { value: "matched", label: "Matched" },
          { value: "ignored", label: "Ignored" },
        ],
      },
      {
        id: "amount",
        label: "Amount",
        type: "money",
      },
      {
        id: "date",
        label: "Date",
        type: "date",
      },
      { id: "description", label: "Description", type: "text" },
      { id: "reference", label: "Reference", type: "text" },
      { id: "credit", label: "Money in", type: "money" },
      { id: "debit", label: "Money out", type: "money" },
    ],
    [],
  );

  const tabs = [
    { id: "all", label: "All statement lines", count: overview.rows.length },
    { id: "unmatched", label: "Open / Unmatched", count: unmatchedCount },
    { id: "matched", label: "Matched", count: matchedCount },
  ];

  const filteredRows = useMemo(() => {
    const result = overview.rows.filter((r) => {
      if (activeTab === "unmatched") return r.status === "unmatched";
      if (activeTab === "matched") return r.status === "matched";
      return true;
    });

    return filterRowsByQuery(
      result,
      search,
      filterFields,
      activeFilters,
      (row, fieldId) => {
        switch (fieldId) {
          case "status":
            return row.status;
          case "amount":
          case "total":
            return new Decimal(row.credit || "0").greaterThan(0)
              ? row.credit
              : row.debit;
          case "date":
            return row.txnDate;
          case "description":
            return row.description;
          case "reference":
            return row.reference ?? "";
          case "credit":
            return row.credit;
          case "debit":
            return row.debit;
          default:
            return "";
        }
      },
    );
  }, [overview.rows, activeTab, search, activeFilters, filterFields]);

  const exportBankCsv = () => {
    const headers = [
      "Date",
      "Description",
      "Reference",
      "Money in",
      "Money out",
      "Status",
    ];
    const dataMatrix = filteredRows.map((r) => [
      r.txnDate,
      r.description,
      r.reference ?? "",
      r.credit,
      r.debit,
      r.status,
    ]);
    const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bank-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const bankColumns = useMemo<
    ColumnDef<DataGridFeatures, BankRow, unknown>[]
  >(() => {
    const cols: ColumnDef<DataGridFeatures, BankRow, unknown>[] = [
      {
        id: "__row_number",
        accessorFn: (_row, idx) => idx + 1,
        header: () => (
          <span className="block w-full text-center text-xs text-muted-foreground/75">
            #
          </span>
        ),
        size: 44,
        minSize: 40,
        maxSize: 52,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        meta: {
          headerClassName: "w-11 text-center",
          cellClassName:
            "w-11 text-center text-xs text-muted-foreground/80 tabular-nums",
        },
        cell: ({ row, table }) => {
          const p = table.atoms.pagination?.get();
          const idx = (p?.pageIndex ?? 0) * (p?.pageSize ?? 0) + row.index + 1;
          return (
            <span className="block w-full text-center tabular-nums">{idx}</span>
          );
        },
      },
      {
        id: "txnDate",
        accessorFn: (row) => row.txnDate,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Date" visibility />
        ),
        cell: ({ row }) => <DateText value={row.original.txnDate} />,
        sortFn: "datetime",
        size: 112,
        minSize: 100,
        meta: { headerTitle: "Date" },
      },
      {
        id: "description",
        accessorFn: (row) => row.description,
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title="Description"
            visibility
          />
        ),
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate font-medium"
            title={row.original.description}
          >
            {row.original.description}
          </span>
        ),
        sortFn: "alphanumeric",
        size: 260,
        minSize: 180,
        meta: { headerTitle: "Description" },
      },
      {
        id: "reference",
        accessorFn: (row) => row.reference ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reference" visibility />
        ),
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate text-xs text-muted-foreground"
            title={row.original.reference ?? undefined}
          >
            {row.original.reference || "—"}
          </span>
        ),
        sortFn: "alphanumeric",
        size: 145,
        minSize: 110,
        meta: { headerTitle: "Reference" },
      },
      {
        id: "credit",
        accessorFn: (row) => row.credit,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Money in" visibility />
        ),
        cell: ({ row }) =>
          new Decimal(row.original.credit).greaterThan(0) ? (
            <span className="text-success font-medium">
              <Money value={row.original.credit} tabular />
            </span>
          ) : (
            "—"
          ),
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Money in",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "debit",
        accessorFn: (row) => row.debit,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Money out" visibility />
        ),
        cell: ({ row }) =>
          Number(row.original.debit) > 0 ? (
            <Money value={row.original.debit} tabular />
          ) : (
            "—"
          ),
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Money out",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "status",
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" visibility />
        ),
        size: 112,
        minSize: 96,
        cell: ({ row }) => (
          <Badge
            className="shrink-0 whitespace-nowrap"
            variant={
              row.original.status === "matched"
                ? "success-light"
                : row.original.status === "unmatched"
                  ? "warning-light"
                  : "secondary"
            }
          >
            {row.original.status === "matched"
              ? "Matched"
              : row.original.status === "unmatched"
                ? "Open"
                : "Ignored"}
          </Badge>
        ),
        sortFn: "alphanumeric",
        meta: { headerTitle: "Status" },
      },
    ];
    if (canWrite) {
      cols.push({
        id: "actions",
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 236,
        minSize: 220,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.original.status === "unmatched" && (
              <>
                <Button
                  disabled={loadingRow === row.original.id}
                  size="sm"
                  onClick={() => openMatch(row.original)}
                >
                  Match
                </Button>
                <Button
                  disabled={loadingRow === row.original.id}
                  size="sm"
                  variant="secondary"
                  onClick={() => openCategory(row.original)}
                >
                  Category
                </Button>
                <Button
                  disabled={loadingRow === row.original.id}
                  size="sm"
                  variant="tertiary"
                  onClick={() => {
                    startTransition(async () => {
                      await ignoreBankRowAction(row.original.id);
                      router.refresh();
                    });
                  }}
                >
                  Ignore
                </Button>
              </>
            )}
          </div>
        ),
        meta: { headerTitle: "Actions" },
      });
    }
    return cols;
  }, [canWrite, loadingRow, router]);

  const sorting = toSortingState(sorts);
  const table = useTable({
    features: dataGridFeatures,
    data: filteredRows,
    columns: bankColumns,
    getRowId: (row) => row.id,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { sorting },
    onSortingChange: (updater) =>
      setSorts(fromSortingState(resolveTableUpdater(updater, sorting))),
  });
  const visibleRows = table.getRowModel().rows.map((row) => row.original);
  const creditTotal = visibleRows.reduce(
    (total, row) => total.plus(row.credit),
    new Decimal(0),
  );
  const debitTotal = visibleRows.reduce(
    (total, row) => total.plus(row.debit),
    new Decimal(0),
  );

  return (
    <div className="flex flex-col gap-6">
      {feedback && (
        <div
          className={
            feedback.kind === "ok"
              ? "rounded-lg border border-success/40 bg-success/8 px-4 py-2.5 text-sm"
              : "rounded-lg border border-destructive/40 bg-destructive/8 px-4 py-2.5 text-sm"
          }
          role="status"
        >
          {feedback.text}
        </div>
      )}

      {/* Account Cards Row directly on L1 */}
      {overview.reconciliation.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {overview.reconciliation.map((item) => {
            const fullAccount = overview.accounts.find(
              (acc) => acc.id === item.accountId,
            );
            return (
              <div
                key={item.accountId}
                className="flex flex-col justify-between rounded-xl bg-card p-4 gap-3 shadow-(--p-shadow-container)"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-chart-1/10 text-chart-1">
                      <LandmarkIcon className="size-4" aria-hidden="true" />
                    </div>
                    <span className="font-semibold text-sm text-foreground">
                      {item.accountName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Badge
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      variant={item.unmatched > 0 ? "warning" : "success"}
                    >
                      {item.unmatched > 0
                        ? `${item.unmatched} open`
                        : "Reconciled"}
                    </Badge>
                    {canWrite && fullAccount && (
                      <>
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Edit bank account ${item.accountName}`}
                          onClick={() => {
                            setEditingBank(fullAccount);
                            setAddOpen(true);
                          }}
                        >
                          <EditIcon aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="tertiary"
                          aria-label={`Delete bank account ${item.accountName}`}
                          onClick={() => setDeleteBank(fullAccount)}
                        >
                          <TrashIcon aria-hidden="true" className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs border-t border-border pt-2.5">
                  <dt className="text-muted-foreground text-xs">
                    Book balance
                  </dt>
                  <dd className="text-right font-semibold tabular-nums text-foreground">
                    {formatINR(item.bookBalance)}
                  </dd>
                  <dt className="text-muted-foreground text-xs">Statement</dt>
                  <dd className="text-right font-semibold tabular-nums text-foreground">
                    {item.statementBalance === null
                      ? "—"
                      : formatINR(item.statementBalance)}
                  </dd>
                  <dt className="text-muted-foreground text-xs">Difference</dt>
                  <dd className="text-right font-semibold tabular-nums text-foreground">
                    {item.difference === null
                      ? "—"
                      : formatINR(item.difference)}
                  </dd>
                </dl>
              </div>
            );
          })}
        </div>
      )}

      {/* Action / Reconciler Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card p-4 shadow-(--p-shadow-container)">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-semibold text-sm text-foreground">
            Statement Matching & Reconciler
          </h2>
          <p className="text-xs text-muted-foreground">
            Review statement lines, confirm smart matches, and link payments
            directly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <Button
              type="button"
              size="md"
              shape="control"
              variant="secondary"
              onClick={() => {
                setEditingBank(null);
                setAddOpen(true);
              }}
            >
              Add bank account
            </Button>
          )}
          {canWrite && (
            <Button
              size="md"
              shape="control"
              data-primary-cta=""
              onClick={() => setImportOpen(true)}
            >
              Import statement
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-card shadow-container">
        <div className="border-b border-border-subdued px-4 py-2">
          <SavedViewTabs
            value={activeTab}
            tabs={tabs}
            onValueChange={setActiveTab}
            storageKey="banking"
          />
        </div>

        <div className="border-b border-border-subdued px-4 py-2.5">
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            recordCount={filteredRows.length}
            searchPlaceholder="Search statement lines by description or reference, or type amount:>5000..."
            filterFields={filterFields}
            activeFilters={activeFilters}
            onFiltersChange={setActiveFilters}
            sortableColumns={[
              { id: "txnDate", label: "Date" },
              { id: "description", label: "Description" },
              { id: "credit", label: "Money in" },
              { id: "debit", label: "Money out" },
              { id: "status", label: "Status" },
            ]}
            sorts={sorts}
            onSortsChange={setSorts}
            density={density}
            onDensityChange={setDensity}
            onExportCsv={exportBankCsv}
            onExportExcel={exportBankCsv}
          />
        </div>

        {/* Statement Lines Table */}
        {overview.rows.length === 0 ? (
          <div className="p-6">
            <EmptyScene
              illustration="banking-reconciliation-empty"
              icon={LandmarkIcon}
              title="No statement lines"
              description="No statement lines imported yet. Use Import statement above to upload a CSV or Excel statement."
            />
          </div>
        ) : (
          <DataGridContainer className="border-0 bg-transparent shadow-none">
            <DataGrid
              table={table}
              recordCount={filteredRows.length}
              emptyMessage={
                Boolean(search.trim()) ||
                activeFilters.length > 0 ||
                activeTab !== "all" ? (
                  <div className="flex flex-col items-center justify-center gap-2">
                    <p className="text-sm font-medium text-foreground">
                      No statement lines match your active filters or search.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSearch("");
                        setActiveFilters([]);
                        setActiveTab("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                ) : (
                  "No statement lines in this filter view."
                )
              }
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                dense: density === "compact",
                columnsVisibility: true,
                columnsResizable: true,
                columnsPinnable: true,
                columnsMovable: true,
                cellSelection: true,
              }}
            >
              <DataGridScrollArea>
                <DataGridTable
                  footerContent={
                    visibleRows.length > 0 ? (
                      <DataGridTableFootRow>
                        {table.getVisibleLeafColumns().map((column, index) => (
                          <DataGridTableFootRowCell
                            key={column.id}
                            className={
                              column.id === "credit" || column.id === "debit"
                                ? "text-right tabular-nums"
                                : undefined
                            }
                          >
                            {column.id === "credit" ? (
                              <Money value={creditTotal.toFixed(2)} />
                            ) : column.id === "debit" ? (
                              <Money value={debitTotal.toFixed(2)} />
                            ) : index === 0 ? (
                              `Total (${visibleRows.length} ${
                                visibleRows.length === 1 ? "row" : "rows"
                              })`
                            ) : null}
                          </DataGridTableFootRowCell>
                        ))}
                      </DataGridTableFootRow>
                    ) : undefined
                  }
                />
              </DataGridScrollArea>
            </DataGrid>
          </DataGridContainer>
        )}
      </div>

      {/* Import Statement Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogPopup className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Import bank statement</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 p-6 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                Target account
              </Label>
              <Select
                items={overview.accounts.map((account) => ({
                  value: account.id,
                  label: account.name,
                }))}
                onValueChange={(value) => {
                  setAccountId(String(value ?? ""));
                  setPreview(null);
                  setMappingForm(null);
                  setUpload(null);
                }}
                value={accountId}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectPopup>
                  {overview.accounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor="statement-file"
              >
                Statement file (.csv, .xlsx, .ofx, .qfx)
              </Label>
              <Input
                accept=".csv,.xlsx,.ofx,.qfx"
                className="cursor-pointer"
                disabled={!canWrite || !accountId}
                id="statement-file"
                onChange={(event) => onFile(event.target.files?.[0])}
                type="file"
              />
              {reading && (
                <span className="text-xs text-muted-foreground">
                  Reading file…
                </span>
              )}
            </div>

            {fileError && (
              <p className="text-xs text-destructive">{fileError}</p>
            )}

            {preview && mappingForm && (
              <div className="flex flex-col gap-3 border-t border-border pt-4">
                <span className="text-xs font-semibold text-foreground">
                  Column Mapping
                </span>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MAPPING_FIELDS.slice(0, 4).map((field) => (
                    <div className="flex flex-col gap-1" key={field.key}>
                      <Label className="text-xs text-muted-foreground">
                        {field.label} {field.required && "*"}
                      </Label>
                      <Select
                        items={[
                          ...(field.required
                            ? []
                            : [{ value: NONE, label: "Not in this file" }]),
                          ...preview.headers.map((header) => ({
                            value: header,
                            label: header,
                          })),
                        ]}
                        onValueChange={(value) =>
                          setMappingForm({
                            ...mappingForm,
                            [field.key]:
                              value === NONE ? "" : String(value ?? ""),
                          })
                        }
                        value={
                          mappingForm[field.key] || (field.required ? "" : NONE)
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose a column" />
                        </SelectTrigger>
                        <SelectPopup>
                          {!field.required && (
                            <SelectItem value={NONE}>
                              Not in this file
                            </SelectItem>
                          )}
                          {preview.headers.map((header) => (
                            <SelectItem key={header} value={header}>
                              {header}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={reading}
                    onClick={reapplyMapping}
                  >
                    Refresh mapping
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canWrite || pending || !mappingForm.date}
                    onClick={doImport}
                    loading={pending}
                  >
                    {`Import ${preview.rows.length} line(s)`}
                  </Button>
                </div>

                {preview.problems.length > 0 && (
                  <ul className="rounded-md border border-warning/40 bg-warning/8 px-3 py-2 text-xs">
                    {preview.problems.slice(0, 8).map((problem) => (
                      <li key={`${problem.line}-${problem.message}`}>
                        Line {problem.line}: {problem.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setImportOpen(false)}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Add / Edit Bank Account Dialog */}
      <AddAccountDialog
        key={editingBank?.id ?? "new-bank-account"}
        open={addOpen}
        editing={editingBank}
        onClose={() => {
          setAddOpen(false);
          setEditingBank(null);
        }}
        onSaved={(name, isEdit) => {
          setAddOpen(false);
          setEditingBank(null);
          setFeedback({
            kind: "ok",
            text: `Bank account "${name}" ${isEdit ? "updated" : "created"}.`,
          });
          router.refresh();
        }}
        accounts={accounts}
      />

      {/* Delete Bank Account AlertDialog */}
      <AlertDialog
        open={Boolean(deleteBank)}
        onOpenChange={(next) => {
          if (!pending && !next) setDeleteBank(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteBank?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the bank account link permanently if no imported
              statement rows or ledger vouchers reference it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={() => setDeleteBank(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              size="sm"
              disabled={pending}
              loading={pending}
              onClick={() => {
                if (!deleteBank) return;
                const target = deleteBank;
                startTransition(async () => {
                  const res = await deleteBankAccountAction(target.id);
                  if (!res.ok) {
                    setFeedback({ kind: "error", text: res.error });
                    setDeleteBank(null);
                    return;
                  }
                  if (res.data.blocked) {
                    setFeedback({
                      kind: "error",
                      text:
                        res.data.reason ??
                        "Bank account has statements or vouchers.",
                    });
                    setDeleteBank(null);
                    return;
                  }
                  setFeedback({
                    kind: "ok",
                    text: `Removed bank account "${target.name}".`,
                  });
                  setDeleteBank(null);
                  router.refresh();
                });
              }}
            >
              Delete account
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Match Suggestion Dialog */}
      {matchState && (
        <MatchDialog
          canWrite={canWrite}
          onClose={() => setMatchState(null)}
          onDone={(text) => {
            setMatchState(null);
            setFeedback({ kind: "ok", text });
            router.refresh();
          }}
          onError={(text) => setFeedback({ kind: "error", text })}
          row={matchState.row}
          suggestions={matchState.suggestions}
        />
      )}

      {/* Category Suggestion Dialog */}
      {categoryState && (
        <CategoryDialog
          accounts={accounts}
          onClose={() => setCategoryState(null)}
          onDone={(text) => {
            setCategoryState(null);
            setFeedback({ kind: "ok", text });
            router.refresh();
          }}
          onError={(text) => setFeedback({ kind: "error", text })}
          row={categoryState.row}
          suggestion={categoryState.suggestion}
        />
      )}
    </div>
  );
}

function AddAccountDialog({
  open,
  editing,
  onClose,
  onSaved,
  accounts,
}: {
  open: boolean;
  editing: BankAccountRow | null;
  onClose: () => void;
  onSaved: (name: string, isEdit: boolean) => void;
  accounts: VoucherAccountOption[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fullAccountNo, setFullAccountNo] = useState("");
  const [verifyingBank, setVerifyingBank] = useState(false);
  const [bankAi, setBankAi] = useState(false);
  const [verifyMeta, setVerifyMeta] = useState<{
    accountExists: boolean;
    nameAtBank: string | null;
  } | null>(null);
  const [form, setForm] = useState({
    name: editing?.name ?? "",
    bankName: editing?.bankName ?? "",
    accountLast4: editing?.accountLast4 ?? "",
    ifsc: editing?.ifsc ?? "",
    ledgerAccountId:
      editing?.ledgerAccountId ??
      accounts.find((account) => /bank/i.test(account.name))?.id ??
      "",
    openingBalance: editing?.openingBalance ?? "",
    openingOn: editing?.openingOn ?? "",
  });

  const ifscAutofill = useIfscAutofill({
    value: form.ifsc,
    disabled: !open,
    onResolved: (data) => {
      setForm((prev) => {
        const nextBank = [data.bank, data.branch].filter(Boolean).join(" — ");
        const shouldFill =
          Boolean(nextBank) && (!prev.bankName.trim() || bankAi);
        if (shouldFill) setBankAi(true);
        return {
          ...prev,
          ifsc: data.ifsc,
          bankName: shouldFill ? nextBank : prev.bankName,
        };
      });
    },
  });

  async function handleVerifyBankAccount() {
    const cleanIfsc = form.ifsc.trim().toUpperCase();
    const cleanAcc = fullAccountNo.replace(/\s+/g, "");
    if (cleanIfsc.length !== 11 || cleanAcc.length < 6) {
      setError("Enter an 11-char IFSC and full bank account number to verify.");
      return;
    }
    setError(null);
    setVerifyingBank(true);
    try {
      const res = await verifyBankAccountAction({
        ifsc: cleanIfsc,
        accountNumber: cleanAcc,
        expectedName: form.name.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setVerifyMeta({
        accountExists: res.data.accountExists,
        nameAtBank: res.data.nameAtBank,
      });
      setForm((prev) => ({
        ...prev,
        accountLast4: res.data.accountNumberLast4,
      }));
    } finally {
      setVerifyingBank(false);
    }
  }

  function save() {
    setError(null);
    if (form.name.trim() === "") {
      setError("Give the account a name.");
      return;
    }
    if (!form.ledgerAccountId) {
      setError(
        "Choose the account in your books that this bank account belongs to.",
      );
      return;
    }
    if (
      form.openingBalance.trim() &&
      !/^-?\d+(\.\d{1,2})?$/.test(form.openingBalance.trim())
    ) {
      setError("Opening balance must be an amount such as 10000 or 10000.00.");
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      bankName: form.bankName.trim() || null,
      accountLast4: form.accountLast4.trim() || null,
      ifsc: form.ifsc.trim() || null,
      ledgerAccountId: form.ledgerAccountId,
      openingBalance: form.openingBalance.trim() || undefined,
      openingOn: form.openingOn || null,
    };
    const op = editing
      ? updateBankAccountAction(editing.id, payload)
      : createBankAccountAction(payload);
    void op
      .then((result) => {
        if (result.ok) onSaved(form.name.trim(), Boolean(editing));
        else setError(result.error);
      })
      .finally(() => setSaving(false));
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit bank account" : "Add a bank account"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 p-6 pt-2 sm:grid-cols-2">
          <div className="flex flex-col gap-1 sm:col-span-2">
            <Label className="text-xs">Name</Label>
            <Input
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              placeholder="Current account"
              value={form.name}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Bank</Label>
            <Input
              ai={bankAi}
              onChange={(event) => {
                setBankAi(false);
                setForm({ ...form, bankName: event.target.value });
              }}
              value={form.bankName}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Last four digits</Label>
            <Input
              inputMode="numeric"
              maxLength={4}
              onChange={(event) =>
                setForm({ ...form, accountLast4: event.target.value })
              }
              value={form.accountLast4}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">IFSC</Label>
            <Input
              maxLength={11}
              loading={ifscAutofill.loading}
              invalid={ifscAutofill.validFormat === false}
              onChange={(event) =>
                setForm({
                  ...form,
                  ifsc: normalizeIfscInput(event.target.value),
                })
              }
              placeholder="e.g. HDFC0000001"
              value={form.ifsc}
              className="uppercase tabular-nums"
            />
            {ifscAutofill.result && (
              <p className="text-xs text-muted-foreground">
                {ifscAutofill.result.branch}, {ifscAutofill.result.city},{" "}
                {ifscAutofill.result.state}
                {ifscAutofill.result.micr
                  ? ` · MICR ${ifscAutofill.result.micr}`
                  : ""}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">
                Verify bank account (optional full A/c #)
              </Label>
              <Button
                disabled={
                  verifyingBank ||
                  form.ifsc.trim().length !== 11 ||
                  fullAccountNo.trim().length < 6
                }
                onClick={handleVerifyBankAccount}
                size="sm"
                type="button"
                variant="secondary"
                loading={verifyingBank}
              >
                Verify Account
              </Button>
            </div>
            <Input
              inputMode="numeric"
              onChange={(event) => setFullAccountNo(event.target.value)}
              placeholder="Enter full A/c # to verify holder name (only last 4 stored)"
              value={fullAccountNo}
            />
            {verifyMeta && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Badge
                  className="shrink-0 whitespace-nowrap"
                  variant={
                    verifyMeta.accountExists
                      ? "success-light"
                      : "destructive-light"
                  }
                >
                  {verifyMeta.accountExists
                    ? `Active${verifyMeta.nameAtBank ? ` · ${verifyMeta.nameAtBank}` : ""}`
                    : "Account Not Found"}
                </Badge>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Account in your books</Label>
            <Select
              items={accounts.map((account) => ({
                value: account.id,
                label: account.name,
              }))}
              onValueChange={(value) =>
                setForm({ ...form, ledgerAccountId: String(value ?? "") })
              }
              value={form.ledgerAccountId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose an account" />
              </SelectTrigger>
              <SelectPopup>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Opening balance</Label>
            <Input
              inputMode="decimal"
              onChange={(event) =>
                setForm({ ...form, openingBalance: event.target.value })
              }
              placeholder="0.00"
              value={form.openingBalance}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Opening date</Label>
            <DateField
              value={form.openingOn}
              onChange={(val) => setForm({ ...form, openingOn: val })}
            />
          </div>
          {error && (
            <p className="text-xs text-destructive sm:col-span-2">{error}</p>
          )}
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" type="button" variant="secondary">
            Cancel
          </Button>
          <Button disabled={saving} onClick={save} size="sm" type="button">
            {editing ? "Save changes" : "Save account"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MatchDialog({
  row,
  suggestions,
  canWrite,
  onClose,
  onDone,
  onError,
}: {
  row: BankRow;
  suggestions: MatchSuggestion[];
  canWrite: boolean;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  function confirm(suggestion: MatchSuggestion) {
    startTransition(async () => {
      const result = await confirmMatchAction(row.id, suggestion.voucherId);
      if (result.ok) {
        onDone(
          `Matched to ${suggestion.voucherNumber}. A draft entry is ready for you to check.`,
        );
      } else onError(result.error);
    });
  }

  function reject(suggestion: MatchSuggestion) {
    startTransition(async () => {
      const result = await rejectMatchAction(row.id, suggestion.voucherId);
      if (result.ok) onDone("Suggestion removed.");
      else onError(result.error);
    });
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Match statement line</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-wrap items-center justify-between rounded-md border p-3 text-xs">
            <div>
              <span className="font-medium text-foreground">
                {row.description}
              </span>
              <p className="text-muted-foreground">
                <DateText value={row.txnDate} />{" "}
                {row.reference ? `· ${row.reference}` : ""}
              </p>
            </div>
            <div className="text-right">
              <span className="font-semibold tabular-nums text-foreground">
                <Money
                  value={Number(row.credit) > 0 ? row.credit : row.debit}
                  tabular
                />
              </span>
              <p className="text-muted-foreground">
                {Number(row.credit) > 0 ? "Money in" : "Money out"}
              </p>
            </div>
          </div>

          {suggestions.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No matching entries found in your books for this amount and date.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Suggested matches from your books
              </span>
              {suggestions.map((s) => (
                <div
                  key={s.voucherId}
                  className="flex items-center justify-between rounded-md border p-3 text-xs hover:bg-muted/30"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium text-foreground">
                      {s.voucherNumber} · {s.partyName || "Direct entry"}
                    </span>
                    <span className="text-caption">
                      Date: <DateText value={s.date} /> · {s.reason}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">
                      <Money value={s.amount} tabular />
                    </span>
                    {canWrite && (
                      <div className="flex items-center gap-1">
                        <Button
                          disabled={pending}
                          size="sm"
                          onClick={() => confirm(s)}
                        >
                          Confirm
                        </Button>
                        <Button
                          disabled={pending}
                          size="sm"
                          variant="tertiary"
                          className="h-7 text-xs px-1.5"
                          onClick={() => reject(s)}
                        >
                          <XIcon className="size-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button onClick={onClose} size="sm" variant="secondary">
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function CategoryDialog({
  row,
  suggestion,
  accounts,
  onClose,
  onDone,
  onError,
}: {
  row: BankRow;
  suggestion: { accountId: string; accountName: string } | null;
  accounts: VoucherAccountOption[];
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [accountId, setAccountId] = useState(suggestion?.accountId ?? "");
  const [pattern, setPattern] = useState(
    row.description.trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 24),
  );
  const [pending, startTransition] = useTransition();

  function save(category: "line" | "lineAndPattern") {
    if (!accountId) {
      onError("Choose a category first.");
      return;
    }
    startTransition(async () => {
      if (category === "lineAndPattern") {
        if (pattern.trim().length < 3) {
          onError("Use at least three characters so similar lines match.");
          return;
        }
        const rule = await teachBankRuleAction(pattern.trim(), accountId);
        if (!rule.ok) {
          onError(rule.error);
          return;
        }
      }
      const result = await setBankCategoryAction(row.id, accountId);
      if (result.ok) {
        onDone(
          category === "lineAndPattern"
            ? "Category saved and remembered for similar lines."
            : "Category saved for this line.",
        );
      } else onError(result.error);
    });
  }

  const suggestedName = suggestion
    ? (accounts.find((account) => account.id === suggestion.accountId)?.name ??
      suggestion.accountName)
    : null;

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>What is this line?</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 p-6 pt-2">
          <p className="text-xs text-muted-foreground">
            <DateText value={row.txnDate} /> · {row.description}
          </p>
          {suggestedName && (
            <p className="rounded-md border border-info/40 bg-info/8 px-3 py-2 text-xs">
              Similar lines were filed under <strong>{suggestedName}</strong>{" "}
              previously.
            </p>
          )}
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Category</Label>
            <Select
              items={accounts.map((account) => ({
                value: account.id,
                label: account.name,
              }))}
              onValueChange={(value) => setAccountId(String(value ?? ""))}
              value={accountId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectPopup>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Remember lines containing</Label>
            <Input
              onChange={(event) => setPattern(event.target.value)}
              value={pattern}
            />
            <span className="text-xs text-muted-foreground">
              Future statement lines with this text will automatically get this
              category.
            </span>
          </div>
        </div>
        <DialogFooter className="flex justify-end gap-2 p-4 pt-0">
          <Button onClick={onClose} size="sm" variant="tertiary">
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() => save("line")}
            size="sm"
            variant="secondary"
          >
            Just this line
          </Button>
          <Button
            disabled={pending}
            onClick={() => save("lineAndPattern")}
            size="sm"
          >
            <PaperclipIcon aria-hidden="true" className="size-4" />
            Remember it
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
