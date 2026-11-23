"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  ImportTemplateKind,
  NormalizedCsvRow,
} from "@indisoftpro/importers";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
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
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import {
  ArrowRightIcon,
  BoxesIcon,
  DownloadIcon,
  FileTextIcon,
  RefreshCwIcon,
  SpreadsheetIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  commitSpreadsheetImportAction,
  downloadImportTemplateAction,
  downloadSmartXlsxTemplateAction,
  exportTallyDayBookAction,
  previewSpreadsheetImportAction,
  type ImportHubJobSummary,
} from "@/app/(shell)/import/actions";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";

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
):
  | "success-light"
  | "warning-light"
  | "destructive-light"
  | "info-light"
  | "outline" {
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
  const [csvCommitting, setCsvCommitting] = React.useState(false);
  const [csvError, setCsvError] = React.useState<string | null>(null);
  const [csvWarnings, setCsvWarnings] = React.useState<string[]>([]);
  const [previewRows, setPreviewRows] = React.useState<PreviewTableRow[]>([]);

  const [exportBusy, setExportBusy] = React.useState(false);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const [exportError, setExportError] = React.useState<string | null>(null);

  const [bridgeHost, setBridgeHost] = React.useState("127.0.0.1");
  const [bridgePort, setBridgePort] = React.useState("9000");
  const [bridgeFrom, setBridgeFrom] = React.useState("2026-04-01");
  const [bridgeTo, setBridgeTo] = React.useState("2027-03-31");
  const [bridgeTesting, setBridgeTesting] = React.useState(false);
  const [bridgePreviewing, setBridgePreviewing] = React.useState(false);
  const [bridgeSyncing, setBridgeSyncing] = React.useState(false);
  const [bridgeError, setBridgeError] = React.useState<string | null>(null);
  const [bridgeVersion, setBridgeVersion] = React.useState<string | null>(null);
  const [bridgeLatencyMs, setBridgeLatencyMs] = React.useState<number | null>(
    null,
  );
  const [bridgeCompanies, setBridgeCompanies] = React.useState<
    Array<{ name: string; gstin?: string; stateName?: string }>
  >([]);
  const [selectedBridgeCompany, setSelectedBridgeCompany] =
    React.useState<string>("");
  const [bridgeIncludeMasters, setBridgeIncludeMasters] = React.useState(true);
  const [bridgeIncludeVouchers, setBridgeIncludeVouchers] =
    React.useState(true);
  const [bridgePreviewData, setBridgePreviewData] = React.useState<{
    counts: Record<string, number>;
    sampleRows: Array<{
      entity: string;
      name: string;
      parent: string;
      balance: string;
    }>;
    trialBalanceChecksum: {
      totalDebit: string;
      totalCredit: string;
      balanced: boolean;
    };
  } | null>(null);

  async function handleTestTallyBridge() {
    setBridgeTesting(true);
    setBridgeError(null);
    try {
      const response = await fetch("/api/erp-bridge/tally", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "handshake",
          host: bridgeHost.trim() || "127.0.0.1",
          port: Number(bridgePort) || 9000,
        }),
      });
      const json = (await response.json()) as {
        connected?: boolean;
        version?: string | null;
        latencyMs?: number | null;
        companies?: Array<{ name: string; gstin?: string; stateName?: string }>;
        activeCompany?: { name: string } | null;
        error?: string;
      };
      if (!response.ok || !json.connected) {
        setBridgeVersion(null);
        setBridgeCompanies([]);
        setBridgeError(
          json.error ??
            "Could not reach Tally XML listener. Enable F12 > Client/Server XML Server on port 9000.",
        );
        return;
      }
      const list = json.companies ?? [];
      setBridgeVersion(json.version ?? "Tally");
      setBridgeLatencyMs(json.latencyMs ?? null);
      setBridgeCompanies(list);
      setSelectedBridgeCompany(json.activeCompany?.name || list[0]?.name || "");
    } catch (err) {
      setBridgeError(
        err instanceof Error ? err.message : "Live Tally handshake failed.",
      );
    } finally {
      setBridgeTesting(false);
    }
  }

  function getSelectedBridgePhases(): string[] {
    const phases: string[] = [];
    if (bridgeIncludeMasters) {
      phases.push(
        "company",
        "tax_unit",
        "currency",
        "unit",
        "godown",
        "stock_group",
        "stock_category",
        "account_group",
        "account",
        "stock_item",
        "price_list",
        "voucher_type",
      );
    }
    if (bridgeIncludeVouchers) {
      phases.push("voucher");
    }
    return phases;
  }

  async function handlePreviewTallyBridge() {
    setBridgePreviewing(true);
    setBridgeError(null);
    try {
      const response = await fetch("/api/erp-bridge/tally", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          host: bridgeHost.trim() || "127.0.0.1",
          port: Number(bridgePort) || 9000,
          companyName: selectedBridgeCompany || undefined,
          selectedPhases: getSelectedBridgePhases(),
        }),
      });
      const json = (await response.json()) as {
        success?: boolean;
        counts?: Record<string, number>;
        sampleRows?: Array<{
          entity: string;
          name: string;
          parent: string;
          balance: string;
        }>;
        trialBalanceChecksum?: {
          totalDebit: string;
          totalCredit: string;
          balanced: boolean;
        };
        error?: string;
      };
      if (!response.ok || !json.success) {
        setBridgeError(json.error ?? "Could not preview Tally masters.");
        return;
      }
      setBridgePreviewData({
        counts: json.counts ?? {},
        sampleRows: json.sampleRows ?? [],
        trialBalanceChecksum: json.trialBalanceChecksum ?? {
          totalDebit: "0.00",
          totalCredit: "0.00",
          balanced: true,
        },
      });
    } catch (err) {
      setBridgeError(
        err instanceof Error ? err.message : "Live Tally preview failed.",
      );
    } finally {
      setBridgePreviewing(false);
    }
  }

  async function handleRunTallyBridgeSync() {
    if (!canWrite) return;
    setBridgeSyncing(true);
    setBridgeError(null);
    try {
      const response = await fetch("/api/erp-bridge/tally", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync",
          host: bridgeHost.trim() || "127.0.0.1",
          port: Number(bridgePort) || 9000,
          companyName: selectedBridgeCompany || undefined,
          fromDate: bridgeFrom || "2026-04-01",
          toDate: bridgeTo || "2027-03-31",
          selectedPhases: getSelectedBridgePhases(),
          linkActiveCompany: true,
        }),
      });
      const json = (await response.json()) as {
        success?: boolean;
        jobId?: string;
        error?: string;
      };
      if (!response.ok || !json.success || !json.jobId) {
        setBridgeError(json.error ?? "Live Tally sync failed.");
        return;
      }
      router.push(`/import/${json.jobId}`);
    } catch (err) {
      setBridgeError(
        err instanceof Error ? err.message : "Live Tally extraction failed.",
      );
    } finally {
      setBridgeSyncing(false);
    }
  }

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
        setErpError(
          json.error ?? "Upload failed. Check your XML/JSON format and retry.",
        );
        return;
      }
      router.push(`/import/${json.jobId}`);
    } catch (err) {
      setErpError(
        err instanceof Error ? err.message : "Could not upload import file.",
      );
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
    triggerDownload(
      result.data.filename,
      result.data.csv,
      "text/csv;charset=utf-8",
    );
  }

  async function handleDownloadSmartXlsx(kind: ImportTemplateKind) {
    const result = await downloadSmartXlsxTemplateAction(kind);
    if (!result.ok) {
      setCsvError(result.error);
      return;
    }
    const binary = atob(result.data.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.data.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function handleCommitCsv() {
    if (!csvFile || !canWrite) return;
    setCsvCommitting(true);
    setCsvError(null);
    try {
      const content = await csvFile.text();
      const res = await commitSpreadsheetImportAction({
        content,
        filename: csvFile.name,
        templateKind: csvKind,
      });
      if (!res.ok) {
        setCsvError(res.error);
        return;
      }
      toastManager.add({
        type: "success",
        title: "CSV committed",
        description: `Committed ${res.data.created} created, ${res.data.updated} updated, ${res.data.skipped} skipped.`,
      });
      router.refresh();
    } catch (err) {
      setCsvError(
        err instanceof Error ? err.message : "Could not commit CSV rows.",
      );
    } finally {
      setCsvCommitting(false);
    }
  }

  async function handlePreviewCsv(
    file: File | null,
    templateKind: ImportTemplateKind,
  ) {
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
      setCsvError(
        err instanceof Error ? err.message : "Could not read CSV file.",
      );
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
      triggerDownload(
        result.data.filename,
        result.data.xml,
        "application/xml;charset=utf-8",
      );
      setExportMessage(
        `Downloaded ${result.data.filename} (${result.data.voucherCount} posted voucher${result.data.voucherCount === 1 ? "" : "s"}).`,
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Could not export Tally DayBook XML.",
      );
    } finally {
      setExportBusy(false);
    }
  }

  const columns = React.useMemo<
    ColumnDef<DataGridFeatures, PreviewTableRow, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Name" />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-sm">{row.original.name}</span>
        ),
      },
      {
        id: "group",
        accessorKey: "group",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Group" />
        ),
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.group}
          </span>
        ),
      },
      {
        id: "detail",
        accessorKey: "detail",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Identifiers" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.detail}
          </span>
        ),
      },
      {
        id: "amount",
        accessorKey: "amount",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Opening / Rate" />
        ),
        cell: ({ row }) => (
          <span className="text-sm tabular-nums">{row.original.amount}</span>
        ),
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
          <AlertTitle>View-only access</AlertTitle>
          <AlertDescription>
            You can preview CSV templates and export Tally DayBook XML. Ask a
            company owner or admin to commit new ERP imports.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="erp" className="flex flex-col gap-4">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="erp">Tally &amp; BUSY File</TabsTrigger>
          <TabsTrigger value="bridge">Live Tally Bridge</TabsTrigger>
          <TabsTrigger value="csv">Excel / Vyapar CSV</TabsTrigger>
          <TabsTrigger value="export">Tally DayBook Export</TabsTrigger>
        </TabsList>

        <TabsContent value="erp" className="flex flex-col gap-4">
          <Alert variant="warning">
            <AlertTitle>Do not upload raw binary backups</AlertTitle>
            <AlertDescription>
              <span>
                Tally and BUSY binary files (.900, .tsf, .sav, .bds) cannot be
                parsed directly. Export Masters and DayBook as XML, JSON, or CSV
                first, or use the Live Tally Bridge tab.
              </span>
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <CardTitle>Upload Tally Prime / ERP 9 or BUSY Export</CardTitle>
              <CardDescription>
                Stages company profile, chart of accounts, stock items, and
                vouchers into an isolated preview before writing to your books.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              <FileUpload
                accept=".xml,.json,.csv"
                disabled={!canWrite || erpBusy}
                label="Drop your Tally XML/JSON (Master.json, DayBook.xml) or BUSY export file here"
                helperText="Supported: .xml, .json, .csv (max 50 MB). Binary .900 / .tsf / .sav / .bds files are blocked."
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
                  loading={erpBusy}
                >
                  <UploadIcon aria-hidden="true" className="size-3.5" />
                  Stage & Review Import
                </Button>
              </div>

              {erpBusy && (
                <div className="flex flex-col gap-2" role="status">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              )}

              {erpError && (
                <Alert variant="error">
                  <AlertTitle>Import staging failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{erpError}</span>
                    <Button
                      type="button"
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
                <Card>
                  <CardHeader>
                    <CardTitle>Tally Prime Export Guide</CardTitle>
                    <CardDescription>
                      Gateway of Tally &rarr; Export &rarr; Masters / Day Book
                      &rarr; Configure File Format: XML or JSON (Data
                      Interchange).
                    </CardDescription>
                  </CardHeader>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>BUSY / Vyapar Export Guide</CardTitle>
                    <CardDescription>
                      Export Masters or Transactions as XML, JSON, or CSV with
                      GSTIN, HSN/SAC, and Dr/Cr balance columns.
                    </CardDescription>
                  </CardHeader>
                </Card>
              </div>
            </CardPanel>
          </Card>
        </TabsContent>

        <TabsContent value="bridge" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Live TallyPrime / Tally.ERP 9 Bridge</CardTitle>
              <CardDescription>
                Connects read-only to Tally&apos;s local XML Server (port 9000)
                to pull groups, ledgers, units, stock items, and vouchers into
                Import Centre.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bridge-host">Loopback Host</Label>
                  <Input
                    id="bridge-host"
                    value={bridgeHost}
                    onChange={(e) => setBridgeHost(e.target.value)}
                    disabled={bridgeTesting || bridgeSyncing}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bridge-port">Listener Port</Label>
                  <Input
                    id="bridge-port"
                    value={bridgePort}
                    onChange={(e) => setBridgePort(e.target.value)}
                    disabled={bridgeTesting || bridgeSyncing}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bridge-from">Sync Period From</Label>
                  <DateField
                    id="bridge-from"
                    value={bridgeFrom}
                    onChange={setBridgeFrom}
                    disabled={bridgeTesting || bridgeSyncing}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bridge-to">Sync Period To</Label>
                  <DateField
                    id="bridge-to"
                    value={bridgeTo}
                    onChange={setBridgeTo}
                    disabled={bridgeTesting || bridgeSyncing}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={bridgeTesting || bridgeSyncing}
                  onClick={handleTestTallyBridge}
                >
                  <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                  {bridgeTesting ? "Testing connection..." : "Test Connection"}
                </Button>
                {bridgeVersion && (
                  <Badge variant="success-light">
                    Connected · {bridgeVersion}
                    {bridgeLatencyMs !== null ? ` (${bridgeLatencyMs} ms)` : ""}
                  </Badge>
                )}
              </div>

              {bridgeTesting && (
                <div className="flex flex-col gap-2" role="status">
                  <Skeleton className="h-4 w-1/2" />
                </div>
              )}

              {bridgeCompanies.length > 0 ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5 max-w-md">
                    <Label htmlFor="bridge-company">Open Tally Company</Label>
                    <Select
                      value={selectedBridgeCompany}
                      items={bridgeCompanies.map((c) => ({
                        value: c.name,
                        label: c.name,
                      }))}
                      onValueChange={(value) => {
                        if (typeof value === "string")
                          setSelectedBridgeCompany(value);
                      }}
                    >
                      <SelectTrigger id="bridge-company">
                        <SelectValue placeholder="Choose open company" />
                      </SelectTrigger>
                      <SelectContent>
                        {bridgeCompanies.map((c) => (
                          <SelectItem key={c.name} value={c.name}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-foreground">
                      <Checkbox
                        checked={bridgeIncludeMasters}
                        onCheckedChange={(checked) =>
                          setBridgeIncludeMasters(Boolean(checked))
                        }
                      />
                      Masters (Groups, Ledgers, Units, Items, Godowns)
                    </label>
                    <label className="flex items-center gap-2 text-xs text-foreground">
                      <Checkbox
                        checked={bridgeIncludeVouchers}
                        onCheckedChange={(checked) =>
                          setBridgeIncludeVouchers(Boolean(checked))
                        }
                      />
                      DayBook Vouchers (chunked in 7-day windows)
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        bridgePreviewing ||
                        bridgeSyncing ||
                        !selectedBridgeCompany
                      }
                      onClick={handlePreviewTallyBridge}
                    >
                      <SpreadsheetIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                      {bridgePreviewing
                        ? "Sampling Tally Masters..."
                        : "Preview Tally Data & Checksum"}
                    </Button>
                    <Button
                      type="button"
                      disabled={
                        !canWrite ||
                        bridgeSyncing ||
                        !selectedBridgeCompany ||
                        (!bridgeIncludeMasters && !bridgeIncludeVouchers)
                      }
                      onClick={handleRunTallyBridgeSync}
                    >
                      <UploadIcon aria-hidden="true" className="size-3.5" />
                      {bridgeSyncing
                        ? "Extracting Masters & Vouchers..."
                        : "Extract & Stage to Import Centre"}
                    </Button>
                  </div>

                  {bridgePreviewData && (
                    <div className="flex flex-col gap-3 rounded-lg border border-border p-3 bg-muted/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          Live Tally Sample &amp; Opening Trial Balance Checksum
                        </span>
                        <Badge
                          variant={
                            bridgePreviewData.trialBalanceChecksum.balanced
                              ? "success-light"
                              : "warning-light"
                          }
                        >
                          Dr {bridgePreviewData.trialBalanceChecksum.totalDebit}{" "}
                          · Cr{" "}
                          {bridgePreviewData.trialBalanceChecksum.totalCredit}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {Object.entries(bridgePreviewData.counts).map(
                          ([entity, count]) => (
                            <Badge key={entity} variant="outline">
                              {entity}: {count}
                            </Badge>
                          ),
                        )}
                      </div>
                      {bridgePreviewData.sampleRows.length > 0 && (
                        <div className="divide-y divide-border text-xs">
                          {bridgePreviewData.sampleRows.map((row, idx) => (
                            <div
                              key={`${row.name}-${idx}`}
                              className="flex items-center justify-between gap-2 py-1.5"
                            >
                              <span className="font-medium text-foreground">
                                {row.name}
                              </span>
                              <span className="text-muted-foreground">
                                {row.parent} · {row.balance}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                !bridgeTesting && (
                  <EmptyScene
                    icon={BoxesIcon}
                    title="Tally listener not connected yet"
                    description="Open TallyPrime or Tally.ERP 9 with F12 > Client/Server XML enabled on port 9000, then click Test Connection above."
                  />
                )
              )}

              {bridgeSyncing && (
                <div className="flex flex-col gap-2" role="status">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              )}

              {bridgeError && (
                <Alert variant="error">
                  <AlertTitle>Tally bridge error</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{bridgeError}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={
                        bridgeVersion
                          ? handleRunTallyBridgeSync
                          : handleTestTallyBridge
                      }
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </CardPanel>
          </Card>
        </TabsContent>

        <TabsContent value="csv" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Download Sample CSV Templates</CardTitle>
              <CardDescription>
                Formula-safe templates formatted for Parties, Stock Items, and
                Opening Balances. Busy and Vyapar header aliases are recognized
                automatically.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadSmartXlsx("parties")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Parties Smart Excel (.xlsx)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadSmartXlsx("items")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Stock Items Smart Excel (.xlsx)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDownloadSmartXlsx("opening_balances")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Opening Balances Smart Excel (.xlsx)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDownloadTemplate("parties")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Parties CSV
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDownloadTemplate("items")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Stock Items CSV
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDownloadTemplate("opening_balances")}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                Opening Balances CSV
              </Button>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Validate Spreadsheet CSV</CardTitle>
              <CardDescription>
                Inspect GSTIN format, HSN/SAC codes, and Dr/Cr balances before
                creating masters.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 max-w-xs">
                <Label htmlFor="csv-template-kind">Template Type</Label>
                <Select
                  value={csvKind}
                  items={[
                    {
                      value: "parties",
                      label: "Parties (Debtors / Creditors)",
                    },
                    { value: "items", label: "Stock Items & HSN" },
                    { value: "opening_balances", label: "Opening Balances" },
                  ]}
                  onValueChange={(value) =>
                    setCsvKind(value as ImportTemplateKind)
                  }
                >
                  <SelectTrigger id="csv-template-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parties">
                      Parties (Debtors / Creditors)
                    </SelectItem>
                    <SelectItem value="items">Stock Items &amp; HSN</SelectItem>
                    <SelectItem value="opening_balances">
                      Opening Balances
                    </SelectItem>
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
                  <AlertTitle>CSV validation failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{csvError}</span>
                    <Button
                      type="button"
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
                  <AlertTitle>
                    {csvWarnings.length} validation warning(s)
                  </AlertTitle>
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
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {previewRows.length} validated row
                      {previewRows.length === 1 ? "" : "s"} ready to commit
                    </span>
                    <div className="flex items-center gap-2">
                      <UniversalImportDialog
                        entityType={csvKind}
                        triggerLabel="Open Universal Column Mapper"
                        disabled={!canWrite}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!canWrite || csvCommitting || !csvFile}
                        loading={csvCommitting}
                        onClick={() => void handleCommitCsv()}
                      >
                        <UploadIcon aria-hidden="true" className="size-3.5" />
                        Commit {previewRows.length} Row
                        {previewRows.length === 1 ? "" : "s"} to Books
                      </Button>
                    </div>
                  </div>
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
                </div>
              )}
            </CardPanel>
          </Card>
        </TabsContent>

        <TabsContent value="export" className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tally Prime DayBook XML Round-Trip Export</CardTitle>
              <CardDescription>
                Exports posted vouchers for {companyName} in valid Tally
                Interchange XML so CAs using Tally Prime can import or audit
                entries directly.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  disabled={exportBusy}
                  onClick={handleExportTallyDayBook}
                  loading={exportBusy}
                >
                  <FileTextIcon aria-hidden="true" className="size-3.5" />
                  Export DayBook XML
                </Button>
              </div>
              {exportMessage && (
                <Alert variant="success">
                  <AlertTitle>Export ready</AlertTitle>
                  <AlertDescription>{exportMessage}</AlertDescription>
                </Alert>
              )}
              {exportError && (
                <Alert variant="error">
                  <AlertTitle>Export failed</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{exportError}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleExportTallyDayBook}
                    >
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
            Inspect staging reconciliation counts, resolve quarantined rows, or
            resume paused ERP imports.
          </CardDescription>
        </CardHeader>
        <CardPanel>
          {recentJobs.length === 0 ? (
            <EmptyScene
              icon={BoxesIcon}
              title="No import jobs staged yet"
              description="Upload a Tally XML, BUSY backup, or Excel/CSV workbook above to review its chart of accounts and opening balances."
              action="Open Universal Importer"
              actionHref="/import"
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
                      <Badge variant={statusVariant(job.status)}>
                        {job.status}
                      </Badge>
                      <Badge variant="outline">{job.sourceType}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Masters: {job.totalMasters} · Vouchers:{" "}
                      {job.totalVouchers} · Stage: {job.stage}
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
