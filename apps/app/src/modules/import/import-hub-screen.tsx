"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { ImportTemplateKind, NormalizedCsvRow } from "@indisoftpro/importers";
import { Alert, AlertDescription, AlertTitle } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@indisoftpro/ui/components/ui/tabs";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BoxesIcon,
  CheckCircle2Icon,
  DownloadIcon,
  FileTextIcon,
  RefreshCwIcon,
  SpreadsheetIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  downloadImportTemplateAction,
  exportTallyDayBookAction,
  previewSpreadsheetImportAction,
  type ImportHubJobSummary,
} from "@/app/(shell)/import/actions";

interface ImportHubScreenProps {
  companyName: string;
  canWrite: boolean;
  recentJobs: ImportHubJobSummary[];
}

interface PreviewTableRow {
  id: string;
  name: string;
  group: string;
  detail: string;
  amount: string;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function toPreviewRow(row: NormalizedCsvRow, index: number): PreviewTableRow {
  if (row.kind === "parties") {
    return {
      id: `party-${index}`,
      name: row.name,
      group: row.group,
      detail: row.gstin || row.phone || row.email || "—",
      amount: `${row.openingBalance} ${row.drCr}`,
    };
  }
  if (row.kind === "items") {
    return {
      id: `item-${index}`,
      name: row.name,
      group: row.group,
      detail: `${row.unit}${row.hsnSac ? ` · HSN ${row.hsnSac}` : ""} · GST ${row.gstRate}%`,
      amount: `${row.openingQty} qty · Rate ${row.sellingPrice}`,
    };
  }
  return {
    id: `ob-${index}`,
    name: row.accountName,
    group: row.group,
    detail: "Opening Balance",
    amount: `${row.amount} ${row.drCr}`,
  };
}

function statusVariant(
  status: string,
): "success-light" | "warning-light" | "destructive-light" | "info-light" | "outline" {
  switch (status) {
    case "done":
    case "complete":
      return "success-light";
    case "failed":
      return "destructive-light";
    case "profile_ready":
    case "paused":
      return "warning-light";
    case "running":
      return "info-light";
    default:
      return "outline";
  }
}

export function ImportHubScreen({
  companyName,
  canWrite,
  recentJobs,
}: ImportHubScreenProps) {
  const router = useRouter();
  const [erpFile, setErpFile] = React.useState<File | null>(null);
  const [erpBusy, setErpBusy] = React.useState(false);
  const [erpError, setErpError] = React.useState<string | null>(null);

  const [csvKind, setCsvKind] = React.useState<ImportTemplateKind>("parties");
  const [csvFile, setCsvFile] = React.useState<File | null>(null);
  const [csvBusy, setCsvBusy] = React.useState(false);
  const [csvError, setCsvError] = React.useState<string | null>(null);
  const [csvWarnings, setCsvWarnings] = React.useState<string[]>([]);
  const [previewRows, setPreviewRows] = React.useState<PreviewTableRow[]>([]);

  const [exportBusy, setExportBusy] = React.useState(false);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const [exportError, setExportError] = React.useState<string | null>(null);

  async function handleErpUpload() {
    if (!erpFile) return;
    const lowerName = erpFile.name.toLowerCase();
    if (
      lowerName.endsWith(".900") ||
      lowerName.endsWith(".tsf") ||
      lowerName.endsWith(".sav") ||
      lowerName.endsWith(".bds")
    ) {
      setErpError(
        "Binary backup files (.900, .tsf, .sav, .bds) cannot be imported directly. Export XML or JSON from Tally / BUSY first.",
      );
      return;
    }

    setErpBusy(true);
    setErpError(null);
    try {
      const formData = new FormData();
      formData.append("file", erpFile);
      const response = await fetch("/api/erp-bridge/upload", {
        method: "POST",
        body: formData,
      });
      const json = (await response.json()) as {
        success?: boolean;
        jobId?: string;
        error?: string;
      };
      if (!response.ok || !json.success || !json.jobId) {
        setErpError(json.error ?? "Upload failed. Check your XML/JSON format and retry.");
        return;
      }
      router.push(`/import/${json.jobId}`);
    } catch (err) {
      setErpError(err instanceof Error ? err.message : "Could not upload import file.");
    } finally {
      setErpBusy(false);
    }
  }

  async function handleDownloadTemplate(kind: ImportTemplateKind) {
    const result = await downloadImportTemplateAction(kind);
    if (!result.ok) {
      setCsvError(result.error);
      return;
    }
    triggerDownload(result.data.filename, result.data.csv, "text/csv;charset=utf-8");
  }

  async function handlePreviewCsv(file: File | null, templateKind: ImportTemplateKind) {
    if (!file) return;
    setCsvBusy(true);
    setCsvError(null);
    setCsvWarnings([]);
    try {
      const content = await file.text();
      const result = await previewSpreadsheetImportAction({
        content,
        filename: file.name,
        templateKind,
      });
      if (!result.ok) {
        setCsvError(result.error);
        setPreviewRows([]);
        return;
      }
      setCsvWarnings(result.data.warnings);
      setPreviewRows(result.data.rows.map(toPreviewRow));
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : "Could not read CSV file.");
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleExportTallyDayBook() {
    setExportBusy(true);
    setExportError(null);
    setExportMessage(null);
    try {
      const result = await exportTallyDayBookAction();
      if (!result.ok) {
        setExportError(result.error);
        return;
      }
      triggerDownload(result.data.filename, result.data.xml, "application/xml;charset=utf-8");
      setExportMessage(
        `Downloaded ${result.data.filename} (${result.data.voucherCount} posted voucher${result.data.voucherCount === 1 ? "" : "s"}).`,
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not export Tally DayBook XML.");
    } finally {
      setExportBusy(false);
    }
  }

  const columns = React.useMemo<ColumnDef<DataGridFeatures, PreviewTableRow, unknown>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: ({ column }) => <DataGridColumnHeader column={column} title="Name" />,
        cell: ({ row }) => <span className="font-medium text-sm">{row.original.name}</span>,
      },
      {
        id: "group",
        accessorKey: "group",
        header: ({ column }) => <DataGridColumnHeader column={column} title="Group" />,
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.group}</span>,
      },
      {
        id: "detail",
        accessorKey: "detail",
        header: ({ column }) => <DataGridColumnHeader column={column} title="Identifiers" />,
        cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.detail}</span>,
      },
      {
        id: "amount",
        accessorKey: "amount",
        header: ({ column }) => <DataGridColumnHeader column={column} title="Opening / Rate" />,
        cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.amount}</span>,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right",
        },
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: previewRows,
    columns,
    getRowId: (row) => row.id,
  });

  return (
    <div className="flex flex-col gap-6">
      {!canWrite && (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" className="size-4" />
          <AlertTitle>View-only access</AlertTitle>
          <AlertDescription>
            You can preview CSV templates and export Tally DayBook XML. Ask a company owner or admin to commit new ERP imports.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="erp" className="flex flex-col gap-4">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="erp">Tally &amp; BUSY XML</TabsTrigger>
          <TabsTrigger value="csv">Excel / Vyapar CSV</TabsTrigger>
          <TabsTrigger value="export">Tally DayBook Export</TabsTrigger>
        </TabsList>

        <TabsContent value="erp" className="flex flex-col gap-4">
          <Alert variant="warning">
            <AlertTriangleIcon aria-hidden="true" className="size-4" />
            <AlertTitle>Do not upload raw binary backups</AlertTitle>
            <AlertDescription>
              <span>
                Tally and BUSY binary files (.900, .tsf, .sav, .bds) cannot be parsed directly. Export Masters and DayBook as XML, JSON, or CSV first.
              </span>
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <CardTitle>Upload Tally Prime / ERP 9 or BUSY Export</CardTitle>
              <CardDescription>
                Stages company profile, chart of accounts, stock items, and vouchers into an isolated preview before writing to your books.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              <FileUpload
                accept=".xml,.json,.csv"
                disabled={!canWrite || erpBusy}
                label="Drop your Tally XML or BUSY export file here, or click to browse"
                helperText="Supported: .xml, .json, .csv (max 10 MB). Binary .900 / .tsf / .sav / .bds files are blocked."
                onFilesChange={(files) => {
                  setErpFile(files[0] ?? null);
                  setErpError(null);
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  disabled={!canWrite || !erpFile || erpBusy}
                  onClick={handleErpUpload}
                >
                  <UploadIcon aria-hidden="true" className="size-3.5" />
                  {erpBusy ? "Staging import..." : "Stage & Review Import"}
                </Button>
              </div>

              {erpBusy && (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              )}

              {erpError && (
                <Alert variant="error">
                  <AlertTriangleIcon aria-hidden="true" className="size-4" />
                  <AlertTitle>Import staging failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{erpError}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleErpUpload}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground mb-1">Tally Prime Export Guide</p>
                  <p>Gateway of Tally &rarr; Export &rarr; Masters / Day Book &rarr; Configure File Format: XML (Data Interchange).</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground mb-1">BUSY / Vyapar Export Guide</p>
                  <p>Export Masters or Transactions as XML, JSON, or CSV with GSTIN, HSN/SAC, and Dr/Cr balance columns.</p>
                </div>
              </div>
            </CardPanel>
          </Card>
        </TabsContent>

        <TabsContent value="csv" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Download Sample CSV Templates</CardTitle>
              <CardDescription>
                Formula-safe templates formatted for Parties, Stock Items, and Opening Balances. Busy and Vyapar header aliases are recognized automatically.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadTemplate("parties")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Parties CSV Template
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadTemplate("items")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Stock Items CSV Template
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadTemplate("opening_balances")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Opening Balances CSV Template
              </Button>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Validate Spreadsheet CSV</CardTitle>
              <CardDescription>
                Inspect GSTIN format, HSN/SAC codes, and Dr/Cr balances before creating masters.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 max-w-xs">
                <Label htmlFor="csv-template-kind">Template Type</Label>
                <Select
                  value={csvKind}
                  onValueChange={(value) => setCsvKind(value as ImportTemplateKind)}
                >
                  <SelectTrigger id="csv-template-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parties">Parties (Debtors / Creditors)</SelectItem>
                    <SelectItem value="items">Stock Items &amp; HSN</SelectItem>
                    <SelectItem value="opening_balances">Opening Balances</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <FileUpload
                accept=".csv,.tsv,.txt"
                disabled={csvBusy}
                label="Choose a Vyapar, BUSY, or Excel CSV file to preview"
                helperText="Formula prefixes (=, +, @) are stripped automatically for spreadsheet safety."
                onFilesChange={(files) => {
                  const picked = files[0] ?? null;
                  setCsvFile(picked);
                  void handlePreviewCsv(picked, csvKind);
                }}
              />

              {csvBusy && <Skeleton className="h-24 w-full" />}

              {csvError && (
                <Alert variant="error">
                  <AlertTriangleIcon aria-hidden="true" className="size-4" />
                  <AlertTitle>CSV validation failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{csvError}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handlePreviewCsv(csvFile, csvKind)}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {csvWarnings.length > 0 && (
                <Alert variant="warning">
                  <AlertTriangleIcon aria-hidden="true" className="size-4" />
                  <AlertTitle>{csvWarnings.length} validation warning(s)</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4 space-y-1 text-xs">
                      {csvWarnings.slice(0, 5).map((warn, idx) => (
                        <li key={idx}>{warn}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {previewRows.length === 0 && !csvBusy ? (
                <EmptyScene
                  icon={SpreadsheetIcon}
                  title="No CSV rows previewed yet"
                  description="Download a sample CSV template above or drop a Vyapar / BUSY / Excel CSV file above to validate columns and GSTINs."
                />
              ) : (
                <DataGridContainer>
                  <DataGrid
                    table={table}
                    recordCount={previewRows.length}
                    tableLayout={{
                      rowBorder: true,
                      headerBackground: true,
                      headerBorder: true,
                    }}
                  >
                    <DataGridScrollArea>
                      <DataGridTable />
                    </DataGridScrollArea>
                    <DataGridPagination />
                  </DataGrid>
                </DataGridContainer>
              )}
            </CardPanel>
          </Card>
        </TabsContent>

        <TabsContent value="export" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tally Prime DayBook XML Round-Trip Export</CardTitle>
              <CardDescription>
                Exports posted vouchers for {companyName} in valid Tally Interchange XML so CAs using Tally Prime can import or audit entries directly.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  disabled={exportBusy}
                  onClick={handleExportTallyDayBook}
                >
                  <FileTextIcon aria-hidden="true" className="size-3.5" />
                  {exportBusy ? "Generating Tally XML..." : "Export DayBook XML"}
                </Button>
              </div>
              {exportMessage && (
                <Alert variant="success">
                  <CheckCircle2Icon aria-hidden="true" className="size-4" />
                  <AlertTitle>Export ready</AlertTitle>
                  <AlertDescription>{exportMessage}</AlertDescription>
                </Alert>
              )}
              {exportError && (
                <Alert variant="error">
                  <AlertTriangleIcon aria-hidden="true" className="size-4" />
                  <AlertTitle>Export failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{exportError}</span>
                    <Button size="sm" variant="outline" onClick={handleExportTallyDayBook}>
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </CardPanel>
          </Card>
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle>Recent Import Jobs</CardTitle>
          <CardDescription>
            Inspect staging reconciliation counts, resolve quarantined rows, or resume paused ERP imports.
          </CardDescription>
        </CardHeader>
        <CardPanel>
          {recentJobs.length === 0 ? (
            <EmptyScene
              icon={BoxesIcon}
              title="No import jobs staged yet"
              description="Upload a Tally XML or BUSY backup above to review its chart of accounts and opening balances."
              action="Open Onboarding Migration"
              actionHref="/onboarding"
            />
          ) : (
            <div className="flex flex-col divide-y">
              {recentJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">
                        {job.sourceCompany || "ERP Import Job"}
                      </span>
                      <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                      <Badge variant="outline">{job.sourceType}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Masters: {job.totalMasters} · Vouchers: {job.totalVouchers} · Stage: {job.stage}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    render={<Link href={`/import/${job.id}`} />}
                  >
                    Open Centre
                    <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardPanel>
      </Card>
    </div>
  );
}
