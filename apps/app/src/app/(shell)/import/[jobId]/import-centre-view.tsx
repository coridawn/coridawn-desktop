"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { formatINR } from "@indisoftpro/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowRightIcon,
  BoxesIcon,
  CheckIcon,
  DownloadIcon,
  FileTextIcon,
  InfoIcon,
  RefreshCwIcon,
  RocketIcon,
  ScaleIcon,
  SparklesIcon,
  TableIcon,
  Tick02Icon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import {
  assignQuarantinedRowGroupAction,
  exportImportQuarantineCsvAction,
  rollbackImportJobAction,
} from "../actions";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { AccountGroupPicker } from "@/components/patterns/account-group-picker";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@indisoftpro/ui/components/ui/progress";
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
import type { EntityKind, ImportSummary } from "@indisoftpro/kernel";
import { SceneHeader } from "@/components/shell/scene-header";
import { compareDecimalValues } from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

interface ImportCentreViewProps {
  jobId: string;
  accountGroups?: AccountGroupRow[];
  companyName: string;
  sourceType: string;
  sourceCompany: string | null;
  stage: string;
  status: string;
  role: string;
  canRun: boolean;
  lastError: string | null;
  summary: ImportSummary;
  labels: {
    entities: Record<EntityKind, string>;
    reasons: Record<string, string>;
  };
}

function statusVariant(
  status: string,
):
  | "success-light"
  | "warning-light"
  | "destructive-light"
  | "outline"
  | "info-light" {
  switch (status) {
    case "complete":
    case "done":
    case "matched":
      return "success-light";
    case "quarantined":
    case "needs_review":
    case "mismatch":
      return "warning-light";
    case "failed":
      return "destructive-light";
    case "staged":
    case "pending":
      return "info-light";
    default:
      return "outline";
  }
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
      <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {label}
      </span>
      <span className="font-semibold text-2xl tabular-nums">{value}</span>
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </div>
  );
}

export function ImportCentreView({
  jobId,
  accountGroups = [],
  companyName,
  sourceType,
  sourceCompany,
  stage,
  status,
  role,
  canRun,
  lastError,
  summary,
  labels,
}: ImportCentreViewProps) {
  const router = useRouter();
  const { ask } = useAiPanel();
  const [busy, setBusy] = useState<
    null | "run" | "retry" | "rollback" | "csv" | string
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const totals = useMemo(() => {
    const staged = summary.progress.reduce(
      (sum, row) => sum + row.sourceTotal,
      0,
    );
    const committed = summary.progress.reduce(
      (sum, row) => sum + row.committed,
      0,
    );
    const quarantined = summary.progress.reduce(
      (sum, row) => sum + row.quarantined,
      0,
    );
    const controlsMatched = summary.controls.filter(
      (c) => c.status === "matched",
    ).length;
    const controlsMismatched = summary.controls.length - controlsMatched;
    const percent = staged === 0 ? 0 : Math.round((committed / staged) * 100);
    // A company that exported masters but no vouchers imports opening balances only.
    // Saying so beats a green "0/0 balanced" tie-out that looks like a complete import.
    const voucherRow = summary.progress.find((row) => row.entity === "voucher");
    const dataComplete = stage === "review" || stage === "complete";
    const noVouchers =
      dataComplete &&
      summary.progress.length > 0 &&
      (voucherRow?.sourceTotal ?? 0) === 0;
    return {
      staged,
      committed,
      quarantined,
      controlsMatched,
      controlsMismatched,
      percent,
      noVouchers,
    };
  }, [stage, summary]);

  const handleExportQuarantineCsv = useCallback(async () => {
    setBusy("csv");
    setError(null);
    try {
      const res = await exportImportQuarantineCsvAction(jobId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const blob = new Blob([res.data.csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.data.filename;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(
        `Exported ${res.data.count} quarantined row(s) to ${res.data.filename}.`,
      );
    } finally {
      setBusy(null);
    }
  }, [jobId]);

  const handleRollbackBatch = useCallback(async () => {
    setBusy("rollback");
    setError(null);
    setNotice(null);
    try {
      const res = await rollbackImportJobAction(jobId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice(
        `Rolled back batch: reversed ${res.data.reversedVouchers} posted voucher(s), removed ${res.data.deletedDrafts} draft(s), ${res.data.removedAccounts} unreferenced account(s), ${res.data.removedItems} item(s).`,
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }, [jobId, router]);

  const handleFixWithIndi = useCallback(() => {
    const sample = summary.quarantine
      .slice(0, 5)
      .map(
        (q) =>
          `${q.entity} "${q.sourceName ?? q.id}" (${q.reasonCode ?? "UNKNOWN"}: ${q.reasonDetail ?? ""})`,
      )
      .join("; ");
    ask(
      `Help me resolve ${totals.quarantined} quarantined import rows in this Tally/BUSY batch: ${sample}`,
    );
  }, [ask, summary.quarantine, totals.quarantined]);

  const run = useCallback(async () => {
    setBusy("run");
    setError(null);
    try {
      const res = await fetch(`/api/import/${jobId}/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? `Import failed (HTTP ${res.status})`);
      } else {
        router.refresh();
      }
    } catch {
      setError(
        "Could not reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }, [jobId, router]);

  const retry = useCallback(
    async (stagingId?: string) => {
      setBusy(stagingId ?? "retry");
      setError(null);
      try {
        const res = await fetch(`/api/import/${jobId}/retry`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(stagingId ? { stagingId } : {}),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok)
          setError(json.error ?? `Retry failed (HTTP ${res.status})`);
        else router.refresh();
      } catch {
        setError(
          "Could not reach the server. Check your connection and try again.",
        );
      } finally {
        setBusy(null);
      }
    },
    [jobId, router],
  );

  const assignGroupAndRetry = useCallback(
    async (stagingId: string, groupId: string) => {
      if (!groupId) return;
      setBusy(stagingId);
      setError(null);
      setNotice(null);
      try {
        const res = await assignQuarantinedRowGroupAction({
          jobId,
          stagingId,
          groupId,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setNotice(
          `Assigned group "${res.data.groupName}" — re-running import check.`,
        );
        const retryRes = await fetch(`/api/import/${jobId}/retry`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stagingId }),
        });
        if (!retryRes.ok) {
          const json = (await retryRes.json().catch(() => ({}))) as {
            error?: string;
          };
          setError(json.error ?? `Retry failed (HTTP ${retryRes.status})`);
          return;
        }
        router.refresh();
      } catch {
        setError("Could not assign group to quarantined record.");
      } finally {
        setBusy(null);
      }
    },
    [jobId, router],
  );

  const hasData =
    summary.progress.some((row) => row.sourceTotal > 0) || totals.committed > 0;
  const awaitingBridge = stage === "awaiting_data" && !hasData;
  const readyToRun = hasData && totals.committed === 0;

  const progressColumns = useMemo<
    ColumnDef<DataGridFeatures, ImportSummary["progress"][number], unknown>[]
  >(
    () => [
      {
        accessorKey: "entity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Record type" />
        ),
        cell: ({ row }) =>
          labels.entities[row.original.entity] ?? row.original.entity,
      },
      {
        accessorKey: "sourceTotal",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Received" />
        ),
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "committed",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Committed" />
        ),
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "quarantined",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Quarantined" />
        ),
        cell: ({ row }) =>
          row.original.quarantined > 0 ? (
            <Badge variant="warning-light">{row.original.quarantined}</Badge>
          ) : (
            row.original.quarantined
          ),
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (
          <Badge variant={statusVariant(row.original.status)}>
            {row.original.status.replace(/_/g, " ")}
          </Badge>
        ),
      },
    ],
    [labels.entities],
  );
  const progressTable = useTable({
    features: dataGridFeatures,
    data: summary.progress,
    columns: progressColumns,
    getRowId: (row) => row.entity,
    initialState: { pagination: { pageIndex: 0, pageSize: 25 } },
  });

  const controlColumns = useMemo<
    ColumnDef<DataGridFeatures, ImportSummary["controls"][number], unknown>[]
  >(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Check" />
        ),
        cell: ({ row }) => (
          <div className="font-medium">
            {row.original.name.startsWith("ledger:")
              ? row.original.name.slice("ledger:".length)
              : row.original.name.replace("control:", "").replace(/_/g, " ")}
            <span className="ms-2 text-muted-foreground text-xs">
              {row.original.kind}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "source",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Tally" />
        ),
        cell: ({ row }) => formatINR(row.original.source),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "imported",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Indisoftpro" />
        ),
        cell: ({ row }) => formatINR(row.original.imported),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "difference",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Difference" />
        ),
        cell: ({ row }) => formatINR(row.original.difference),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Result" />
        ),
        cell: ({ row }) => (
          <Badge variant={statusVariant(row.original.status)}>
            {row.original.status === "matched" ? (
              <>
                <Tick02Icon aria-hidden="true" /> matched
              </>
            ) : (
              row.original.status
            )}
          </Badge>
        ),
      },
    ],
    [],
  );
  const controlTable = useTable({
    features: dataGridFeatures,
    data: summary.controls,
    columns: controlColumns,
    getRowId: (row) => row.name,
  });

  const quarantineColumns = useMemo<
    ColumnDef<DataGridFeatures, ImportSummary["quarantine"][number], unknown>[]
  >(
    () => [
      {
        accessorKey: "sourceName",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Record" />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{row.original.sourceName ?? "—"}</span>
        ),
      },
      {
        accessorKey: "entity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Record type" />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs">
            {labels.entities[row.original.entity as EntityKind] ??
              row.original.entity}
          </span>
        ),
      },
      {
        id: "reason",
        accessorFn: (row) =>
          `${row.reasonCode ?? "UNKNOWN"} ${row.reasonDetail ?? ""}`,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reason" />
        ),
        cell: ({ row }) => (
          <>
            <Badge variant="warning-light">
              {row.original.reasonCode ?? "UNKNOWN"}
            </Badge>
            <p className="mt-1 text-muted-foreground text-xs">
              {row.original.reasonDetail ??
                labels.reasons[row.original.reasonCode ?? ""] ??
                "No detail was recorded for this record."}
            </p>
          </>
        ),
      },
      {
        id: "action",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Action" />
        ),
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          const needsGroupPicker =
            accountGroups.length > 0 &&
            (item.entity === "account" ||
              item.entity === "account_group" ||
              item.reasonCode === "UNMAPPED_GROUP" ||
              item.reasonCode === "UNKNOWN_PARENT_GROUP" ||
              item.reasonCode === "PARTY_GROUP_MISMATCH");

          return (
            <div className="flex flex-wrap items-center gap-2">
              {needsGroupPicker && canRun && (
                <div className="w-64">
                  <AccountGroupPicker
                    groups={accountGroups}
                    value=""
                    placeholder="Assign group & stage…"
                    disabled={busy !== null || !online}
                    onValueChange={(groupId) => {
                      if (groupId) {
                        void assignGroupAndRetry(item.id, groupId);
                      }
                    }}
                  />
                </div>
              )}
              <Button
                type="button"
                disabled={busy !== null || !online || !canRun}
                onClick={() => retry(item.id)}
                size="sm"
                variant="outline"
              >
                {busy === item.id && (
                  <RefreshCwIcon className="animate-spin" aria-hidden="true" />
                )}
                Retry
              </Button>
            </div>
          );
        },
      },
    ],
    [
      accountGroups,
      assignGroupAndRetry,
      busy,
      canRun,
      labels.entities,
      labels.reasons,
      online,
      retry,
    ],
  );
  const quarantineTable = useTable({
    features: dataGridFeatures,
    data: summary.quarantine,
    columns: quarantineColumns,
    getRowId: (row) => row.id,
  });

  return (
    <main className="flex flex-col gap-4 px-5 py-4">
      <SceneHeader
        actions={
          <div className="flex items-center gap-2">
            <Button
              aria-label="Refresh import status"
              disabled={busy !== null || !online}
              onClick={() => router.refresh()}
              size="icon-sm"
              variant="chunky"
            >
              <RefreshCwIcon
                className={busy === "refresh" ? "animate-spin" : undefined}
                aria-hidden="true"
              />
            </Button>
            {totals.quarantined > 0 && (
              <>
                <Button
                  disabled={busy !== null}
                  onClick={() => void handleExportQuarantineCsv()}
                  size="sm"
                  variant="outline"
                >
                  <DownloadIcon aria-hidden="true" />
                  Export errors CSV
                </Button>
                <Button
                  disabled={busy !== null}
                  onClick={handleFixWithIndi}
                  size="sm"
                  variant="outline"
                >
                  <SparklesIcon aria-hidden="true" />
                  Fix with Indi
                </Button>
                <Button
                  disabled={busy !== null || !online || !canRun}
                  onClick={() => retry()}
                  size="sm"
                  variant="outline"
                >
                  {busy === "retry" && (
                    <RefreshCwIcon
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  Retry {totals.quarantined} quarantined
                </Button>
              </>
            )}
            {canRun && totals.committed > 0 && status !== "rolled_back" && (
              <Button
                disabled={busy !== null || !online}
                onClick={() => void handleRollbackBatch()}
                size="sm"
                variant="outline"
              >
                {busy === "rollback" ? "Rolling back…" : "Rollback batch"}
              </Button>
            )}
            <Button
              disabled={busy !== null || !online || !canRun || !hasData}
              onClick={run}
              size="sm"
              variant="solid"
            >
              <RocketIcon aria-hidden="true" />
              {busy === "run"
                ? "Importing…"
                : totals.committed > 0
                  ? "Run import again"
                  : "Start import"}
            </Button>
          </div>
        }
        description={`${companyName}${sourceCompany ? ` · from ${sourceCompany}` : ""} · source ${sourceType.replace(/_/g, " ")}`}
        icon={<BoxesIcon aria-hidden="true" className="size-5 text-primary" />}
        title="Tally import centre"
      />

      {!online && (
        <Alert variant="warning">
          <InfoIcon aria-hidden="true" />
          <AlertTitle>You are offline</AlertTitle>
          <AlertDescription>
            Import actions are paused until your connection returns. Nothing is
            lost — staged data stays on the server.
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="error">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert variant="success">
          <CheckIcon aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {lastError && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>Last import reported a problem</AlertTitle>
          <AlertDescription>{lastError}</AlertDescription>
        </Alert>
      )}

      {!canRun && (
        <Alert variant="info">
          <InfoIcon aria-hidden="true" />
          <AlertTitle>Read-only view</AlertTitle>
          <AlertDescription>
            Your role is {role}. An owner or admin has to run or retry the
            import.
          </AlertDescription>
        </Alert>
      )}

      {awaitingBridge && (
        <Alert variant="info">
          <FileTextIcon aria-hidden="true" />
          <AlertTitle>Waiting for Tally data</AlertTitle>
          <AlertDescription>
            The bridge has not sent anything yet. Keep TallyPrime open with the
            company loaded; the bridge uploads each collection as soon as it is
            exported.
          </AlertDescription>
        </Alert>
      )}

      {totals.noVouchers && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>No vouchers in this Tally company</AlertTitle>
          <AlertDescription>
            Tally exported the masters but no vouchers for the period, so this
            import carries opening balances only. If the company has
            transactions, check the export period and make sure the company is
            open in TallyPrime.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          hint={`${totals.percent}% committed`}
          label="Records received"
          value={String(totals.staged)}
        />
        <Stat
          hint={
            totals.staged > 0
              ? `${totals.staged - totals.committed} left`
              : "nothing staged yet"
          }
          label="Committed"
          value={String(totals.committed)}
        />
        <Stat
          hint={
            totals.quarantined > 0
              ? "needs review before go-live"
              : "nothing dropped"
          }
          label="Quarantined"
          value={String(totals.quarantined)}
        />
        <Stat
          hint={
            summary.controls.length === 0
              ? "run the import to tie out"
              : `${totals.controlsMatched} matched · ${totals.controlsMismatched} mismatched`
          }
          label="Control checks"
          value={
            summary.controls.length === 0
              ? "—"
              : `${totals.controlsMatched}/${summary.controls.length}`
          }
        />
      </div>

      <div className="flex flex-col gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium text-sm">Overall progress</span>
          <Badge variant={statusVariant(status)}>
            {status.replace(/_/g, " ")}
          </Badge>
        </div>
        <Progress aria-label="Import progress" value={totals.percent}>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
        <span className="text-muted-foreground text-xs">
          Stage: {stage.replace(/_/g, " ")}. Progress counts staged records, not
          files.
        </span>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-sm">
          <TableIcon aria-hidden="true" className="size-4 text-primary" />
          Per-record-type status
        </h2>
        {summary.progress.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-lg border bg-card p-8 text-center">
            <TableIcon
              aria-hidden="true"
              className="size-5 text-muted-foreground"
            />
            <span className="font-medium text-sm">No records staged yet</span>
            <span className="text-muted-foreground text-xs">
              Groups, ledgers, units, stock, cost centres, voucher types and
              vouchers appear here per type as the bridge (or your XML export)
              arrives.
            </span>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <DataGrid
              table={progressTable}
              recordCount={summary.progress.length}
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                columnsResizable: true,
                columnsVisibility: false,
              }}
            >
              <DataGridContainer>
                <DataGridScrollArea>
                  <DataGridTable />
                </DataGridScrollArea>
              </DataGridContainer>
              <div className="border-t border-border px-3.5">
                <DataGridPagination />
              </div>
            </DataGrid>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-sm">
          <ScaleIcon aria-hidden="true" className="size-4 text-primary" />
          Tie-out against Tally
        </h2>
        {summary.controls.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-lg border bg-card p-8 text-center">
            <ScaleIcon
              aria-hidden="true"
              className="size-5 text-muted-foreground"
            />
            <span className="font-medium text-sm">No tie-out yet</span>
            <span className="text-muted-foreground text-xs">
              After a run, voucher counts, debit and credit totals, inventory
              lines and every ledger's closing balance are compared with the
              values Tally exported.
            </span>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <DataGrid
              table={controlTable}
              recordCount={summary.controls.length}
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                columnsResizable: true,
                columnsVisibility: false,
              }}
            >
              <DataGridContainer>
                <DataGridScrollArea>
                  <DataGridTable />
                </DataGridScrollArea>
              </DataGridContainer>
              <div className="border-t border-border px-3.5">
                <DataGridPagination />
              </div>
            </DataGrid>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-sm">
            <TriangleAlertIcon
              aria-hidden="true"
              className="size-4 text-warning"
            />
            Needs review ({totals.quarantined})
          </h2>
          <span className="text-muted-foreground text-xs">
            Quarantined records are kept with their raw Tally payload; nothing
            is deleted.
          </span>
        </div>
        {summary.quarantine.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-lg border bg-card p-8 text-center">
            <CheckIcon aria-hidden="true" className="size-5 text-success" />
            <span className="font-medium text-sm">Nothing quarantined</span>
            <span className="text-muted-foreground text-xs">
              {hasData
                ? "Every staged record either landed in the books or matched a duplicate."
                : "Records that cannot be mapped will show up here with a reason code."}
            </span>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <DataGrid
              table={quarantineTable}
              recordCount={summary.quarantine.length}
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                columnsResizable: true,
                columnsVisibility: false,
              }}
            >
              <DataGridContainer>
                <DataGridScrollArea>
                  <DataGridTable />
                </DataGridScrollArea>
              </DataGridContainer>
              <div className="border-t border-border px-3.5">
                <DataGridPagination />
              </div>
            </DataGrid>
          </div>
        )}
      </section>

      {readyToRun && canRun && (
        <Alert variant="success">
          <ArrowRightIcon aria-hidden="true" />
          <AlertTitle>Data received — ready to commit</AlertTitle>
          <AlertDescription>
            Import runs inside one transaction per job. If it stops, run it
            again: records already committed are matched by Tally GUID or name
            and are never duplicated.
          </AlertDescription>
        </Alert>
      )}
    </main>
  );
}
