"use client";
"use no memo";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Avatar, AvatarImage } from "@coridawn/ui/components/ui/avatar";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import { sanitizeCsvCell } from "@coridawn/ui/components/data-grid";
import {
  DownloadIcon,
  FileTextIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  BarChart3Icon,
  SparklesIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { sortRowsMulti, type SortSpec } from "@coridawn/ui/lib/table-query";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";
import { EmptyScene } from "@/components/patterns/empty-scene";
import type { IllustrationName } from "@coridawn/ui/components/ui/illustration";

function illustrationForReport(id: string): IllustrationName {
  if (id === "balance-sheet" || id === "trial-balance") {
    return "reports-balance-sheet-empty";
  }
  if (
    id === "profit-loss" ||
    id === "cc-pnl" ||
    id === "pc-pnl" ||
    id === "pc-comparison"
  ) {
    return "reports-pnl-empty";
  }
  if (id === "day-book" || id === "cash-bank") {
    return "reports-daybook-empty";
  }
  if (
    id === "sales-register" ||
    id === "purchase-register" ||
    id === "journal-register" ||
    id === "stock-movement-register" ||
    id === "cc-voucher-register"
  ) {
    return "reports-registers-empty";
  }
  if (id === "receivables" || id === "payables") {
    return "reports-outstandings-empty";
  }
  return "reports-empty";
}
import { InfoBanner } from "@/components/patterns/info-banner";
import { FilterBar } from "@/components/patterns/filter-bar";
import { AccountGroupCombobox } from "@/components/patterns/account-group-combobox";
import { SceneHeader } from "@/components/shell/scene-header";
import { CoaSummaryStrip } from "@/modules/accounts/coa-summary-strip";
import { CoaTreeTable } from "@/modules/accounts/coa-tree-table";
import type { CoaRootBucket } from "@coridawn/services/reports/coa-tree";
import { LedgerReportView } from "./ledger-report-view";
import type { PeriodSelection } from "@/lib/dashboard-data";
import type {
  Letterhead,
  ReportCell,
  ReportGrid,
  ReportModel,
  ReportPage,
} from "@/lib/report-data";
import { formatDate } from "@coridawn/i18n";

const PERIOD_LABELS = {
  this_month: "This month",
  last_30_days: "Last 30 days",
  this_quarter: "This financial quarter",
  this_fy: "This financial year",
  custom: "Custom range",
} as const;

const DASH = "–";

/** CSV keeps the exact decimal behind a cell, never its grouping. */
function cellValue(cell: ReportCell): string {
  const raw = cell.value ?? cell.text;
  if (raw === DASH) return "";
  const safe = cell.value === undefined ? sanitizeCsvCell(raw) : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function buildCsv(model: ReportModel): string {
  const lines: string[] = [
    `${model.name},From ${model.period.from},To ${model.period.to}`,
    "",
  ];
  for (const grid of model.grids) {
    if (grid.rows.length === 0) continue;
    lines.push(cellValue({ text: grid.caption }));
    lines.push(
      grid.columns
        .map((column) => cellValue({ text: column.header }))
        .join(","),
    );
    for (const row of grid.rows) {
      const prefix = row.group ? [cellValue({ text: row.group })] : [];
      lines.push([...prefix, ...row.cells.map(cellValue)].join(","));
    }
    if (grid.footer) lines.push(grid.footer.map(cellValue).join(","));
    lines.push("");
  }
  return lines.join("\n");
}

function buildSpreadsheetXml(model: ReportModel): string {
  const esc = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const rows: string[] = [
    `<Row><Cell><Data ss:Type="String">${esc(model.name)}</Data></Cell><Cell><Data ss:Type="String">${esc(model.period.from)} to ${esc(model.period.to)}</Data></Cell></Row>`,
  ];
  for (const grid of model.grids) {
    if (grid.rows.length === 0) continue;
    rows.push(
      `<Row><Cell><Data ss:Type="String">${esc(grid.caption)}</Data></Cell></Row>`,
    );
    rows.push(
      `<Row>${grid.columns
        .map(
          (c) => `<Cell><Data ss:Type="String">${esc(c.header)}</Data></Cell>`,
        )
        .join("")}</Row>`,
    );
    for (const row of grid.rows) {
      const cellsXml = row.cells
        .map((c) => {
          const val = c.value ?? c.text;
          const isNum =
            c.value !== undefined && /^-?\d+(\.\d+)?$/.test(c.value);
          return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${esc(val === DASH ? "" : val)}</Data></Cell>`;
        })
        .join("");
      rows.push(`<Row>${cellsXml}</Row>`);
    }
  }
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>${rows.join("")}</Table></Worksheet></Workbook>`;
}

function downloadExcel(model: ReportModel) {
  const blob = new Blob([buildSpreadsheetXml(model)], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${model.csvName}.xls`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function download(model: ReportModel) {
  const blob = new Blob([buildCsv(model)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${model.csvName}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ExportMenu({ model }: { model: ReportModel }) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button size="sm" variant="secondary">
            Export
          </Button>
        }
      />
      <MenuPopup align="end" className="w-56">
        <MenuItem onClick={() => download(model)}>
          <DownloadIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
          Download CSV
        </MenuItem>
        <MenuItem onClick={() => downloadExcel(model)}>
          <DownloadIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
          Download Excel (.xls)
        </MenuItem>
        <MenuItem onClick={() => window.print()}>
          <FileTextIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
          Print or save as PDF
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function LetterheadBlock({
  letterhead,
  model,
}: {
  letterhead: Letterhead | null;
  model: ReportModel;
}) {
  if (!letterhead) return null;
  return (
    <header className="hidden items-center gap-3 border-b pb-3 print:flex">
      {letterhead.logoSrc && (
        <Avatar className="size-8 rounded border">
          <AvatarImage alt="" src={letterhead.logoSrc} />
        </Avatar>
      )}
      <div>
        <p className="font-semibold">{letterhead.name}</p>
        {letterhead.address && (
          <p className="text-muted-foreground text-xs">{letterhead.address}</p>
        )}
        {letterhead.gstin && (
          <p className="text-muted-foreground text-xs">
            GSTIN {letterhead.gstin}
          </p>
        )}
      </div>
      <div className="ms-auto text-end">
        <p className="font-semibold">{model.name}</p>
        <p className="text-muted-foreground text-xs">
          {formatDate(model.period.from)} to {formatDate(model.period.to)}
        </p>
      </div>
    </header>
  );
}

function cellClass(
  columns: ReportGrid["columns"],
  index: number,
  cell: ReportCell,
): string {
  return [
    columns[index]?.numeric ? "text-right tabular-nums" : undefined,
    cell.muted ? "text-muted-foreground" : undefined,
    cell.strong ? "font-medium" : undefined,
  ]
    .filter(Boolean)
    .join(" ");
}

type ReportDataRow = ReportGrid["rows"][number];

function ReportDataGrid({
  grid,
  rows,
  sorts,
  onToggleSort,
}: {
  grid: ReportGrid;
  rows: ReportDataRow[];
  footer?: ReportCell[];
  sorts: SortSpec[];
  onToggleSort: (colIdx: number, shiftKey: boolean) => void;
}) {
  const columns = useMemo<DataGridColumnDef<ReportDataRow>[]>(
    () =>
      grid.columns.map((column, colIdx) => ({
        id: String(colIdx),
        accessorFn: (row) =>
          row.cells[colIdx]?.value ?? row.cells[colIdx]?.text ?? "",
        label: column.header,
        pin: colIdx === 0 ? "left" : undefined,
        aggregate: column.numeric ? "sum" : undefined,
        header: () => {
          const sortEntry = sorts.find(
            (sort) => sort.columnId === String(colIdx),
          );
          return (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              className={column.numeric ? "justify-end" : "justify-start"}
              onClick={(event) => onToggleSort(colIdx, event.shiftKey)}
            >
              <span>{column.header}</span>
              <span className="print:hidden">
                {sortEntry?.direction === "asc" ? (
                  <ArrowUpIcon className="size-3 text-foreground" />
                ) : sortEntry?.direction === "desc" ? (
                  <ArrowDownIcon className="size-3 text-foreground" />
                ) : (
                  <ArrowUpDownIcon className="size-3 opacity-35" />
                )}
              </span>
            </Button>
          );
        },
        cell: ({ row }) => {
          const cell = row.original.cells[colIdx];
          if (!cell) return null;
          const inner = (
            <span className={cellClass(grid.columns, colIdx, cell)}>
              {cell.href ? (
                <Link
                  className="hover:underline"
                  href={cell.href}
                  onClick={(e) => e.stopPropagation()}
                >
                  {cell.text}
                </Link>
              ) : (
                cell.text
              )}
              {cell.meta ? (
                <span className="block text-xs font-normal text-muted-foreground tabular-nums">
                  {cell.meta}
                </span>
              ) : null}
            </span>
          );
          if (cell.tooltip) {
            return (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span className="inline-block cursor-help underline decoration-dotted decoration-muted-foreground/60 underline-offset-4" />
                  }
                >
                  {inner}
                </TooltipTrigger>
                <TooltipPopup>{cell.tooltip}</TooltipPopup>
              </Tooltip>
            );
          }
          return inner;
        },
        enableSorting: false,
        meta: {
          headerTitle: column.header,
          dataType: column.numeric ? "currency" : "text",
          rightAlign: column.numeric,
          tabularNums: column.numeric,
          aggregate: column.numeric ? "sum" : undefined,
          headerClassName: column.numeric
            ? "text-right tabular-nums"
            : undefined,
          cellClassName: column.numeric ? "text-right tabular-nums" : undefined,
        },
      })),
    [grid.columns, onToggleSort, sorts],
  );

  return (
    <DataGrid
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      density="comfortable"
      pageSizeOptions={[50, 100, 200]}
      initialPagination={{ pageIndex: 0, pageSize: 50 }}
      emptyContent="No rows in this report section."
      features={{
        sorting: false,
        columnResizing: true,
        columnPinning: true,
        columnVisibility: true,
        grouping: true,
        footerAggregates: true,
        export: true,
        fullscreen: true,
        virtualize: "auto",
        pagination: true,
        globalSearch: true,
        columnFilters: true,
        filterBuilder: true,
      }}
    />
  );
}

function GridTable({ grid }: { grid: ReportGrid }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [rowStatusFilter, setRowStatusFilter] = useState<
    "all" | "overdue" | "non_zero"
  >("all");
  const [sorts, setSorts] = useState<SortSpec[]>([]);

  const availableGroups = useMemo(() => {
    const seen = new Set<string>();
    for (const r of grid.rows) {
      if (r.group) seen.add(r.group);
    }
    return Array.from(seen);
  }, [grid.rows]);

  const hasOverdueColumn = useMemo(
    () =>
      grid.columns.some((c) => {
        const h = c.header.toLowerCase();
        return h.includes("overdue") || h.includes("due");
      }),
    [grid.columns],
  );

  const filteredAndSortedRows = useMemo(() => {
    let result = grid.rows;
    if (groupFilter) {
      result = result.filter((row) => (row.group ?? "") === groupFilter);
    }
    if (rowStatusFilter === "overdue") {
      result = result.filter((row) =>
        row.cells.some((c) => c.text.toLowerCase().includes("overdue")),
      );
    } else if (rowStatusFilter === "non_zero") {
      result = result.filter((row) =>
        row.cells.some(
          (c) =>
            c.value !== undefined && c.value !== "" && Number(c.value) !== 0,
        ),
      );
    }
    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (row) =>
          (row.group ?? "").toLowerCase().includes(q) ||
          row.cells.some((c) => c.text.toLowerCase().includes(q)),
      );
    }
    if (sorts.length > 0) {
      result = sortRowsMulti(result, sorts, (colId) => {
        const colIdx = Number(colId);
        const col = grid.columns[colIdx];
        if (!col) return null;
        return {
          accessor: (r) =>
            r.cells[colIdx]?.value ?? r.cells[colIdx]?.text ?? "",
          type: col.numeric ? "money" : "text",
        };
      });
    }
    return result;
  }, [grid.rows, grid.columns, groupFilter, rowStatusFilter, search, sorts]);

  const groups = useMemo(() => {
    if (!filteredAndSortedRows.some((row) => row.group)) return null;
    const seen: string[] = [];
    for (const row of filteredAndSortedRows) {
      const name = row.group ?? "";
      if (!seen.includes(name)) seen.push(name);
    }
    return seen;
  }, [filteredAndSortedRows]);

  if (grid.rows.length === 0 && !grid.footer) return null;
  const allClosed = groups?.every((name) => closed[name] === true) ?? false;
  const displayRows = groups
    ? groups.flatMap((name) =>
        closed[name]
          ? []
          : filteredAndSortedRows.filter((row) => (row.group ?? "") === name),
      )
    : filteredAndSortedRows;

  const toggleSort = (colIdx: number, shiftKey: boolean) => {
    const colId = String(colIdx);
    const existing = sorts.find((s) => s.columnId === colId);
    if (shiftKey) {
      if (!existing)
        setSorts([...sorts, { columnId: colId, direction: "asc" }]);
      else if (existing.direction === "asc")
        setSorts(
          sorts.map((s) =>
            s.columnId === colId ? { ...s, direction: "desc" } : s,
          ),
        );
      else setSorts(sorts.filter((s) => s.columnId !== colId));
    } else {
      if (!existing) setSorts([{ columnId: colId, direction: "asc" }]);
      else if (existing.direction === "asc")
        setSorts([{ columnId: colId, direction: "desc" }]);
      else setSorts([]);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium text-sm">{grid.caption}</h2>
          {grid.note && (
            <p className="text-muted-foreground text-xs">{grid.note}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {grid.rows.length > 0 && (
            <>
              <div className="relative w-52">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter rows..."
                  aria-label={`Filter ${grid.caption}`}
                  className="pl-8"
                />
              </div>
              {availableGroups.length > 1 && (
                <Select
                  items={[
                    { value: "", label: "All groups" },
                    ...availableGroups.map((g) => ({ value: g, label: g })),
                  ]}
                  value={groupFilter}
                  onValueChange={(v) => setGroupFilter(v ?? "")}
                >
                  <SelectTrigger
                    aria-label={`Filter ${grid.caption} by group`}
                    className="w-44"
                    size="sm"
                  >
                    <SelectValue placeholder="All groups" />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="">All groups</SelectItem>
                    {availableGroups.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              )}
              <Select
                items={[
                  { value: "all", label: "All rows" },
                  ...(hasOverdueColumn
                    ? [{ value: "overdue", label: "Overdue only" }]
                    : []),
                  { value: "non_zero", label: "Non-zero only" },
                ]}
                value={rowStatusFilter}
                onValueChange={(v) =>
                  setRowStatusFilter(
                    (v as "all" | "overdue" | "non_zero") ?? "all",
                  )
                }
              >
                <SelectTrigger
                  aria-label={`Filter ${grid.caption} status`}
                  className="w-36"
                  size="sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">All rows</SelectItem>
                  {hasOverdueColumn && (
                    <SelectItem value="overdue">Overdue only</SelectItem>
                  )}
                  <SelectItem value="non_zero">Non-zero only</SelectItem>
                </SelectPopup>
              </Select>
            </>
          )}
          {groups && (
            <Button
              type="button"
              onClick={() =>
                setClosed(
                  allClosed
                    ? {}
                    : Object.fromEntries(groups.map((name) => [name, true])),
                )
              }
              size="sm"
              variant="tertiary"
            >
              {allClosed ? "Expand all" : "Collapse all"}
            </Button>
          )}
        </div>
      </div>
      {groups && (
        <div className="flex flex-wrap gap-1 print:hidden">
          {groups.map((name) => {
            const rows = filteredAndSortedRows.filter(
              (row) => (row.group ?? "") === name,
            );
            const isClosed = closed[name] === true;
            return (
              <Button
                key={name}
                type="button"
                aria-expanded={!isClosed}
                onClick={() =>
                  setClosed((current) => ({
                    ...current,
                    [name]: !isClosed,
                  }))
                }
                size="sm"
                variant="tertiary"
              >
                {isClosed ? (
                  <ChevronRightIcon aria-hidden="true" />
                ) : (
                  <ChevronDownIcon aria-hidden="true" />
                )}
                {name}
                <span className="text-muted-foreground">{rows.length}</span>
              </Button>
            );
          })}
        </div>
      )}
      <ReportDataGrid
        grid={grid}
        rows={displayRows}
        footer={grid.footer}
        sorts={sorts}
        onToggleSort={toggleSort}
      />
    </div>
  );
}

const GROUP_FILTERABLE_REPORTS = new Set([
  "ledger",
  "trial-balance",
  "profit-loss",
  "balance-sheet",
  "receivables",
  "payables",
]);

export function ReportView({
  page,
  selection,
}: {
  page: ReportPage;
  selection: PeriodSelection;
}) {
  const {
    model,
    ledgers,
    selectedLedgerId,
    accountGroups,
    selectedGroupId,
    includeSubgroups,
    letterhead,
  } = page;
  const router = useRouter();
  const pathname = usePathname();
  const [coaNature, setCoaNature] = useState<"all" | CoaRootBucket>("all");
  const canFilterByGroup =
    GROUP_FILTERABLE_REPORTS.has(model.id) && accountGroups.length > 0;

  const push = (
    next: Partial<
      PeriodSelection & {
        view: "accounting" | "simple";
        account: string;
        groupId: string | null;
        subgroups: boolean;
        alloc: "pre" | "post";
        costCentreId: string | null;
        profitCentreId: string | null;
        costCategoryId: string | null;
        excluded: boolean;
        unitMode: "base" | "pack";
      }
    >,
  ) => {
    const merged = {
      key: selection.key,
      compare: selection.compare,
      custom: selection.custom,
      view: model.accountingView
        ? ("accounting" as const)
        : ("simple" as const),
      account: selectedLedgerId ?? "",
      groupId: selectedGroupId,
      subgroups: includeSubgroups,
      alloc:
        model.allocationMode === "pre_allocation"
          ? ("pre" as const)
          : ("post" as const),
      costCentreId: model.costCentreId ?? null,
      profitCentreId: model.profitCentreId ?? null,
      costCategoryId: page.selectedCostCategoryId ?? null,
      excluded: Boolean(model.includeExcludedGodowns),
      unitMode: model.stockUnitMode ?? ("base" as const),
      ...next,
    };
    const params = new URLSearchParams({
      period: merged.key,
      compare: merged.compare ? "1" : "0",
    });
    if (merged.key === "custom" && merged.custom) {
      params.set("from", merged.custom.from);
      params.set("to", merged.custom.to);
    }
    if (merged.view === "simple") params.set("view", "simple");
    if (model.id === "ledger" && merged.account) {
      params.set("account", merged.account);
    }
    if (merged.groupId) {
      params.set("groupId", merged.groupId);
      if (!merged.subgroups) params.set("subgroups", "0");
    }
    if (model.hasAllocationToggle) {
      params.set("alloc", merged.alloc);
    }
    if (merged.costCentreId) {
      params.set("costCentreId", merged.costCentreId);
    }
    if (merged.profitCentreId) {
      params.set("profitCentreId", merged.profitCentreId);
    }
    if (merged.costCategoryId) {
      params.set("costCategoryId", merged.costCategoryId);
    }
    if (model.hasGodownExclusionToggle && merged.excluded) {
      params.set("excluded", "1");
    }
    if (model.hasStockUnitToggle && merged.unitMode === "pack") {
      params.set("unitMode", "pack");
    }
    router.replace(`${pathname}?${params.toString()}`);
  };

  const range = `${formatDate(model.period.from)} to ${formatDate(model.period.to)}`;
  const isWideReport =
    model.id === "trial-balance" ||
    model.id === "stock-summary" ||
    model.grids.some((g) => g.columns.length >= 6);

  return (
    <main
      data-print-root
      data-print-paper={isWideReport ? "a4-landscape" : "a4-portrait"}
      className="flex flex-col gap-4 p-6 print:max-w-none print:p-0"
    >
      <SceneHeader
        variant="analytics"
        actions={
          <div className="flex items-center gap-1.5 print:hidden">
            <Button
              size="md"
              variant="secondary"
              render={
                <Link
                  href={`/assistant?q=${encodeURIComponent(`Explain the ${model.name} for ${range}`)}`}
                />
              }
              className="gap-1.5"
            >
              <SparklesIcon aria-hidden="true" className="size-4" />
              Ask Assistant
            </Button>
            <ExportMenu model={model} />
          </div>
        }
        description={range}
        icon={
          <BarChart3Icon aria-hidden="true" className="size-4 text-chart-1" />
        }
        title={model.name}
      />
      <LetterheadBlock letterhead={letterhead} model={model} />

      <div className="print:hidden">
        <FilterBar
          end={
            <>
              {model.hasStockUnitToggle && (
                <div
                  role="group"
                  aria-label="Display stock in"
                  className="inline-flex items-center gap-0.5 rounded-md bg-surface-secondary p-0.5"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      model.stockUnitMode !== "pack" ? "secondary" : "tertiary"
                    }
                    aria-pressed={model.stockUnitMode !== "pack"}
                    onClick={() => push({ unitMode: "base" })}
                  >
                    Base unit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      model.stockUnitMode === "pack" ? "secondary" : "tertiary"
                    }
                    aria-pressed={model.stockUnitMode === "pack"}
                    onClick={() => push({ unitMode: "pack" })}
                  >
                    Pack breakdown
                  </Button>
                </div>
              )}
              {model.hasAccountingView && (
                <div className="flex items-center gap-2">
                  <Switch
                    aria-label="Accounting view"
                    checked={model.accountingView}
                    onCheckedChange={(value) =>
                      push({ view: value ? "accounting" : "simple" })
                    }
                  />
                  <Label className="text-muted-foreground text-xs">
                    Accounting view
                  </Label>
                </div>
              )}
              {model.hasGodownExclusionToggle && (
                <div className="flex items-center gap-2">
                  <Switch
                    aria-label="Include excluded or quarantine godowns"
                    checked={Boolean(model.includeExcludedGodowns)}
                    onCheckedChange={(value) =>
                      push({ excluded: Boolean(value) })
                    }
                  />
                  <Label className="text-muted-foreground text-xs">
                    Include quarantine / third-party
                  </Label>
                </div>
              )}
              {model.hasAllocationToggle && (
                <div className="flex items-center gap-2">
                  <Switch
                    aria-label="Include overhead allocations"
                    checked={model.allocationMode !== "pre_allocation"}
                    onCheckedChange={(value) =>
                      push({ alloc: value ? "post" : "pre" })
                    }
                  />
                  <Label className="text-muted-foreground text-xs">
                    Post-allocation
                  </Label>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Switch
                  aria-label="Compare to previous period"
                  checked={selection.compare}
                  onCheckedChange={(compare) => push({ compare })}
                />
                <Label className="text-muted-foreground text-xs">
                  Compare to previous period
                </Label>
              </div>
            </>
          }
          start={
            <>
              <Select
                onValueChange={(key) => {
                  if (key) push({ key: key as PeriodSelection["key"] });
                }}
                value={selection.key}
              >
                <SelectTrigger aria-label="Period" className="w-48" size="sm">
                  <SelectValue>{PERIOD_LABELS[selection.key]}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {Object.entries(PERIOD_LABELS).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span
                data-testid="report-resolved-range"
                className="text-xs text-muted-foreground tabular-nums"
              >
                {range}
              </span>
              {selection.key === "custom" && (
                <div className="flex items-center gap-2">
                  <DateField
                    className="w-40"
                    onChange={(val) =>
                      push({
                        custom: {
                          from: val,
                          to: selection.custom?.to ?? model.period.to,
                        },
                      })
                    }
                    value={selection.custom?.from ?? model.period.from}
                  />
                  <DateField
                    className="w-40"
                    onChange={(val) =>
                      push({
                        custom: {
                          from: selection.custom?.from ?? model.period.from,
                          to: val,
                        },
                      })
                    }
                    value={selection.custom?.to ?? model.period.to}
                  />
                </div>
              )}
              {canFilterByGroup && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-44">
                    <AccountGroupCombobox
                      groups={accountGroups}
                      value={selectedGroupId ?? ""}
                      allowAllOption
                      allOptionLabel="All groups"
                      allowCreateGroup={false}
                      ariaLabel="Filter report by account group"
                      onValueChange={(id) => push({ groupId: id || null })}
                    />
                  </div>
                  {selectedGroupId && (
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                      <Switch
                        aria-label="Include sub-groups"
                        checked={includeSubgroups}
                        onCheckedChange={(checked) =>
                          push({ subgroups: Boolean(checked) })
                        }
                      />
                      <span>Include sub-groups</span>
                    </label>
                  )}
                </div>
              )}
              {page.costCentres && page.costCentres.length > 0 && (
                <Select
                  onValueChange={(val) =>
                    push({ costCentreId: val === "__all__" ? null : val })
                  }
                  value={model.costCentreId ?? "__all__"}
                >
                  <SelectTrigger
                    aria-label="Filter by cost centre"
                    className="w-48"
                    size="sm"
                  >
                    <SelectValue>
                      {model.costCentreId
                        ? (page.costCentres.find(
                            (c) => c.id === model.costCentreId,
                          )?.name ?? "Cost centre")
                        : "All cost centres"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="__all__">All cost centres</SelectItem>
                    {page.costCentres.map((cc) => (
                      <SelectItem key={cc.id} value={cc.id}>
                        {cc.name} ({cc.code})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              )}
              {page.profitCentres && page.profitCentres.length > 0 && (
                <Select
                  onValueChange={(val) =>
                    push({ profitCentreId: val === "__all__" ? null : val })
                  }
                  value={model.profitCentreId ?? "__all__"}
                >
                  <SelectTrigger
                    aria-label="Filter by profit centre"
                    className="w-48"
                    size="sm"
                  >
                    <SelectValue>
                      {model.profitCentreId
                        ? (page.profitCentres.find(
                            (p) => p.id === model.profitCentreId,
                          )?.name ?? "Profit centre")
                        : "All profit centres"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="__all__">All profit centres</SelectItem>
                    {page.profitCentres.map((pc) => (
                      <SelectItem key={pc.id} value={pc.id}>
                        {pc.name} ({pc.code})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              )}
              {model.id === "ledger" &&
                !page.ledgerReport &&
                ledgers.length > 0 && (
                  <Select
                    onValueChange={(account) => {
                      if (account) push({ account });
                    }}
                    value={selectedLedgerId ?? undefined}
                  >
                    <SelectTrigger
                      aria-label="Account"
                      className="w-56"
                      size="sm"
                    >
                      <SelectValue>
                        {
                          ledgers.find(
                            (ledger) => ledger.id === selectedLedgerId,
                          )?.name
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {ledgers.map((ledger) => (
                        <SelectItem key={ledger.id} value={ledger.id}>
                          {ledger.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                )}
            </>
          }
        />
      </div>

      {model.notice && <InfoBanner>{model.notice}</InfoBanner>}

      {model.pending ? (
        <EmptyScene
          illustration={illustrationForReport(model.id)}
          description={model.pending}
          icon={BarChart3Icon}
          title={`${model.name} is not built yet`}
        />
      ) : model.id === "ledger" ? (
        <LedgerReportView
          page={page}
          selection={selection}
          onNavigate={(next) => push(next)}
        />
      ) : model.id === "chart-of-accounts" ? (
        <div className="flex flex-col gap-4">
          <CoaSummaryStrip
            groups={accountGroups}
            trialBalanceRows={page.trialBalanceRows}
            activeNature={coaNature}
            onSelectNature={setCoaNature}
          />
          <CoaTreeTable
            groups={accountGroups}
            trialBalanceRows={page.trialBalanceRows}
            activeNature={coaNature}
            onSelectNature={setCoaNature}
            showPeriodColumns
          />
        </div>
      ) : model.empty ? (
        <EmptyScene
          illustration={illustrationForReport(model.id)}
          description={`Nothing was posted between ${range}. Change the period, or record an entry.`}
          icon={BarChart3Icon}
          title="No figures for this period"
          action="Add an entry"
          actionHref="/vouchers/new"
        />
      ) : (
        <div className="flex flex-col gap-4">
          {model.stats.length > 0 && (
            <div data-print-keep>
              <StatStrip
                aria-label={`${model.name} summary`}
                columns={
                  model.stats.length <= 2
                    ? 2
                    : model.stats.length === 3
                      ? 3
                      : model.stats.length === 5
                        ? 5
                        : 4
                }
                items={model.stats.map((stat) => ({
                  id: stat.label,
                  label: stat.label,
                  dottedLabel: true,
                  value: stat.value,
                }))}
              />
            </div>
          )}
          {model.grids.map((grid) => (
            <GridTable key={grid.caption} grid={grid} />
          ))}
        </div>
      )}
    </main>
  );
}
