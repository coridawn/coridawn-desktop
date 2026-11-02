"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@indisoftpro/i18n";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import {
  ArrowRightIcon,
  BoxesIcon,
  CheckIcon,
  FileTextIcon,
  InfoIcon,
  RefreshCwIcon,
  RocketIcon,
  ScaleIcon,
  TableIcon,
  Tick02Icon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@indisoftpro/ui/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import type { EntityKind, ImportSummary } from "@indisoftpro/kernel";
import { SceneHeader } from "@/components/shell/scene-header";

interface ImportCentreViewProps {
  jobId: string;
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
): "success" | "warning" | "error" | "secondary" | "info" {
  switch (status) {
    case "complete":
    case "done":
    case "matched":
      return "success";
    case "quarantined":
    case "needs_review":
    case "mismatch":
      return "warning";
    case "failed":
      return "error";
    case "staged":
    case "pending":
      return "info";
    default:
      return "secondary";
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
    <Card className="py-0">
      <CardPanel className="flex flex-col gap-1 p-4">
        <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
          {label}
        </span>
        <span className="font-semibold text-2xl tabular-nums">{value}</span>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </CardPanel>
    </Card>
  );
}

export function ImportCentreView({
  jobId,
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
  const [busy, setBusy] = useState<null | "run" | "retry" | string>(null);
  const [error, setError] = useState<string | null>(null);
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

  const hasData =
    summary.progress.some((row) => row.sourceTotal > 0) || totals.committed > 0;
  const awaitingBridge = stage === "awaiting_data" && !hasData;
  const readyToRun = hasData && totals.committed === 0;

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
              <Button
                disabled={busy !== null || !online || !canRun}
                onClick={() => retry()}
                size="sm"
                variant="outline"
              >
                {busy === "retry" && (
                  <RefreshCwIcon className="animate-spin" aria-hidden="true" />
                )}
                Retry {totals.quarantined} quarantined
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

      <Card className="py-0">
        <CardPanel className="flex flex-col gap-2 p-4">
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
            Stage: {stage.replace(/_/g, " ")}. Progress counts staged records,
            not files.
          </span>
        </CardPanel>
      </Card>

      <section className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-sm">
          <TableIcon aria-hidden="true" className="size-4 text-primary" />
          Per-record-type status
        </h2>
        {summary.progress.length === 0 ? (
          <Card className="py-0">
            <CardPanel className="flex flex-col items-center gap-1 p-8 text-center">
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
            </CardPanel>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Record type</TableHead>
                  <TableHead className="text-end">Received</TableHead>
                  <TableHead className="text-end">Committed</TableHead>
                  <TableHead className="text-end">Quarantined</TableHead>
                  <TableHead className="pe-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.progress.map((row) => (
                  <TableRow key={row.entity}>
                    <TableCell className="ps-4 font-medium">
                      {labels.entities[row.entity] ?? row.entity}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {row.sourceTotal}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {row.committed}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {row.quarantined > 0 ? (
                        <Badge variant="warning">{row.quarantined}</Badge>
                      ) : (
                        row.quarantined
                      )}
                    </TableCell>
                    <TableCell className="pe-4">
                      <Badge variant={statusVariant(row.status)}>
                        {row.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-sm">
          <ScaleIcon aria-hidden="true" className="size-4 text-primary" />
          Tie-out against Tally
        </h2>
        {summary.controls.length === 0 ? (
          <Card className="py-0">
            <CardPanel className="flex flex-col items-center gap-1 p-8 text-center">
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
            </CardPanel>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Check</TableHead>
                  <TableHead className="text-end">Tally</TableHead>
                  <TableHead className="text-end">Indisoftpro</TableHead>
                  <TableHead className="text-end">Difference</TableHead>
                  <TableHead className="pe-4">Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.controls.map((control) => (
                  <TableRow key={control.name}>
                    <TableCell className="ps-4 font-medium">
                      {control.name.startsWith("ledger:")
                        ? control.name.slice("ledger:".length)
                        : control.name
                            .replace("control:", "")
                            .replace(/_/g, " ")}
                      <span className="ms-2 text-muted-foreground text-xs">
                        {control.kind}
                      </span>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatINR(control.source)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatINR(control.imported)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatINR(control.difference)}
                    </TableCell>
                    <TableCell className="pe-4">
                      <Badge variant={statusVariant(control.status)}>
                        {control.status === "matched" ? (
                          <>
                            <Tick02Icon aria-hidden="true" /> matched
                          </>
                        ) : (
                          control.status
                        )}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
          <Card className="py-0">
            <CardPanel className="flex flex-col items-center gap-1 p-8 text-center">
              <CheckIcon aria-hidden="true" className="size-5 text-success" />
              <span className="font-medium text-sm">Nothing quarantined</span>
              <span className="text-muted-foreground text-xs">
                {hasData
                  ? "Every staged record either landed in the books or matched a duplicate."
                  : "Records that cannot be mapped will show up here with a reason code."}
              </span>
            </CardPanel>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Record</TableHead>
                  <TableHead>Record type</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="pe-4 text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.quarantine.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="ps-4 font-medium">
                      {row.sourceName ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {labels.entities[row.entity as EntityKind] ?? row.entity}
                    </TableCell>
                    <TableCell className="max-w-md">
                      <Badge variant="warning">
                        {row.reasonCode ?? "UNKNOWN"}
                      </Badge>
                      <p className="mt-1 text-muted-foreground text-xs">
                        {row.reasonDetail ??
                          labels.reasons[row.reasonCode ?? ""] ??
                          "No detail was recorded for this record."}
                      </p>
                    </TableCell>
                    <TableCell className="pe-4 text-end">
                      <Button
                        disabled={busy !== null || !online || !canRun}
                        onClick={() => retry(row.id)}
                        size="sm"
                        variant="outline"
                      >
                        {busy === row.id && (
                          <RefreshCwIcon
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        Retry
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
