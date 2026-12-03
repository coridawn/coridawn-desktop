"use client";
"use no memo";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import type {
  ComplianceCalendarItem,
  GstSettings,
  GstSummary,
  InvoiceRow,
  Msme43BhSummary,
  TaxRateRecord,
} from "@indisoftpro/services/gst";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import {
  CalendarIcon,
  ChevronDownIcon,
  DownloadIcon,
  PrinterIcon,
  SettingsIcon,
  TaxesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@indisoftpro/ui/components/ui/menu";
import { useCompanyHref } from "@/lib/company-urls";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Stepper } from "@indisoftpro/ui/components/ui/stepper";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { SceneHeader } from "@/components/shell/scene-header";
import { TallyXmlDownloadButton } from "@/modules/gst/tally-xml-button";
import { ComplianceScreen } from "@/modules/gst/compliance-screen";
import { InvoiceQueue } from "@/modules/gst/invoice-queue";
import { RatesScreen } from "@/modules/gst/rates-screen";
import { SettingsScreen } from "@/modules/gst/settings-screen";

type Gstr2bRunRow = {
  id: string;
  return_period: string;
  file_name: string | null;
  total_records: number;
  matched_count: number;
  mismatch_count: number;
  missing_in_books_count: number;
  missing_in_2b_count: number;
  eligible_itc: string;
  at_risk_itc: string;
  created_at: string;
};

type GstRateSummaryRow = {
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
};

type HsnSummaryRow = GstRateSummaryRow & {
  hsnSac: string;
};

type TabKey = "summary" | "sales" | "itc" | "hsn" | "einvoice" | "settings";

function sumField(rows: Array<Record<string, string>>, key: string): Decimal {
  return rows.reduce(
    (acc, row) => acc.plus(new Decimal(row[key] ?? "0")),
    new Decimal(0),
  );
}

function sumAllTaxes(rows: GstRateSummaryRow[]): Decimal {
  return rows.reduce(
    (acc, row) =>
      acc
        .plus(row.cgst || "0")
        .plus(row.sgst || "0")
        .plus(row.igst || "0")
        .plus(row.cess || "0"),
    new Decimal(0),
  );
}

function exportHref(
  kind: "csv" | "xls" | "json",
  section: string,
  from: string,
  to: string,
) {
  return `/gst/export?${new URLSearchParams({ kind, section, from, to }).toString()}`;
}

function presetDates(
  preset: "this_month" | "last_month" | "this_quarter" | "this_fy",
  referenceDate: string,
): { from: string; to: string } {
  const [yStr, mStr] = referenceDate.slice(0, 7).split("-");
  const year = Number(yStr || "2026");
  const month = Number(mStr || "4");

  if (preset === "last_month") {
    const first = new Date(Date.UTC(year, month - 2, 1));
    const last = new Date(Date.UTC(year, month - 1, 0));
    return {
      from: first.toISOString().slice(0, 10),
      to: last.toISOString().slice(0, 10),
    };
  }
  if (preset === "this_quarter") {
    // Indian FY quarters: Apr-Jun (4..6), Jul-Sep (7..9), Oct-Dec (10..12), Jan-Mar (1..3)
    const qStartMonth =
      month >= 4 && month <= 6
        ? 4
        : month >= 7 && month <= 9
          ? 7
          : month >= 10 && month <= 12
            ? 10
            : 1;
    const first = new Date(Date.UTC(year, qStartMonth - 1, 1));
    const last = new Date(Date.UTC(year, qStartMonth + 2, 0));
    return {
      from: first.toISOString().slice(0, 10),
      to: last.toISOString().slice(0, 10),
    };
  }
  if (preset === "this_fy") {
    const fyStartYear = month >= 4 ? year : year - 1;
    return {
      from: `${fyStartYear}-04-01`,
      to: `${fyStartYear + 1}-03-31`,
    };
  }
  const first = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(year, month, 0));
  return {
    from: first.toISOString().slice(0, 10),
    to: last.toISOString().slice(0, 10),
  };
}

function GstRateDataGrid({
  title,
  description,
  rows,
  from,
  to,
  section,
  emptyMessage,
}: {
  title: string;
  description: string;
  rows: GstRateSummaryRow[];
  from: string;
  to: string;
  section: string;
  emptyMessage: string;
}) {
  const columns = useMemo<
    ColumnDef<DataGridFeatures, GstRateSummaryRow, unknown>[]
  >(
    () => [
      {
        id: "rate",
        accessorFn: (r) => r.rate,
        header: "Rate",
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">{row.original.rate}%</span>
        ),
        size: 90,
      },
      {
        id: "taxable",
        accessorFn: (r) => r.taxable,
        header: "Taxable value",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.taxable, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 150,
      },
      {
        id: "cgst",
        accessorFn: (r) => r.cgst,
        header: "CGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.cgst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 130,
      },
      {
        id: "sgst",
        accessorFn: (r) => r.sgst,
        header: "SGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.sgst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 130,
      },
      {
        id: "igst",
        accessorFn: (r) => r.igst,
        header: "IGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.igst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 130,
      },
      {
        id: "cess",
        accessorFn: (r) => r.cess,
        header: "Cess",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.cess, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 110,
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (r) => `${section}-${r.rate}`,
    manualPagination: true,
    rowCount: rows.length,
  });

  const totals = useMemo(
    () => ({
      taxable: sumField(rows, "taxable").toFixed(2),
      cgst: sumField(rows, "cgst").toFixed(2),
      sgst: sumField(rows, "sgst").toFixed(2),
      igst: sumField(rows, "igst").toFixed(2),
      cess: sumField(rows, "cess").toFixed(2),
    }),
    [rows],
  );

  return (
    <FramePanel className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {rows.length > 0 && (
          <div className="flex items-center gap-1">
            <Button
              variant="tertiary"
              size="sm"
              render={<a href={exportHref("csv", section, from, to)} />}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              CSV
            </Button>
            <Button
              variant="tertiary"
              size="sm"
              render={<a href={exportHref("xls", section, from, to)} />}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              Excel
            </Button>
          </div>
        )}
      </div>
      <DataGrid
        table={table}
        recordCount={rows.length}
        emptyMessage={emptyMessage}
        tableLayout={{ rowBorder: true, dense: true }}
      >
        <DataGridContainer border={false}>
          <DataGridScrollArea>
            <DataGridTable
              footerContent={
                rows.length > 0 ? (
                  <DataGridTableFootRow>
                    <DataGridTableFootRowCell className="font-semibold text-xs">
                      Total
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.taxable, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.cgst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.sgst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.igst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.cess, { symbol: false })}
                    </DataGridTableFootRowCell>
                  </DataGridTableFootRow>
                ) : undefined
              }
            />
          </DataGridScrollArea>
        </DataGridContainer>
      </DataGrid>
    </FramePanel>
  );
}

function HsnSummaryDataGrid({
  rows,
  from,
  to,
}: {
  rows: HsnSummaryRow[];
  from: string;
  to: string;
}) {
  const columns = useMemo<
    ColumnDef<DataGridFeatures, HsnSummaryRow, unknown>[]
  >(
    () => [
      {
        id: "hsnSac",
        accessorFn: (r) => r.hsnSac,
        header: "HSN / SAC",
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">
            {row.original.hsnSac}
          </span>
        ),
        size: 130,
      },
      {
        id: "rate",
        accessorFn: (r) => r.rate,
        header: "Rate",
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.rate}%</span>
        ),
        size: 90,
      },
      {
        id: "taxable",
        accessorFn: (r) => r.taxable,
        header: "Taxable value",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.taxable, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 150,
      },
      {
        id: "cgst",
        accessorFn: (r) => r.cgst,
        header: "CGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.cgst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 120,
      },
      {
        id: "sgst",
        accessorFn: (r) => r.sgst,
        header: "SGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.sgst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 120,
      },
      {
        id: "igst",
        accessorFn: (r) => r.igst,
        header: "IGST",
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatINR(row.original.igst, { symbol: false })}
          </span>
        ),
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 120,
      },
      {
        id: "totalTax",
        accessorFn: (r) =>
          new Decimal(r.cgst || "0")
            .plus(r.sgst || "0")
            .plus(r.igst || "0")
            .plus(r.cess || "0")
            .toFixed(2),
        header: "Total tax",
        cell: ({ row }) => {
          const t = new Decimal(row.original.cgst || "0")
            .plus(row.original.sgst || "0")
            .plus(row.original.igst || "0")
            .plus(row.original.cess || "0")
            .toFixed(2);
          return (
            <span className="tabular-nums font-medium">
              {formatINR(t, { symbol: false })}
            </span>
          );
        },
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        size: 140,
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (r) => `${r.hsnSac}-${r.rate}`,
    manualPagination: true,
    rowCount: rows.length,
  });

  const totals = useMemo(() => {
    const taxable = sumField(rows, "taxable");
    const cgst = sumField(rows, "cgst");
    const sgst = sumField(rows, "sgst");
    const igst = sumField(rows, "igst");
    const cess = sumField(rows, "cess");
    return {
      taxable: taxable.toFixed(2),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      totalTax: cgst.plus(sgst).plus(igst).plus(cess).toFixed(2),
    };
  }, [rows]);

  return (
    <FramePanel className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            HSN / SAC summary
          </h3>
          <p className="text-xs text-muted-foreground">
            Outward supplies grouped by HSN / SAC code and tax rate.
          </p>
        </div>
        {rows.length > 0 && (
          <div className="flex items-center gap-1">
            <Button
              variant="tertiary"
              size="sm"
              render={<a href={exportHref("csv", "hsn", from, to)} />}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              CSV
            </Button>
            <Button
              variant="tertiary"
              size="sm"
              render={<a href={exportHref("xls", "hsn", from, to)} />}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              Excel
            </Button>
          </div>
        )}
      </div>
      <DataGrid
        table={table}
        recordCount={rows.length}
        emptyMessage="No HSN / SAC outward supplies recorded in this period."
        tableLayout={{ rowBorder: true, dense: true }}
      >
        <DataGridContainer border={false}>
          <DataGridScrollArea>
            <DataGridTable
              footerContent={
                rows.length > 0 ? (
                  <DataGridTableFootRow>
                    <DataGridTableFootRowCell className="font-semibold text-xs">
                      Total ({rows.length} groups)
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell />
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.taxable, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.cgst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.sgst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.igst, { symbol: false })}
                    </DataGridTableFootRowCell>
                    <DataGridTableFootRowCell className="text-right tabular-nums font-semibold text-xs">
                      {formatINR(totals.totalTax, { symbol: false })}
                    </DataGridTableFootRowCell>
                  </DataGridTableFootRow>
                ) : undefined
              }
            />
          </DataGridScrollArea>
        </DataGridContainer>
      </DataGrid>
    </FramePanel>
  );
}

export function GstWorkspace({
  from,
  to,
  today,
  summary,
  rates,
  settings,
  invoices,
  msme,
  calendar,
  runs,
  canWrite,
  gspConnected,
  irpConfigured,
}: {
  from: string;
  to: string;
  today: string;
  summary: GstSummary;
  rates: TaxRateRecord[];
  settings: GstSettings;
  invoices: InvoiceRow[];
  msme: Msme43BhSummary;
  calendar: { year: number; month: number; items: ComplianceCalendarItem[] };
  runs: Gstr2bRunRow[];
  canWrite: boolean;
  gspConnected: boolean;
  irpConfigured: boolean;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [activeTab, setActiveTab] = useState<TabKey>("summary");
  const [preset, setPreset] = useState<
    "this_month" | "last_month" | "this_quarter" | "this_fy" | "custom"
  >("custom");
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);

  const outputTax = useMemo(
    () => sumAllTaxes(summary.outward).minus(sumAllTaxes(summary.creditNotes)),
    [summary.outward, summary.creditNotes],
  );
  const inputCredit = useMemo(
    () => sumAllTaxes(summary.inward).minus(sumAllTaxes(summary.debitNotes)),
    [summary.inward, summary.debitNotes],
  );
  const latestRun = runs[0] ?? null;
  const itcMismatch = useMemo(
    () => new Decimal(latestRun?.at_risk_itc ?? "0"),
    [latestRun],
  );

  const returnPeriodGstr1 = useMemo(
    () =>
      calendar.items.find(
        (i) =>
          i.id.toLowerCase().includes("gstr1") || i.title.includes("GSTR-1"),
      ),
    [calendar.items],
  );
  const returnPeriodGstr3b = useMemo(
    () =>
      calendar.items.find(
        (i) =>
          i.id.toLowerCase().includes("gstr3b") || i.title.includes("GSTR-3B"),
      ),
    [calendar.items],
  );

  const filingStep = useMemo(() => {
    if (latestRun && latestRun.mismatch_count === 0) return 3;
    if (latestRun) return 2;
    if (summary.outward.length > 0 || summary.inward.length > 0) return 1;
    return 0;
  }, [latestRun, summary.outward.length, summary.inward.length]);

  const filingSteps = useMemo(
    () => [
      {
        id: "outward",
        title: "Review Sales (GSTR-1)",
        description: returnPeriodGstr1
          ? `Due ${formatDate(returnPeriodGstr1.dueDate)} · ${summary.b2b.count + summary.b2c.count} supplies`
          : `Due 11th of next month · ${summary.b2b.count + summary.b2c.count} supplies`,
      },
      {
        id: "hsn",
        title: "Verify HSN / SAC",
        description: `${summary.hsn.length} HSN/SAC code groups`,
      },
      {
        id: "itc",
        title: "Match Purchases (GSTR-2B)",
        description: latestRun
          ? `${latestRun.matched_count} matched · ${latestRun.mismatch_count} mismatches`
          : "Upload 2B JSON in ITC tab",
      },
      {
        id: "gstr3b",
        title: "Prepare GSTR-3B Return",
        description: returnPeriodGstr3b
          ? `Due ${formatDate(returnPeriodGstr3b.dueDate)} · Net ${formatINR(summary.net.payable)}`
          : `Due 20th of next month · Net ${formatINR(summary.net.payable)}`,
      },
    ],
    [
      returnPeriodGstr1,
      returnPeriodGstr3b,
      summary.b2b.count,
      summary.b2c.count,
      summary.hsn.length,
      summary.net.payable,
      latestRun,
    ],
  );

  const navigateWindow = (nextFrom: string, nextTo: string) => {
    const qs = new URLSearchParams({ from: nextFrom, to: nextTo }).toString();
    router.push(`/gst?${qs}`);
  };

  const handlePresetChange = (value: string | null) => {
    if (!value) return;
    if (value === "custom") {
      setPreset("custom");
      return;
    }
    const p = value as "this_month" | "last_month" | "this_quarter" | "this_fy";
    setPreset(p);
    const range = presetDates(p, today);
    setCustomFrom(range.from);
    setCustomTo(range.to);
    navigateWindow(range.from, range.to);
  };

  return (
    <main
      data-print-root
      data-print-paper="a4-landscape"
      className="flex flex-col gap-6 px-6 py-4"
    >
      <SceneHeader
        description="Output GST, eligible Input Tax Credit, return preparation and e-invoicing for the selected return period."
        icon={<TaxesIcon aria-hidden="true" className="size-5 text-chart-1" />}
        title="GST"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <TallyXmlDownloadButton fromDate={from} toDate={to} />
            <Menu>
              <MenuTrigger
                render={
                  <Button type="button" variant="secondary" size="md">
                    <span>More tools</span>
                    <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                }
              />
              <MenuPopup align="end" className="w-52">
                <MenuItem
                  onClick={() => {
                    window.location.href = exportHref(
                      "json",
                      "gstr1",
                      from,
                      to,
                    );
                  }}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
                  <span>GSTR-1 JSON</span>
                </MenuItem>
                <MenuItem onClick={() => window.print()}>
                  <PrinterIcon className="size-3.5" aria-hidden="true" />
                  <span>Print summary</span>
                </MenuItem>
                <MenuSeparator />
                <MenuItem onClick={() => router.push(hrefFor("/gst/rates"))}>
                  <span>Tax rates</span>
                </MenuItem>
                <MenuItem onClick={() => router.push(hrefFor("/gst/tds-tcs"))}>
                  <span>TDS &amp; TCS</span>
                </MenuItem>
              </MenuPopup>
            </Menu>
            <Button
              variant="primary"
              size="md"
              render={<a href={exportHref("json", "gstr3b", from, to)} />}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              Export GSTR-3B JSON
            </Button>
          </div>
        }
      />

      {/* Period selector */}
      <FramePanel className="flex flex-wrap items-end justify-between gap-3 p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <Label className="text-xs text-muted-foreground">
              Return period
            </Label>
            <Select value={preset} onValueChange={handlePresetChange}>
              <SelectTrigger
                size="sm"
                className="w-48"
                aria-label="Return period preset"
              >
                <SelectValue>
                  {preset === "this_month"
                    ? "This month"
                    : preset === "last_month"
                      ? "Last month"
                      : preset === "this_quarter"
                        ? "This quarter"
                        : preset === "this_fy"
                          ? "This financial year"
                          : "Custom range"}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="this_quarter">This quarter</SelectItem>
                <SelectItem value="this_fy">This financial year</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="gst-from" className="text-xs text-muted-foreground">
              From
            </Label>
            <DateField
              id="gst-from"
              value={customFrom}
              onChange={(val) => {
                setPreset("custom");
                setCustomFrom(val);
              }}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="gst-to" className="text-xs text-muted-foreground">
              To
            </Label>
            <DateField
              id="gst-to"
              value={customTo}
              onChange={(val) => {
                setPreset("custom");
                setCustomTo(val);
              }}
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigateWindow(customFrom, customTo)}
          >
            Show
          </Button>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          Showing {formatDate(from)} – {formatDate(to)}
        </span>
      </FramePanel>

      {/* Top 4 summary KPI cards */}
      <section
        aria-label="GST period totals"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FramePanel className="p-4 transition-colors hover:bg-surface-hover">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab("sales")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveTab("sales");
              }
            }}
            className="flex w-full cursor-pointer flex-col items-start gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <span className="text-xs font-medium text-muted-foreground">
              Output tax
            </span>
            <span className="text-xl font-semibold tabular-nums text-foreground">
              {formatINR(outputTax.toFixed(2))}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {summary.b2b.count} B2B · {summary.b2c.count} B2C invoices
            </span>
          </div>
        </FramePanel>

        <FramePanel className="p-4 transition-colors hover:bg-surface-hover">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab("itc")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveTab("itc");
              }
            }}
            className="flex w-full cursor-pointer flex-col items-start gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <span className="text-xs font-medium text-muted-foreground">
              Input tax credit
            </span>
            <span className="text-xl font-semibold tabular-nums text-foreground">
              {formatINR(inputCredit.toFixed(2))}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              From {summary.inward.length} purchase rate slabs
            </span>
          </div>
        </FramePanel>

        <FramePanel className="p-4 transition-colors hover:bg-surface-hover">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab("summary")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveTab("summary");
              }
            }}
            className="flex w-full cursor-pointer flex-col items-start gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <span className="text-xs font-medium text-muted-foreground">
              Net payable
            </span>
            <span className="text-xl font-semibold tabular-nums text-foreground">
              {formatINR(summary.net.payable)}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              CGST {formatINR(summary.net.cgst, { symbol: false })} · SGST{" "}
              {formatINR(summary.net.sgst, { symbol: false })} · IGST{" "}
              {formatINR(summary.net.igst, { symbol: false })}
            </span>
          </div>
        </FramePanel>

        <FramePanel className="p-4 transition-colors hover:bg-surface-hover">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab("itc")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveTab("itc");
              }
            }}
            className="flex w-full cursor-pointer flex-col items-stretch gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <span className="flex w-full items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>ITC mismatch (2B)</span>
              {latestRun ? (
                <Badge
                  variant={
                    latestRun.mismatch_count > 0
                      ? "warning-light"
                      : "success-light"
                  }
                >
                  {latestRun.mismatch_count > 0
                    ? `${latestRun.mismatch_count} issues`
                    : "Matched"}
                </Badge>
              ) : (
                <Badge variant="outline">Not checked</Badge>
              )}
            </span>
            <span className="text-xl font-semibold tabular-nums text-foreground">
              {formatINR(itcMismatch.toFixed(2))}
            </span>
            <span className="text-xs text-muted-foreground">
              {latestRun
                ? `Period ${latestRun.return_period} · ${latestRun.matched_count} matched`
                : "Upload GSTR-2B JSON in Purchases / ITC"}
            </span>
          </div>
        </FramePanel>
      </section>

      {/* Return filing stepper */}
      <FramePanel className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            <h2 className="text-sm font-semibold text-foreground">
              Return preparation checklist (GSTR-1 &amp; GSTR-3B)
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            Click a step to inspect its working papers
          </span>
        </div>
        <Stepper
          steps={filingSteps}
          currentStep={filingStep}
          onStepClick={(idx) => {
            if (idx === 0) setActiveTab("sales");
            else if (idx === 1) setActiveTab("hsn");
            else if (idx === 2) setActiveTab("itc");
            else setActiveTab("summary");
          }}
        />
      </FramePanel>

      {/* Alerts */}
      {summary.hasUnverifiedRates && (
        <Alert variant="warning">
          <AlertTitle>Unverified GST rates detected</AlertTitle>
          <AlertDescription>
            Some documents use placeholder or unverified tax rates. Review and
            verify them in Rates &amp; settings before filing.
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveTab("settings")}
            >
              Review rates
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Main tabbed workspace */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
        <TabsList
          variant="underline"
          className="border-b border-border w-full justify-start overflow-x-auto"
        >
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="sales">Sales (GSTR-1)</TabsTrigger>
          <TabsTrigger value="itc">Purchases / ITC (2B)</TabsTrigger>
          <TabsTrigger value="hsn">HSN summary</TabsTrigger>
          <TabsTrigger value="einvoice">E-invoices &amp; E-way</TabsTrigger>
          <TabsTrigger value="settings">Rates &amp; settings</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="flex flex-col gap-4 pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: "CGST payable", value: summary.net.cgst },
              { label: "SGST payable", value: summary.net.sgst },
              { label: "IGST payable", value: summary.net.igst },
              { label: "Cess payable", value: summary.net.cess },
              { label: "Total net payable", value: summary.net.payable },
            ].map((head) => (
              <FramePanel key={head.label} className="p-3.5">
                <p className="text-xs text-muted-foreground">{head.label}</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-foreground">
                  {formatINR(head.value)}
                </p>
              </FramePanel>
            ))}
          </div>

          <FramePanel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Registered (B2B) vs Walk-in (B2C) supplies
                </h3>
                <p className="text-xs text-muted-foreground">
                  Outward supplies split by customer GSTIN availability.
                </p>
              </div>
              {(summary.b2b.count > 0 || summary.b2c.count > 0) && (
                <div className="flex items-center gap-1">
                  <Button
                    variant="tertiary"
                    size="sm"
                    render={
                      <a href={exportHref("csv", "sections", from, to)} />
                    }
                  >
                    <DownloadIcon aria-hidden="true" className="size-3.5" />
                    CSV
                  </Button>
                  <Button
                    variant="tertiary"
                    size="sm"
                    render={
                      <a href={exportHref("xls", "sections", from, to)} />
                    }
                  >
                    <DownloadIcon aria-hidden="true" className="size-3.5" />
                    Excel
                  </Button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="flex items-center justify-between p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">B2B</Badge>
                    <span className="text-sm font-medium">
                      Registered customers
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {summary.b2b.count} invoices
                  </span>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-sm font-semibold">
                    {formatINR(summary.b2b.taxable)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Tax {formatINR(summary.b2b.tax)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">B2C</Badge>
                    <span className="text-sm font-medium">
                      Walk-in / Consumers
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {summary.b2c.count} invoices
                  </span>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-sm font-semibold">
                    {formatINR(summary.b2c.taxable)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Tax {formatINR(summary.b2c.tax)}
                  </p>
                </div>
              </div>
            </div>
          </FramePanel>

          {summary.unresolved.length > 0 && (
            <Alert>
              <AlertTitle>Needs review before filing</AlertTitle>
              <AlertDescription>
                <ul className="mt-1 list-disc pl-4 space-y-1 text-xs">
                  {summary.unresolved.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          <p className="text-xs text-muted-foreground">
            Net payable equals output GST minus eligible input tax credit, head
            by head. Exports generate GSTN offline tool JSON / CSV files for
            portal upload.
          </p>
        </TabsContent>

        <TabsContent value="sales" className="flex flex-col gap-4 pt-3">
          <GstRateDataGrid
            title="Outward supplies by GST rate (GSTR-1)"
            description="Taxable value and tax collected across sales invoices."
            rows={summary.outward}
            from={from}
            to={to}
            section="outward"
            emptyMessage="No sales recorded in this period."
          />
          <GstRateDataGrid
            title="Credit notes (Sales returns)"
            description="Reduces outward tax liability for returned or adjusted supplies."
            rows={summary.creditNotes}
            from={from}
            to={to}
            section="credit-notes"
            emptyMessage="No credit notes recorded in this period."
          />
        </TabsContent>

        <TabsContent value="itc" className="flex flex-col gap-4 pt-3">
          <GstRateDataGrid
            title="Inward supplies &amp; Input Tax Credit"
            description="Eligible ITC from purchase bills posted in this period."
            rows={summary.inward}
            from={from}
            to={to}
            section="inward"
            emptyMessage="No purchases recorded in this period."
          />
          <GstRateDataGrid
            title="Debit notes (Purchase returns)"
            description="Reduces input tax credit claimed for returned purchases."
            rows={summary.debitNotes}
            from={from}
            to={to}
            section="debit-notes"
            emptyMessage="No debit notes recorded in this period."
          />
          <ComplianceScreen
            initialMsme={msme}
            initialCalendar={calendar}
            initialRuns={runs}
            canWrite={canWrite}
          />
        </TabsContent>

        <TabsContent value="hsn" className="flex flex-col gap-4 pt-3">
          <HsnSummaryDataGrid rows={summary.hsn} from={from} to={to} />
        </TabsContent>

        <TabsContent value="einvoice" className="flex flex-col gap-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Manage NIC IRP IRN generation and E-way bill eligibility for
              invoices in{" "}
              <span className="tabular-nums">
                {formatDate(from)} – {formatDate(to)}
              </span>
              .
            </p>
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={`/gst/e-invoices?from=${from}&to=${to}`} />}
            >
              Open standalone queue
            </Button>
          </div>
          <InvoiceQueue
            invoices={invoices}
            from={from}
            to={to}
            applicable={settings.einvoiceApplicable}
            canWrite={canWrite}
            gspConnected={gspConnected}
            irpConfigured={irpConfigured}
            sandboxMode={settings.sandboxMode ?? "auto"}
          />
        </TabsContent>

        <TabsContent value="settings" className="flex flex-col gap-6 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <SettingsIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
                GST Thresholds, IRP Credentials &amp; Rate Registry
              </h3>
              <p className="text-xs text-muted-foreground">
                Configure e-invoicing / e-way bill thresholds and verify
                statutory tax rates.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              render={<Link href="/gst/tds-tcs" />}
            >
              TDS &amp; TCS Register
            </Button>
          </div>
          <SettingsScreen settings={settings} canWrite={canWrite} />
          <RatesScreen rates={rates} canWrite={canWrite} />
        </TabsContent>
      </Tabs>
    </main>
  );
}
