"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  ComplianceCalendarItem,
  Gstr2bReconciliationResult,
  Msme43BhSummary,
  MsmePayableRow,
} from "@coridawn/services/gst";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import {
  CalendarIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  FileTextIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import type { DataGridColumnDef } from "@coridawn/ui/components/data-grid";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  getComplianceCalendarAction,
  reconcileGstr2bAction,
  refreshVendorComplianceBatchAction,
  trackVendorGstrComplianceAction,
} from "@/app/(shell)/gst/actions";
import type {
  GstrComplianceVerification,
  VendorComplianceBatchResult,
} from "@coridawn/services/gst";

interface PreviousRun {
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
}

const MONTH_OPTIONS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function ComplianceScreen({
  initialMsme,
  initialCalendar,
  initialRuns,
  canWrite,
}: {
  initialMsme: Msme43BhSummary;
  initialCalendar: {
    year: number;
    month: number;
    items: ComplianceCalendarItem[];
  };
  initialRuns: PreviousRun[];
  canWrite: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"msme" | "calendar" | "gstr2b">(
    "msme",
  );
  const [calendar, setCalendar] = useState(initialCalendar);
  const [calLoading, startCalTransition] = useTransition();

  const [returnPeriod, setReturnPeriod] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [gstr2bText, setGstr2bText] = useState("");
  const [gstr2bFileName, setGstr2bFileName] = useState("gstr2b.json");
  const [vendorGstin, setVendorGstin] = useState("");
  const [vendorTrack, setVendorTrack] =
    useState<GstrComplianceVerification | null>(null);
  const [batchResult, setBatchResult] =
    useState<VendorComplianceBatchResult | null>(null);
  const [vendorBusy, startVendorTransition] = useTransition();
  const [vendorErr, setVendorErr] = useState<string | null>(null);
  const [reconResult, setReconResult] =
    useState<Gstr2bReconciliationResult | null>(null);
  const [runs, setRuns] = useState<PreviousRun[]>(initialRuns);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconPending, startReconTransition] = useTransition();

  const msmeColumns = useMemo<
    ColumnDef<DataGridFeatures, MsmePayableRow, unknown>[]
  >(
    () => [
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
        id: "supplier",
        accessorFn: (r) => r.supplierName,
        header: "MSME Supplier",
        cell: ({ row }) => (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/parties/${row.original.supplierId}`}
              className="text-sm font-medium text-foreground hover:underline"
            >
              {row.original.supplierName}
            </Link>
            <span className="text-xs text-muted-foreground">
              Udyam: {row.original.msmeNumber} ({row.original.msmeCategory})
            </span>
          </div>
        ),
      },
      {
        id: "voucher",
        accessorFn: (r) => r.voucherNumber,
        header: "Bill #",
        cell: ({ row }) => (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/vouchers/${row.original.voucherId}`}
              className="text-sm font-medium text-primary hover:underline tabular-nums"
            >
              {row.original.voucherNumber}
            </Link>
            <span className="text-xs text-muted-foreground tabular-nums">
              {row.original.billDate} · {row.original.ageDays}d old
            </span>
          </div>
        ),
      },
      {
        id: "dueDate",
        accessorFn: (r) => r.dueDate,
        header: "Sec. 43B(h) Limit",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            Due {row.original.dueDate} ({row.original.statutoryLimitDays}d max)
          </span>
        ),
      },
      {
        id: "outstanding",
        accessorFn: (r) => r.outstandingAmount,
        header: "Unpaid Balance",
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) => (
          <Money value={row.original.outstandingAmount} alignRight />
        ),
      },
      {
        id: "status",
        accessorFn: (r) => r.status,
        header: "43B(h) Status",
        cell: ({ row }) => {
          const r = row.original;
          if (r.status === "overdue_disallowed") {
            return (
              <Badge
                variant="destructive-light"
                className="shrink-0 whitespace-nowrap"
              >
                Overdue {Math.abs(r.daysRemaining)}d · Disallowance Risk
              </Badge>
            );
          }
          if (r.status === "due_soon") {
            return (
              <Badge
                variant="warning-light"
                className="shrink-0 whitespace-nowrap"
              >
                Due in {r.daysRemaining}d
              </Badge>
            );
          }
          return (
            <Badge
              variant="success-light"
              className="shrink-0 whitespace-nowrap"
            >
              {r.daysRemaining}d left
            </Badge>
          );
        },
      },
    ],
    [],
  );

  const msmeTable = useTable({
    features: dataGridFeatures,
    data: initialMsme.rows,
    columns: msmeColumns,
    getRowId: (r) => `${r.voucherId}:${r.supplierId}`,
    manualPagination: true,
    rowCount: initialMsme.rows.length,
  });

  function switchMonth(nextYear: number, nextMonth: number) {
    startCalTransition(async () => {
      const res = await getComplianceCalendarAction({
        year: nextYear,
        month: nextMonth,
      });
      if (res.ok) setCalendar(res.data);
    });
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setGstr2bFileName(file.name);
    const text = await file.text();
    setGstr2bText(text);
  }

  function runGstr2bMatch() {
    setReconError(null);
    startReconTransition(async () => {
      const res = await reconcileGstr2bAction({
        returnPeriod: returnPeriod.trim() || "2026-11",
        fileName: gstr2bFileName,
        rawJson: gstr2bText,
      });
      if (!res.ok) {
        setReconError(res.error);
        return;
      }
      setReconResult(res.data);
      setRuns((prev) => [
        {
          id: res.data.runId,
          return_period: res.data.returnPeriod,
          file_name: gstr2bFileName,
          total_records: res.data.totalRecords,
          matched_count: res.data.matchedCount,
          mismatch_count: res.data.mismatchCount,
          missing_in_books_count: res.data.missingInBooksCount,
          missing_in_2b_count: res.data.missingIn2bCount,
          eligible_itc: res.data.eligibleItc,
          at_risk_itc: res.data.atRiskItc,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label="India compliance workspace"
        className="flex flex-wrap items-center gap-2"
      >
        <Button
          role="tab"
          aria-selected={activeTab === "msme"}
          size="sm"
          variant={activeTab === "msme" ? "secondary" : "secondary"}
          onClick={() => setActiveTab("msme")}
        >
          <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
          MSME 45-Day Sec. 43B(h) ({initialMsme.rows.length})
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === "calendar"}
          size="sm"
          variant={activeTab === "calendar" ? "secondary" : "secondary"}
          onClick={() => setActiveTab("calendar")}
        >
          <CalendarIcon aria-hidden="true" className="size-3.5" />
          Statutory Calendar
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === "gstr2b"}
          size="sm"
          variant={activeTab === "gstr2b" ? "secondary" : "secondary"}
          onClick={() => setActiveTab("gstr2b")}
        >
          <UploadIcon aria-hidden="true" className="size-3.5" />
          GSTR-2B Reconciliation
        </Button>
      </div>

      {activeTab === "msme" && (
        <section className="flex flex-col gap-4">
          <StatStrip
            aria-label="MSME Sec. 43B(h) payables summary"
            columns={3}
            items={[
              {
                id: "msme-total",
                label: "Total Tracked MSME Payables",
                dottedLabel: true,
                value: (
                  <Money
                    value={initialMsme.totalTrackedPayables}
                    alignRight={false}
                  />
                ),
              },
              {
                id: "msme-overdue",
                label: `Overdue Sec. 43B(h) Risk (${initialMsme.overdueCount})`,
                dottedLabel: true,
                value: (
                  <Money
                    value={initialMsme.overdueDisallowedAmount}
                    alignRight={false}
                    className="text-destructive"
                  />
                ),
                badge:
                  initialMsme.overdueCount > 0 ? (
                    <Badge variant="destructive-light">At risk</Badge>
                  ) : (
                    <Badge variant="success-light">Compliant</Badge>
                  ),
              },
              {
                id: "msme-due-soon",
                label: `Due Within 10 Days (${initialMsme.dueSoonCount})`,
                dottedLabel: true,
                value: (
                  <Money value={initialMsme.dueSoonAmount} alignRight={false} />
                ),
              },
            ]}
          />

          <Alert variant="info">
            <AlertTitle>
              Income-tax Act Section 43B(h) &amp; MSMED Act Sec. 15
            </AlertTitle>
            <AlertDescription>
              Payments to Micro &amp; Small vendors beyond 45 days (or 15 days
              without written credit terms) are disallowed in the accrual year
              until actually paid. Add supplier Udyam registration numbers under
              Parties to track automatically.
            </AlertDescription>
          </Alert>

          <DataGrid
            table={msmeTable}
            recordCount={initialMsme.rows.length}
            emptyMessage={
              <EmptyState
                illustration="compliance-msme-clear"
                icon={CheckCircle2Icon}
                title="No overdue or unpaid MSME vendor bills"
                description="Add Udyam registration numbers to Micro/Small suppliers on the Parties screen to monitor 45-day Sec. 43B(h) limits here."
              />
            }
          >
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGridContainer>
          </DataGrid>
        </section>
      )}

      {activeTab === "calendar" && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Base statutory due dates for {MONTH_OPTIONS[calendar.month - 1]}{" "}
              {calendar.year}. Always confirm CBIC / CBDT portal extension
              circulars before filing.
            </p>
            <div className="flex items-center gap-2">
              <Button
                disabled={calLoading}
                size="sm"
                variant="secondary"
                onClick={() => {
                  const prevMonth =
                    calendar.month === 1 ? 12 : calendar.month - 1;
                  const prevYear =
                    calendar.month === 1 ? calendar.year - 1 : calendar.year;
                  switchMonth(prevYear, prevMonth);
                }}
              >
                Prev month
              </Button>
              <Button
                disabled={calLoading}
                size="sm"
                variant="secondary"
                onClick={() => {
                  const nextMonth =
                    calendar.month === 12 ? 1 : calendar.month + 1;
                  const nextYear =
                    calendar.month === 12 ? calendar.year + 1 : calendar.year;
                  switchMonth(nextYear, nextMonth);
                }}
              >
                Next month
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {calendar.items.map((item) => (
              <FramePanel key={item.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-foreground">
                      {item.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Due:{" "}
                      <strong className="tabular-nums">{item.dueDate}</strong> ·{" "}
                      {item.sectionRef}
                    </span>
                  </div>
                  <Badge
                    variant={
                      item.status === "overdue"
                        ? "destructive"
                        : item.status === "due_today"
                          ? "warning"
                          : item.status === "upcoming"
                            ? "success-light"
                            : "secondary"
                    }
                  >
                    {item.status === "overdue"
                      ? "Overdue"
                      : item.status === "due_today"
                        ? "Due Today"
                        : item.status === "upcoming"
                          ? "Upcoming"
                          : "No activity"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {item.applicabilityNote}
                </p>
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>{item.law} Portal</span>
                  <ExternalLinkIcon aria-hidden="true" className="size-3" />
                </a>
              </FramePanel>
            ))}
          </div>
        </section>
      )}

      {activeTab === "gstr2b" && (
        <section className="flex flex-col gap-4">
          <FramePanel className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-semibold text-foreground">
                  Supplier Filing Shield (Sec. 16(2)(aa) · gstinapi.in)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Check supplier GSTR-1 and GSTR-3B filing status before
                  claiming Input Tax Credit.
                </p>
              </div>
              {canWrite && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={vendorBusy}
                  onClick={() => {
                    setVendorErr(null);
                    startVendorTransition(async () => {
                      const res = await refreshVendorComplianceBatchAction({
                        limit: 20,
                      });
                      if (!res.ok) setVendorErr(res.error);
                      else setBatchResult(res.data);
                    });
                  }}
                  loading={vendorBusy}
                >
                  <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                  Batch Verify Vendors
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1 min-w-56 flex-1">
                <Label htmlFor="vendor-track-gstin">Check Supplier GSTIN</Label>
                <Input
                  id="vendor-track-gstin"
                  maxLength={15}
                  className="uppercase tabular-nums"
                  placeholder="27AABCA1234F1Z9"
                  value={vendorGstin}
                  onChange={(e) => setVendorGstin(e.target.value.toUpperCase())}
                />
              </div>
              <Button
                size="sm"
                disabled={vendorBusy || vendorGstin.trim().length !== 15}
                onClick={() => {
                  setVendorErr(null);
                  startVendorTransition(async () => {
                    const res = await trackVendorGstrComplianceAction({
                      gstin: vendorGstin.trim(),
                      forceRefresh: true,
                    });
                    if (!res.ok) setVendorErr(res.error);
                    else setVendorTrack(res.data);
                  });
                }}
              >
                Check Return Track
              </Button>
            </div>
            {vendorErr && (
              <p className="text-xs text-destructive" role="alert">
                {vendorErr}
              </p>
            )}
            {batchResult && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">
                  Scanned: {batchResult.totalScanned}
                </Badge>
                <Badge variant="success-light">
                  ITC Safe: {batchResult.itcSafe}
                </Badge>
                <Badge variant="destructive-light">
                  ITC at Risk: {batchResult.itcAtRisk}
                </Badge>
              </div>
            )}
            {vendorTrack && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-secondary p-3 text-xs">
                <Badge
                  variant={
                    vendorTrack.itcRiskStatus === "itc_safe"
                      ? "success-light"
                      : vendorTrack.itcRiskStatus === "itc_at_risk"
                        ? "destructive-light"
                        : "warning-light"
                  }
                >
                  {vendorTrack.itcRiskStatus === "itc_safe"
                    ? "ITC Safe"
                    : vendorTrack.itcRiskStatus === "itc_at_risk"
                      ? "ITC at Risk (GSTR-1 Pending)"
                      : "Unknown"}
                </Badge>
                <Badge variant="outline">{vendorTrack.filingFrequency}</Badge>
                {vendorTrack.latestGstr1Period && (
                  <span>Latest GSTR-1: {vendorTrack.latestGstr1Period}</span>
                )}
                {vendorTrack.latestGstr3bPeriod && (
                  <span>Latest GSTR-3B: {vendorTrack.latestGstr3bPeriod}</span>
                )}
                <span className="text-muted-foreground">
                  {vendorTrack.itcRiskReason}
                </span>
              </div>
            )}
          </FramePanel>

          <FramePanel className="flex flex-col gap-4 p-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-foreground">
                Upload GSTR-2B JSON from GST Portal
              </h2>
              <p className="text-xs text-muted-foreground">
                Compares supplier GSTIN, invoice number, taxable value, and GST
                amounts against your posted Purchase Vouchers.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="gstr2b-period">Return period (YYYY-MM)</Label>
                <Input
                  id="gstr2b-period"
                  value={returnPeriod}
                  onChange={(e) => setReturnPeriod(e.target.value)}
                  placeholder="2026-11"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="gstr2b-file">GSTR-2B JSON file</Label>
                <Input
                  id="gstr2b-file"
                  type="file"
                  accept=".json,application/json"
                  disabled={!canWrite}
                  onChange={handleFileSelect}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="gstr2b-raw">Or paste GSTR-2B JSON content</Label>
              <Textarea
                id="gstr2b-raw"
                rows={4}
                disabled={!canWrite}
                value={gstr2bText}
                onChange={(e) => setGstr2bText(e.target.value)}
                placeholder='{"data":{"docdata":{"b2b":[{"ctin":"27AABCA1234F1Z9","trdnm":"Supplier Pvt Ltd","inv":[{"inum":"INV-001","dt":"15-11-2026","txval":10000,"igst":0,"cgst":900,"sgst":900}]}]}}}'
              />
            </div>
            {reconError && (
              <Alert variant="error">
                <AlertDescription>{reconError}</AlertDescription>
              </Alert>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button
                disabled={!canWrite || reconPending || !gstr2bText.trim()}
                size="sm"
                onClick={runGstr2bMatch}
                loading={reconPending}
              >
                <FileTextIcon aria-hidden="true" className="size-3.5" />
                Reconcile GSTR-2B vs Books
              </Button>
            </div>
          </FramePanel>

          {reconResult && (
            <FramePanel className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Reconciliation Result · {reconResult.returnPeriod}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="success-light">
                    Matched: {reconResult.matchedCount}
                  </Badge>
                  <Badge
                    variant="warning-light"
                    className="shrink-0 whitespace-nowrap"
                  >
                    Mismatch: {reconResult.mismatchCount}
                  </Badge>
                  <Badge
                    variant="destructive-light"
                    className="shrink-0 whitespace-nowrap"
                  >
                    Missing in Books: {reconResult.missingInBooksCount}
                  </Badge>
                  <Badge variant="outline">
                    Missing in 2B: {reconResult.missingIn2bCount}
                  </Badge>
                </div>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                Eligible ITC: ₹{reconResult.eligibleItc} · At-Risk ITC: ₹
                {reconResult.atRiskItc}
              </p>
              <RecordDataGrid
                data={reconResult.lines}
                getRowId={(ln, idx) =>
                  `${ln.supplierGstin}:${ln.invoiceNo}:${idx}`
                }
                paginate
                emptyMessage="No reconciliation lines returned."
                columns={
                  [
                    {
                      id: "supplierGstin",
                      accessorFn: (ln) => ln.supplierGstin,
                      header: "Supplier GSTIN",
                      meta: { cellClassName: "text-xs tabular-nums" },
                      cell: ({ row }) => row.original.supplierGstin,
                    },
                    {
                      id: "invoiceNo",
                      accessorFn: (ln) => ln.invoiceNo,
                      header: "Invoice #",
                      meta: { cellClassName: "text-xs tabular-nums" },
                      cell: ({ row }) => row.original.invoiceNo,
                    },
                    {
                      id: "taxableValue",
                      accessorFn: (ln) => Number(ln.taxableValue),
                      header: "2B Taxable",
                      meta: {
                        headerClassName: "text-right",
                        cellClassName: "text-right text-xs tabular-nums",
                      },
                      cell: ({ row }) => `₹${row.original.taxableValue}`,
                    },
                    {
                      id: "taxTotal2b",
                      accessorFn: (ln) => Number(ln.taxTotal2b),
                      header: "2B Tax",
                      meta: {
                        headerClassName: "text-right",
                        cellClassName: "text-right text-xs tabular-nums",
                      },
                      cell: ({ row }) => `₹${row.original.taxTotal2b}`,
                    },
                    {
                      id: "booksTaxTotal",
                      accessorFn: (ln) => Number(ln.booksTaxTotal ?? 0),
                      header: "Books Tax",
                      meta: {
                        headerClassName: "text-right",
                        cellClassName: "text-right text-xs tabular-nums",
                      },
                      cell: ({ row }) =>
                        row.original.booksTaxTotal
                          ? `₹${row.original.booksTaxTotal}`
                          : "—",
                    },
                    {
                      id: "matchStatus",
                      accessorFn: (ln) => ln.matchStatus,
                      header: "Status",
                      cell: ({ row }) => {
                        const ln = row.original;
                        return (
                          <Badge
                            className="shrink-0 whitespace-nowrap"
                            variant={
                              ln.matchStatus === "matched"
                                ? "success-light"
                                : ln.matchStatus === "value_mismatch"
                                  ? "warning-light"
                                  : "destructive-light"
                            }
                          >
                            {ln.matchStatus}
                          </Badge>
                        );
                      },
                    },
                  ] satisfies DataGridColumnDef<
                    Gstr2bReconciliationResult["lines"][number]
                  >[]
                }
              />
            </FramePanel>
          )}

          {runs.length > 0 && (
            <FramePanel className="flex flex-col gap-2 p-4">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Saved Reconciliation Runs
              </h3>
              <ul className="flex flex-col gap-1.5 text-xs">
                {runs.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5 last:border-0 last:pb-0"
                  >
                    <span className="font-medium text-foreground">
                      {r.return_period} · {r.file_name ?? "upload.json"}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {r.matched_count} matched / {r.mismatch_count} mismatch /{" "}
                      {r.missing_in_books_count} missing books · Eligible ITC ₹
                      {r.eligible_itc}
                    </span>
                  </li>
                ))}
              </ul>
            </FramePanel>
          )}
        </section>
      )}
    </div>
  );
}
