"use client";

import { useMemo, useState, useTransition } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  ActivityRow,
  AuditChainCheckResult,
} from "@coridawn/services/automation";
import { formatDate } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { sanitizeCsvCell } from "@coridawn/ui/components/data-grid";
import { DataToolbar } from "@coridawn/ui/components/patterns/data-toolbar";
import {
  EntityCell,
  isRawUuidLike,
} from "@coridawn/ui/components/patterns/entity-cell";
import type {
  ActiveFilter,
  FilterFieldDef,
} from "@coridawn/ui/components/ui/filters";
import { filterRowsByQuery } from "@coridawn/ui/lib/table-query";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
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

function extractReadableReference(row: ActivityRow): string {
  const raw = row.changes;
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    for (const key of [
      "voucherNumber",
      "poNumber",
      "grnNumber",
      "code",
      "name",
      "email",
      "handle",
    ]) {
      const val = rec[key];
      if (typeof val === "string" && val.trim() && !isRawUuidLike(val)) {
        return val.trim();
      }
    }
  }
  return row.entityType
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function sanitizeJsonValue(val: unknown): unknown {
  if (typeof val === "string") {
    return isRawUuidLike(val) ? "[id]" : val;
  }
  if (Array.isArray(val)) return val.map(sanitizeJsonValue);
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === "companyId" || k === "userId") continue;
      out[k] = sanitizeJsonValue(v);
    }
    return out;
  }
  return val;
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
    if (k === "companyId" || k === "userId" || k.endsWith("Id")) continue;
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
      const str = String(v);
      if (!isRawUuidLike(str)) {
        parts.push(`${humanizeField(k)}: ${str}`);
      }
    }
    if (parts.length >= 3) break;
  }
  return parts.length > 0
    ? parts.join(" · ")
    : `${row.action} ${row.entityType}`;
}

export function ActivityGrid({ rows }: { rows: ActivityRow[] }) {
  const [search, setSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);

  const filterFields = useMemo<FilterFieldDef[]>(() => {
    const entityTypes = Array.from(
      new Set(rows.map((r) => r.entityType).filter(Boolean)),
    ).sort();
    return [
      {
        id: "entityType",
        label: "Record type",
        type: "enum",
        options: entityTypes.map((et) => ({
          value: et,
          label: humanizeField(et),
        })),
      },
      { id: "userName", label: "Person", type: "text" },
      { id: "userEmail", label: "Email", type: "text" },
      { id: "action", label: "Action", type: "text" },
      { id: "reference", label: "Reference", type: "text" },
      { id: "summary", label: "Change summary", type: "text" },
      { id: "createdAt", label: "Date", type: "date" },
    ];
  }, [rows]);

  const filteredRows = useMemo(() => {
    return filterRowsByQuery(
      rows,
      search,
      filterFields,
      activeFilters,
      (row, fieldId) => {
        switch (fieldId) {
          case "entityType":
            return row.entityType;
          case "userName":
            return row.userName ?? "";
          case "userEmail":
            return row.userEmail ?? "";
          case "action":
            return row.action;
          case "reference":
            return extractReadableReference(row);
          case "summary":
            return summarizeChanges(row);
          case "createdAt":
            return row.createdAt;
          default:
            return "";
        }
      },
    );
  }, [rows, search, activeFilters, filterFields]);

  const columns = useMemo<ColumnDef<DataGridFeatures, ActivityRow, unknown>[]>(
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
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="When" />
        ),
        cell: ({ row }) => formatDate(row.original.createdAt),
      },
      {
        id: "who",
        accessorFn: (row) => row.userName || row.userEmail || "System",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Who" />
        ),
        cell: ({ row }) => (
          <EntityCell
            name={row.original.userName || row.original.userEmail}
            secondary={
              row.original.userName ? row.original.userEmail : undefined
            }
            fallback="System"
            showAvatar
          />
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
        cell: ({ row }) => (
          <span className="text-xs text-foreground">
            {humanizeField(row.original.entityType)}
          </span>
        ),
      },
      {
        id: "reference",
        accessorFn: (row) => extractReadableReference(row),
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reference" />
        ),
        cell: ({ row }) => (
          <span className="tabular-nums text-xs font-medium text-foreground">
            {extractReadableReference(row.original)}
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
                Structured log
              </summary>
              <pre className="mt-1 whitespace-pre-wrap break-words rounded-sm bg-muted/50 p-2 text-xs">
                {JSON.stringify(
                  sanitizeJsonValue(row.original.changes),
                  null,
                  2,
                )}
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
    data: filteredRows,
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
    const header = "When,Who,Action,Entity Type,Reference,Summary";
    const body = filteredRows.map((r) =>
      [
        r.createdAt,
        sanitizeCsvCell(r.userName || r.userEmail || "System"),
        sanitizeCsvCell(r.action),
        sanitizeCsvCell(humanizeField(r.entityType)),
        sanitizeCsvCell(extractReadableReference(r)),
        sanitizeCsvCell(summarizeChanges(r)),
      ].join(","),
    );
    const blob = new Blob([[header, ...body].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "coridawn-audit-log.csv";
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
              {filteredRows.length} recorded events
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isVerifying}
            onClick={handleVerifySequence}
            loading={isVerifying}
          >
            Verify sequence
          </Button>
        </div>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by person, action, voucher or summary..."
        filterFields={filterFields}
        activeFilters={activeFilters}
        onFiltersChange={setActiveFilters}
        onExportCsv={filteredRows.length > 0 ? exportAuditCsv : undefined}
      />

      <DataGrid
        table={table}
        recordCount={filteredRows.length}
        emptyMessage="No changes match these filters. Clear them to see everything."
        tableLayout={{
          ...RECORD_TABLE_LAYOUT,
          columnsResizable: true,
          columnsVisibility: false,
        }}
      >
        {filteredRows.length === 0 ? (
          <div className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl bg-card py-12 text-center shadow-container">
            <Illustration name="audit-trail-empty" size="md" />
            <p className="text-sm font-medium text-foreground">
              No audit events match this view
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Clear active filters to review the chronological audit trail.
            </p>
          </div>
        ) : (
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        )}
        <div className="border-t border-border px-3.5">
          <DataGridPagination />
        </div>
      </DataGrid>
    </div>
  );
}
