"use client";

import { useMemo, useState, useTransition } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  ActivityRow,
  AuditChainCheckResult,
} from "@indisoftpro/services/automation";
import { formatDate } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { sanitizeCsvCell } from "@indisoftpro/ui/components/data-grid";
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
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { verifyActivitySequenceAction } from "../automation/actions";

function actionVariant(
  action: string,
): "success-light" | "info-light" | "warning-light" | "outline" {
  const lower = action.toLowerCase();
  if (lower.includes("create") || lower.includes("post"))
    return "success-light";
  if (lower.includes("update") || lower.includes("amend")) return "info-light";
  if (
    lower.includes("delete") ||
    lower.includes("reverse") ||
    lower.includes("cancel")
  ) {
    return "warning-light";
  }
  return "outline";
}

function humanizeField(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function summarizeChanges(row: ActivityRow): string {
  const raw = row.changes;
  if (!raw || typeof raw !== "object") {
    return `${row.action} on ${row.entityType}`;
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.summary === "string" && rec.summary.trim()) {
    return rec.summary;
  }
  const parts: string[] = [];
  for (const [k, v] of Object.entries(rec)) {
    if (k === "companyId" || k === "userId") continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const diff = v as {
        old?: unknown;
        from?: unknown;
        new?: unknown;
        to?: unknown;
      };
      const oldVal = diff.old ?? diff.from;
      const newVal = diff.new ?? diff.to;
      if (oldVal !== undefined || newVal !== undefined) {
        parts.push(
          `${humanizeField(k)}: ${String(oldVal ?? "empty")} -> ${String(newVal ?? "empty")}`,
        );
        continue;
      }
    }
    if (v !== null && v !== undefined && typeof v !== "object") {
      parts.push(`${humanizeField(k)}: ${String(v)}`);
    }
    if (parts.length >= 3) break;
  }
  return parts.length > 0
    ? parts.join(" · ")
    : `${row.action} ${row.entityType}`;
}

export function ActivityGrid({ rows }: { rows: ActivityRow[] }) {
  const columns = useMemo<ColumnDef<DataGridFeatures, ActivityRow, unknown>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="When" />
        ),
        cell: ({ row }) => formatDate(row.original.createdAt),
      },
      {
        id: "who",
        header: "Who",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs text-foreground">
            {row.original.userName ||
              row.original.userEmail ||
              row.original.userId.slice(0, 8)}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Action" />
        ),
        cell: ({ row }) => (
          <Badge variant={actionVariant(row.original.action)}>
            {row.original.action}
          </Badge>
        ),
      },
      {
        accessorKey: "entityType",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="What" />
        ),
      },
      {
        accessorKey: "entityId",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reference" />
        ),
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-muted-foreground">
            {row.original.entityId.slice(0, 8)}
          </span>
        ),
      },
      {
        id: "changes",
        header: "Details",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <span className="text-xs text-foreground">
              {summarizeChanges(row.original)}
            </span>
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">
                Raw JSON
              </summary>
              <pre className="mt-1 whitespace-pre-wrap break-words rounded-sm bg-muted/50 p-2 text-xs">
                {JSON.stringify(row.original.changes, null, 2)}
              </pre>
            </details>
          </div>
        ),
      },
    ],
    [],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.id,
  });

  const [isVerifying, startVerify] = useTransition();
  const [checkResult, setCheckResult] = useState<AuditChainCheckResult | null>(
    null,
  );
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const handleVerifySequence = () => {
    setVerifyError(null);
    startVerify(async () => {
      const res = await verifyActivitySequenceAction();
      if (!res.ok) {
        setVerifyError(res.error);
        return;
      }
      setCheckResult(res.data);
    });
  };

  const exportAuditCsv = () => {
    const header = "When,Who,Action,Entity Type,Entity ID,Summary,Raw Details";
    const body = rows.map((r) =>
      [
        r.createdAt,
        sanitizeCsvCell(r.userName || r.userEmail || r.userId || ""),
        sanitizeCsvCell(r.action),
        sanitizeCsvCell(r.entityType),
        r.entityId,
        sanitizeCsvCell(summarizeChanges(r)),
        `"${JSON.stringify(r.changes ?? {}).replaceAll('"', '""')}"`,
      ].join(","),
    );
    const blob = new Blob([[header, ...body].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "indisoftpro-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="success-light" size="xs">
            Append-only audit log
          </Badge>
          {verifyError ? (
            <span className="text-destructive" role="alert">
              {verifyError}
            </span>
          ) : checkResult ? (
            <span className="text-muted-foreground" role="status">
              Verified {checkResult.verifiedCount} entries (
              {checkResult.chronological ? "chronological" : "out-of-order"} ·
              DB trigger {checkResult.dbTriggerActive ? "active" : "checked"} at{" "}
              {new Date(checkResult.verifiedAt).toLocaleTimeString("en-IN")})
            </span>
          ) : (
            <span className="text-muted-foreground">
              {rows.length} recorded events
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isVerifying}
            onClick={handleVerifySequence}
          >
            {isVerifying ? "Verifying…" : "Verify sequence"}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={rows.length === 0}
            onClick={exportAuditCsv}
          >
            Export CSV
          </Button>
        </div>
      </div>
      <DataGrid
        table={table}
        recordCount={rows.length}
        emptyMessage="No changes match these filters. Clear them to see everything."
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
  );
}
