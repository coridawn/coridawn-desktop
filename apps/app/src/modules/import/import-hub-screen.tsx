"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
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
  FileTextIcon,
  RefreshCwIcon,
  UndoIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  exportTallyDayBookAction,
  rollbackImportJobAction,
  type ImportHubJobSummary,
} from "@/app/(shell)/import/actions";
import { GuidedImportWizard } from "@/components/import/guided-import-wizard";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";

interface ImportHubScreenProps {
  companyName: string;
  canWrite: boolean;
  recentJobs: ImportHubJobSummary[];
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

  const [exportBusy, setExportBusy] = React.useState(false);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [undoingJobId, setUndoingJobId] = React.useState<string | null>(null);

  async function handleUndoRecentJob(jobId: string) {
    setUndoingJobId(jobId);
    try {
      const res = await rollbackImportJobAction(jobId);
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Undo failed",
          description: res.error,
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: "Import batch undone",
        description: `Removed ${res.data.removedAccounts} ledgers, ${res.data.removedItems} items, reversed ${res.data.reversedVouchers} vouchers.`,
      });
      router.refresh();
    } finally {
      setUndoingJobId(null);
    }
  }

  const [bridgeV2Loading, setBridgeV2Loading] = React.useState(false);
  const [bridgeV2Status, setBridgeV2Status] = React.useState<{
    pairedDevices: number;
    onlineDevices: number;
    pendingBatches: number;
    lastSyncAt: string | null;
  } | null>(null);
  const [bridgeError, setBridgeError] = React.useState<string | null>(null);

  const loadBridgeV2Status = React.useCallback(async () => {
    setBridgeV2Loading(true);
    setBridgeError(null);
    try {
      const response = await fetch("/api/bridge/v2/status", {
        cache: "no-store",
      });
      if (!response.ok) {
        setBridgeV2Status(null);
        return;
      }
      const json = (await response.json()) as {
        devices?: Array<{ status?: string; lastSeenAt?: string | null }>;
        recentBatches?: Array<{ status?: string; createdAt?: string | null }>;
      };
      const devices = json.devices ?? [];
      const batches = json.recentBatches ?? [];
      setBridgeV2Status({
        pairedDevices: devices.length,
        onlineDevices: devices.filter((d) => d.status === "online").length,
        pendingBatches: batches.filter(
          (b) =>
            b.status === "ready_for_approval" || b.status === "needs_fixes",
        ).length,
        lastSyncAt: batches[0]?.createdAt ?? null,
      });
    } catch (err) {
      setBridgeError(
        err instanceof Error
          ? err.message
          : "Could not load Desktop Bridge status.",
      );
    } finally {
      setBridgeV2Loading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadBridgeV2Status();
  }, [loadBridgeV2Status]);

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

      <Tabs defaultValue="csv" className="flex flex-col gap-4">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="csv">Guided Excel / CSV Wizard</TabsTrigger>
          <TabsTrigger value="erp">Tally &amp; BUSY File</TabsTrigger>
          <TabsTrigger value="bridge">Live Tally Bridge</TabsTrigger>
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
                      variant="secondary"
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
              <CardTitle>Desktop Bridge (v2)</CardTitle>
              <CardDescription>
                Pair the lightweight Windows connector once for ongoing outbound
                syncs, conflict review, and atomic batch approvals—no manual
                port forwarding needed.
              </CardDescription>
            </CardHeader>
            <CardPanel className="flex flex-col gap-4">
              {bridgeV2Loading ? (
                <div className="flex flex-col gap-2" role="status">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : bridgeV2Status && bridgeV2Status.pairedDevices > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          bridgeV2Status.onlineDevices > 0
                            ? "success-light"
                            : "outline"
                        }
                      >
                        {bridgeV2Status.onlineDevices > 0
                          ? `${bridgeV2Status.onlineDevices} device online`
                          : `${bridgeV2Status.pairedDevices} paired device(s)`}
                      </Badge>
                      {bridgeV2Status.pendingBatches > 0 && (
                        <Badge variant="warning-light">
                          {bridgeV2Status.pendingBatches} batch(es) awaiting
                          review
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Manage connected PCs, trigger an immediate pull, or review
                      staged imports inside the Bridge Console.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={loadBridgeV2Status}
                    >
                      <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                      Refresh
                    </Button>
                    <Button
                      render={<Link href="/settings/bridge" />}
                      variant="primary"
                    >
                      Open Bridge Console
                      <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ) : (
                <EmptyScene
                  icon={BoxesIcon}
                  title="Pair Desktop Bridge to sync automatically"
                  description="Connect your Windows workstation once with an 8-character pairing code, or upload XML/JSON exports from the tab above."
                  action="Open Bridge Console"
                  actionHref="/settings/bridge"
                />
              )}

              {bridgeError && (
                <Alert variant="error">
                  <AlertTitle>Unable to check connector status</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{bridgeError}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={loadBridgeV2Status}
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
              <CardTitle>
                Guided Spreadsheet, Excel &amp; Google Sheets Import
              </CardTitle>
              <CardDescription>
                Download workspace-aware Excel templates (.xlsx) with dropdowns
                and formulas, map columns automatically, edit flagged rows
                inline, and undo batches safely.
              </CardDescription>
            </CardHeader>
            <CardPanel>
              <GuidedImportWizard
                canWrite={canWrite}
                companyName={companyName}
              />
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
                      variant="secondary"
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
                  <div className="flex flex-wrap items-center gap-2">
                    {canWrite && job.status === "done" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        loading={undoingJobId === job.id}
                        onClick={() => void handleUndoRecentJob(job.id)}
                      >
                        <UndoIcon aria-hidden="true" className="size-3.5" />
                        <span>Undo batch</span>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      render={<Link href={`/import/${job.id}`} />}
                    >
                      Open Centre
                      <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardPanel>
      </Card>
    </div>
  );
}
