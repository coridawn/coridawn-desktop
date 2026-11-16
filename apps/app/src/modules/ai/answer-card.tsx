"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  formatToolLabel,
  stripDuplicateMarkdownTables,
  type AnswerEnvelope,
  type Fact,
  type InsightBlock,
} from "@indisoftpro/ai";
import {
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { serializeFormulaSafeCsv } from "@indisoftpro/ui/lib/table-query";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Code } from "@indisoftpro/ui/components/ui/code";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  confirmAiNoteAction,
} from "@/app/(shell)/assistant/actions";
import { StreamingText } from "@/components/assistant/streaming-text";
import { MessageActions } from "@/components/ai-elements/message";
import { GradientPlanCard } from "@/components/assistant/cards/gradient-plan-card";
import { KpiCard } from "@/components/assistant/cards/kpi-card";
import { DraftConfirmationCard } from "@/components/assistant/cards/draft-confirmation-card";
import {
  GenerativeReportCard,
  NavigationActionCard,
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@indisoftpro/ui/components/ai";

export type ToolTrace = {
  id: string;
  tool: string;
  input?: Record<string, unknown>;
  status: "ok" | "failed" | "refused";
  error: string | null;
  elapsedMs?: number;
};

const TOOL_LABELS: Record<string, string> = {
  get_summary: "Checked sales, spending and what is owed",
  get_dashboard_kpis: "Read business KPIs from the books",
  get_receivables: "Checked who owes money",
  get_payables: "Checked who you owe",
  get_sales: "Checked sales",
  get_expenses: "Checked spending",
  get_profit_and_loss: "Checked income and spending",
  get_balance_sheet: "Checked what the business owns and owes",
  get_report: "Generated accounting report",
  get_ledger: "Read one account's history",
  get_party_statement: "Read party statement and closing balance",
  get_stock_levels: "Checked stock in hand",
  get_stock_position: "Checked stock valuation and quantities",
  get_low_stock: "Checked low stock",
  find_party: "Looked up a customer or supplier",
  list_parties: "Listed parties from the books",
  find_item: "Looked up an item",
  list_items: "Listed catalogue items",
  search_entries: "Searched accounting entries",
  get_entry: "Inspected entry lines and totals",
  list_overdue: "Checked bills past their due date",
  compare_periods: "Compared two periods",
  top_n: "Ranked top records from the books",
  find_anomalies: "Scanned books for anomalies",
  portfolio_summary: "Read every business you belong to",
  draft_entry: "Prepared a draft entry",
  create_draft_entry: "Prepared a draft entry",
  prepare_reminder_draft: "Prepared a payment reminder draft",
  explain_figure: "Listed the entries behind this figure",
  get_business_snapshot: "Compiled live business KPI snapshot",
  generate_financial_report: "Generated financial report",
  search_accounting_records: "Searched company accounting records",
  navigate_to_page: "Located verified workspace screen",
};

function factValue(fact: Fact) {
  if (fact.kind === "money") return <Money value={fact.value} tabular />;
  if (fact.kind === "quantity") return <Quantity value={fact.value} />;
  const mainNode = fact.href ? (
    <Link
      href={fact.href}
      className="font-medium text-foreground underline decoration-border-strong underline-offset-2 transition-colors hover:text-primary"
    >
      {fact.value}
    </Link>
  ) : (
    <span className="font-medium text-foreground">{fact.value}</span>
  );

  if (fact.subLabel) {
    return (
      <div className="flex min-w-0 flex-col gap-0.5">
        {mainNode}
        <span className="truncate text-xs text-muted-foreground">
          {fact.subLabel}
        </span>
      </div>
    );
  }
  return mainNode;
}

function downloadBlob(filename: string, content: string, mimeType = "text/csv;charset=utf-8") {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function InteractiveTableBlock({
  block,
}: {
  block: Extract<InsightBlock, { kind: "table" }>;
}) {
  const router = useRouter();
  const [filterText, setFilterText] = useState("");
  const [copiedTable, setCopiedTable] = useState(false);

  type RowItem = {
    id: string;
    cells: Fact[];
    href?: string;
  };

  const allRows: RowItem[] = React.useMemo(
    () =>
      block.rows.map((r, idx) => ({
        id: `row-${idx}`,
        cells: r.cells,
        href: r.href ?? r.cells.find((c) => c.href)?.href,
      })),
    [block.rows],
  );

  const filteredRows = React.useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((row) =>
      row.cells.some((c) => c.value.toLowerCase().includes(q)),
    );
  }, [allRows, filterText]);

  const columns = React.useMemo<ColumnDef<DataGridFeatures, RowItem, unknown>[]>(
    () =>
      block.columns.map((colName, colIdx) => {
        const sampleKind = block.rows[0]?.cells[colIdx]?.kind;
        const isMoney = sampleKind === "money";
        const isNumeric = isMoney || sampleKind === "quantity" || sampleKind === "count";
        return {
          id: `col-${colIdx}`,
          accessorFn: (row) => row.cells[colIdx]?.value ?? "",
          header: ({ column }) => (
            <DataGridColumnHeader
              column={column}
              title={colName}
              visibility
            />
          ),
          enableSorting: true,
          sortFn:
            isMoney || isNumeric
              ? (rowA, rowB, columnId) => {
                  const left = rowA.getValue<string>(columnId);
                  const right = rowB.getValue<string>(columnId);
                  try {
                    return new Decimal(left || "0").comparedTo(
                      new Decimal(right || "0"),
                    );
                  } catch {
                    return (left ?? "").localeCompare(right ?? "", "en-IN", {
                      numeric: true,
                      sensitivity: "base",
                    });
                  }
                }
              : "alphanumeric",
          cell: ({ row }) => {
            const cell = row.original.cells[colIdx];
            if (!cell) return "—";
            return factValue(cell);
          },
          meta: {
            headerTitle: colName,
            headerClassName: isNumeric
              ? "px-2 text-right text-xs tabular-nums"
              : "px-2 text-xs",
            cellClassName: isNumeric
              ? "px-2 py-1.5 text-right text-xs tabular-nums whitespace-nowrap"
              : "px-2 py-1.5 text-xs",
          },
        };
      }),
    [block.columns, block.rows],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: filteredRows,
    columns,
    getRowId: (row) => row.id,
    enableMultiSort: true,
  });
  const visibleRows = table.getRowModel().rows.map((row) => row.original);
  const unitNoun = block.caption.toLowerCase().includes("invoice")
    ? visibleRows.length === 1
      ? "invoice"
      : "invoices"
    : "rows";
  const footerContent = block.columns.some(
    (_, index) => block.rows[0]?.cells[index]?.kind === "money",
  ) ? (
    <DataGridTableFootRow>
      {table.getVisibleLeafColumns().map((column, visibleIndex) => {
        const index = Number(column.id.replace("col-", ""));
        if (block.rows[0]?.cells[index]?.kind !== "money") {
          return (
            <DataGridTableFootRowCell key={column.id} className="font-semibold text-foreground">
              {visibleIndex === 0
                ? `Total (${visibleRows.length} ${unitNoun})`
                : null}
            </DataGridTableFootRowCell>
          );
        }
        const total = visibleRows.reduce(
          (sum, row) =>
            sum.plus(row.cells[index]?.value ?? "0"),
          new Decimal(0),
        );
        return (
          <DataGridTableFootRowCell
            key={column.id}
            className="text-right font-semibold text-foreground tabular-nums"
          >
            <Money value={total.toFixed(2)} tabular />
          </DataGridTableFootRowCell>
        );
      })}
    </DataGridTableFootRow>
  ) : undefined;

  const exportCsv = () => {
    const csv = serializeFormulaSafeCsv(
      block.columns,
      filteredRows.map((r) => r.cells.map((c) => c.value)),
    );
    downloadBlob(`${block.caption.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "table"}.csv`, csv);
  };

  const copyTable = async () => {
    try {
      const csv = serializeFormulaSafeCsv(
        block.columns,
        filteredRows.map((r) => r.cells.map((c) => c.value)),
      );
      await navigator.clipboard.writeText(csv);
      setCopiedTable(true);
      setTimeout(() => setCopiedTable(false), 1800);
    } catch {
      setCopiedTable(false);
    }
  };

  return (
    <div
      data-testid="assistant-interactive-table"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-xs font-semibold text-foreground">{block.caption}</p>
        <div className="flex flex-wrap items-center gap-1">
          {allRows.length > 4 && (
            <Input
              aria-label={`Filter ${block.caption}`}
              placeholder="Filter rows…"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              size="sm"
              className="w-28 text-xs"
            />
          )}
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={copyTable}
            aria-label="Copy table CSV"
          >
            {copiedTable ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            <span>{copiedTable ? "Copied" : "Copy"}</span>
          </Button>
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={exportCsv}
            aria-label="Export table CSV"
          >
            <DownloadIcon className="size-3.5" />
            <span>Export CSV</span>
          </Button>
          <Button
            size="xs"
            variant="secondary"
            render={<Link href={block.reportHref ?? "/reports"} />}
          >
            <ExternalLinkIcon className="size-3.5" />
            <span>Open as report</span>
          </Button>
        </div>
      </div>

      <DataGridContainer>
        <DataGrid
          table={table}
          recordCount={filteredRows.length}
          onRowClick={(row) => {
            if (row.href) router.push(row.href);
          }}
          emptyMessage={
            filterText.trim()
              ? "No records match your search."
              : "No records found."
          }
          tableLayout={{
            dense: true,
            rowBorder: true,
            headerBackground: true,
            headerBorder: true,
            headerSticky: true,
            columnsVisibility: true,
            columnsResizable: true,
            columnsPinnable: true,
            columnsMovable: true,
            cellSelection: true,
          }}
        >
          <DataGridTable footerContent={footerContent} />
        </DataGrid>
      </DataGridContainer>
    </div>
  );
}

export function InteractiveChartBlock({
  block,
}: {
  block: Extract<InsightBlock, { kind: "chart" }>;
}) {
  const [showTextAlt, setShowTextAlt] = useState(false);
  const [pinned, setPinned] = useState(false);

  const numericPoints = React.useMemo(() => {
    const parsed = block.points.map((pt) => {
      const n = Number(String(pt.value).replace(/,/g, ""));
      return {
        ...pt,
        num: Number.isFinite(n) ? Math.max(0, n) : 0,
      };
    });
    const maxVal = Math.max(1, ...parsed.map((p) => p.num));
    const totalVal = Math.max(1, parsed.reduce((acc, p) => acc + p.num, 0));
    return parsed.map((p) => ({
      ...p,
      pctOfMax: Math.round((p.num / maxVal) * 100),
      pctOfTotal: Math.round((p.num / totalVal) * 100),
    }));
  }, [block.points]);

  const exportChartCsv = () => {
    const csv = serializeFormulaSafeCsv(
      ["Label", block.unit === "money" ? "Amount" : "Value"],
      block.points.map((pt) => [pt.label, pt.value]),
    );
    downloadBlob(`${block.caption.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "chart"}.csv`, csv);
  };

  const pinToHome = () => {
    try {
      const existing = JSON.parse(localStorage.getItem("indisoftpro_pinned_charts") ?? "[]");
      const next = [
        {
          id: `${block.caption.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${block.chartType}`,
          title: block.caption,
          chartType: block.chartType,
          points: block.points,
          pinnedAt: new Date().toISOString(),
        },
        ...(Array.isArray(existing) ? existing.slice(0, 5) : []),
      ];
      localStorage.setItem("indisoftpro_pinned_charts", JSON.stringify(next));
      setPinned(true);
    } catch {
      setPinned(true);
    }
  };

  return (
    <div
      data-testid="assistant-chart-card"
      data-chart-type={block.chartType}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">{block.caption}</p>
          <p className="text-xs text-muted-foreground">
            {block.unit === "money" ? "Amount" : "Value"} ({block.chartType} chart)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => setShowTextAlt((prev) => !prev)}
            data-testid="toggle-chart-text-alt"
          >
            {showTextAlt ? "Show chart" : "Text table"}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={exportChartCsv}
          >
            <DownloadIcon className="size-3.5" />
            <span>Export CSV</span>
          </Button>
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={pinToHome}
            data-testid="pin-chart-home"
          >
            {pinned ? <CheckIcon className="size-3.5" /> : null}
            <span>{pinned ? "Pinned to Home" : "Pin to Home"}</span>
          </Button>
        </div>
      </div>

      {showTextAlt ? (
        <div
          data-testid="chart-text-alternative"
          className="rounded-lg border border-border bg-surface-subdued p-3"
        >
          <dl className="grid gap-1.5">
            {numericPoints.map((pt) => (
              <div key={pt.label} className="flex items-center justify-between text-xs">
                <dt className="font-medium text-foreground">{pt.label}</dt>
                <dd className="tabular-nums text-foreground">
                  {block.unit === "money" ? (
                    <Money value={pt.value} tabular />
                  ) : (
                    pt.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="space-y-2.5 pt-1" role="img" aria-label={block.caption}>
          {numericPoints.map((pt) => (
            <div key={pt.label} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-foreground">{pt.label}</span>
                <span className="shrink-0 font-medium tabular-nums text-foreground">
                  {block.unit === "money" ? (
                    <Money value={pt.value} tabular />
                  ) : (
                    pt.value
                  )}
                  {block.chartType === "donut" ? ` (${pt.pctOfTotal}%)` : ""}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full rounded-full bg-primary transition-opacity"
                  style={{ width: `${Math.max(6, pt.pctOfMax)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Block({
  block,
  onNavigate,
}: {
  block: InsightBlock;
  onNavigate?: (href: string) => void;
}) {
  if (block.kind === "plan") {
    return (
      <GradientPlanCard
        title={block.title}
        currentStep={block.currentStep}
        totalSteps={block.totalSteps}
        steps={block.steps}
      />
    );
  }
  if (block.kind === "kpi") {
    return (
      <KpiCard
        label={block.label}
        value={block.value}
        change={block.change}
        period={block.period}
        sparkline={block.sparkline}
      />
    );
  }
  if (block.kind === "draft_card") {
    return (
      <DraftConfirmationCard
        entity={block.entity}
        data={block.data}
        reviewUrl={block.reviewUrl}
        actions={block.actions}
      />
    );
  }
  if (block.kind === "report") {
    return (
      <GenerativeReportCard
        title={block.title}
        summary={block.summary}
        periodLabel={block.periodLabel}
        totals={block.totals}
        columns={block.columns}
        rows={block.rows}
        chart={block.chart}
        link={block.link}
        onOpenReport={onNavigate}
      />
    );
  }
  if (block.kind === "figures") {
    return (
      <div className="rounded-xl border border-border bg-surface-subdued p-4">
        <p className="mb-2 text-xs font-semibold text-text-secondary">
          {block.caption}
        </p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {block.facts.map((entry) => (
            <div
              key={entry.key}
              className="flex items-baseline justify-between gap-3"
            >
              <dt className="text-xs text-muted-foreground">{entry.label}</dt>
              <dd className="text-sm font-medium">{factValue(entry)}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  if (block.kind === "chart") {
    return <InteractiveChartBlock block={block} />;
  }
  if (block.kind === "action") {
    if (block.variant === "navigation" && block.href) {
      return (
        <NavigationActionCard
          title={block.title}
          description={block.description}
          actionLabel={block.actionLabel}
          href={block.href}
          moduleLabel={block.moduleLabel}
          onNavigate={onNavigate}
        />
      );
    }
    return (
      <div
        data-testid="assistant-action-card"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-surface-subdued p-4"
      >
        <div className="space-y-1">
          <p className="text-xs font-semibold text-foreground">{block.title}</p>
          {block.description && (
            <p className="text-xs text-muted-foreground">{block.description}</p>
          )}
        </div>
        {block.href ? (
          <Button
            render={<Link href={block.href} />}
            size="sm"
            primaryCta
            className="shrink-0"
          >
            {block.actionLabel}
          </Button>
        ) : (
          <Button size="sm" primaryCta className="shrink-0">
            {block.actionLabel}
          </Button>
        )}
      </div>
    );
  }
  if (block.kind === "table") {
    return <InteractiveTableBlock block={block} />;
  }
  return null;
}

export function AnswerCard({
  envelope,
  traces,
  question,
  messageId: _messageId,
  onRetry: _onRetry,
}: {
  envelope: AnswerEnvelope;
  traces: ToolTrace[];
  question: string | null;
  messageId?: string;
  onRetry?: (question: string) => void;
}) {
  const router = useRouter();
  const [draftDiscarded, setDraftDiscarded] = useState(false);
  const [noteStatus, setNoteStatus] = useState<"idle" | "saved" | "dismissed">("idle");

  const handleConfirmNote = async () => {
    if (!envelope.proposedNote) return;
    const res = await confirmAiNoteAction({
      text: envelope.proposedNote.text,
      sourceMessage: question ?? undefined,
    });
    if (res.ok) {
      setNoteStatus("saved");
    }
  };

  const reminderFact = envelope.facts.find((f) => f.key === "reminder_text");

  const hasStructuredTableOrReport = envelope.blocks.some(
    (b) => b.kind === "table" || b.kind === "report",
  );
  const displayProse = hasStructuredTableOrReport
    ? stripDuplicateMarkdownTables(envelope.skeleton)
    : envelope.skeleton;

  return (
    <article
      className="flex flex-col gap-3.5 w-full text-foreground pb-2"
      data-testid="assistant-answer-card"
    >
      {envelope.planning && (
          <div className="rounded-xl border border-border bg-surface-secondary/40 p-3 my-1 text-xs space-y-1.5">
            <p className="font-semibold text-foreground">
              Planning ({envelope.planning.completed}/{envelope.planning.total})
            </p>
            <ul className="space-y-1">
              {envelope.planning.steps.map((st, i) => (
                <li key={i} className="flex items-center gap-2">
                  {i < envelope.planning!.completed ? (
                    <CheckIcon className="size-3.5 text-success shrink-0" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-muted-foreground shrink-0 ml-1" />
                  )}
                  <span
                    className={
                      i < envelope.planning!.completed
                        ? "line-through text-muted-foreground"
                        : "text-foreground font-medium"
                    }
                  >
                    {st}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <StreamingText
          text={displayProse}
          facts={envelope.facts}
          thought={envelope.thought}
          thoughtElapsedSeconds={1}
          isStreaming={false}
        />

        {envelope.digitGuardNote && (
          <p
            data-testid="digit-guard-note"
            className="rounded-lg border border-border bg-surface-subdued px-3 py-1.5 text-xs text-muted-foreground"
          >
            {envelope.digitGuardNote}
          </p>
        )}

        {envelope.reason && envelope.outcome === "refused" && (
          <p className="text-muted-foreground text-xs">{envelope.reason}</p>
        )}

        {envelope.blocks.map((block, index) => (
          <Block
            block={block}
            key={`${block.kind}-${index}`}
            onNavigate={(href) => router.push(href)}
          />
        ))}

        {envelope.draft && !draftDiscarded && (
          <div
            data-testid="assistant-draft-review-card"
            className="rounded-xl border border-border bg-surface-subdued p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline" size="sm" className="bg-card">
                  Draft entry
                </Badge>
                <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Ready for review
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                A draft voucher has been prepared for your review. Nothing has
                been posted to your books yet.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setDraftDiscarded(true)}
              >
                Discard
              </Button>
              <Button
                render={<Link href={`/vouchers/${envelope.draft.voucherId}`} />}
                size="sm"
                primaryCta
              >
                Review and post
              </Button>
            </div>
          </div>
        )}

        {reminderFact && !envelope.draft && (
          <div
            data-testid="assistant-reminder-draft-card"
            className="rounded-xl border border-border bg-surface-subdued p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline" size="sm" className="bg-card">
                  Reminder draft
                </Badge>
                <span className="text-xs font-semibold text-foreground">
                  Requires approval before sending
                </span>
              </div>
              <p className="text-xs text-foreground">{reminderFact.value}</p>
            </div>
            <Button
              render={<Link href="/automations" />}
              size="sm"
              variant="secondary"
            >
              Approve in Automations
            </Button>
          </div>
        )}

        {envelope.proposedNote && noteStatus !== "dismissed" && (
          <div
            data-testid="assistant-remember-chip"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-subdued px-4 py-3"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-foreground">
                Remember this?
              </p>
              <p className="text-xs text-muted-foreground">
                “{envelope.proposedNote.text}”
              </p>
            </div>
            {noteStatus === "saved" ? (
              <Badge size="sm" variant="outline">
                Saved to business notes
              </Badge>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => setNoteStatus("dismissed")}
                >
                  Dismiss
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="solid"
                  onClick={handleConfirmNote}
                >
                  Confirm & save
                </Button>
              </div>
            )}
          </div>
        )}

        {envelope.sources.length > 0 && (
          <p className="text-xs text-muted-foreground">
            From{" "}
            {envelope.sources
              .map(
                (source) => `${source.report} (${source.from} to ${source.to})`,
              )
              .join("; ")}
          </p>
        )}

        {traces.length > 0 && (
          <TraceCollapsible>
            <TraceCollapsibleTrigger
              render={
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="h-7 text-xs text-muted-foreground hover:text-foreground"
                />
              }
            >
              <TraceLine>
                <TraceIcon>
                  <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                </TraceIcon>
                <TraceTitle>
                  How I worked this out ({traces.length}{" "}
                  {traces.length === 1 ? "step" : "steps"})
                </TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace className="gap-1.5 py-2">
                {traces.map((trace) => (
                  <TraceLine
                    key={trace.id}
                    status={trace.status === "ok" ? "done" : "failed"}
                    className="flex-wrap"
                  >
                    <TraceIcon>
                      {trace.status === "ok" ? (
                        <CheckIcon
                          className="size-3.5 text-success"
                          aria-hidden="true"
                        />
                      ) : (
                        <XIcon
                          className="size-3.5 text-destructive"
                          aria-hidden="true"
                        />
                      )}
                    </TraceIcon>
                    <TraceTitle>
                      {TOOL_LABELS[trace.tool] ?? formatToolLabel(trace.tool)}
                    </TraceTitle>
                    {typeof trace.elapsedMs === "number" && (
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        ({trace.elapsedMs} ms)
                      </span>
                    )}
                    {trace.input && Object.keys(trace.input).length > 0 && (
                      <Code className="text-xs tabular-nums text-muted-foreground">
                        {JSON.stringify(trace.input)}
                      </Code>
                    )}
                    {trace.status !== "ok" && trace.error && (
                      <span className="font-medium text-destructive">
                        ({trace.error})
                      </span>
                    )}
                  </TraceLine>
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}
        <MessageActions
          textToCopy={envelope.skeleton}
          question={question ?? undefined}
          onRegenerate={
            question && _onRetry ? () => _onRetry(question) : undefined
          }
        />
    </article>
  );
}
