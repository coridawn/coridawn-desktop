"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  AnswerEnvelope,
  Chip,
  Fact,
  InsightBlock,
} from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  DataTable,
  type DataTableColumn,
} from "@indisoftpro/ui/components/patterns/data-table";
import { serializeFormulaSafeCsv } from "@indisoftpro/ui/lib/table-query";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  XIcon,
  CheckCircle2Icon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  confirmAiNoteAction,
  recordAiFeedbackAction,
} from "@/app/(shell)/assistant/actions";
import { StreamingText } from "@/components/assistant/streaming-text";
import { GradientPlanCard } from "@/components/assistant/cards/gradient-plan-card";
import { KpiCard } from "@/components/assistant/cards/kpi-card";
import { DraftConfirmationCard } from "@/components/assistant/cards/draft-confirmation-card";
import { ReportCard } from "@/components/assistant/cards/report-card";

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
};

function factValue(fact: Fact) {
  if (fact.kind === "money") return <Money value={fact.value} tabular />;
  if (fact.kind === "quantity") return <Quantity value={fact.value} />;
  if (fact.href) {
    return (
      <Link
        href={fact.href}
        className="font-medium text-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
      >
        {fact.value}
      </Link>
    );
  }
  return <span className="font-medium text-foreground">{fact.value}</span>;
}

/**
 * Sanitising Markdown Renderer (D6):
 * Renders headings, lists, bold, inline code, blockquotes, and links without raw HTML.
 * Formats numbers and resolves known entity names from `facts` to clickable record links.
 */
function SanitizedMarkdown({
  text,
  facts,
}: {
  text: string;
  facts: Fact[];
}) {
  const entityLinks = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const f of facts) {
      if (f.href && f.value && f.value.length >= 3) {
        map.set(f.value, f.href);
      }
    }
    return map;
  }, [facts]);

  const renderInline = (line: string): React.ReactNode[] => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
    return tokens.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        const inner = part.slice(2, -2);
        const href = entityLinks.get(inner);
        if (href) {
          return (
            <Link
              key={idx}
              href={href}
              className="font-semibold text-foreground underline decoration-border-strong underline-offset-2"
            >
              {inner}
            </Link>
          );
        }
        return (
          <strong key={idx} className="font-semibold text-foreground">
            {inner}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={idx}
            className="rounded-lg bg-surface-secondary px-1.5 py-0.5 tabular-nums text-xs text-foreground"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (linkMatch?.[1] && linkMatch[2]) {
        const href = linkMatch[2];
        const safeHref =
          href.startsWith("/") || href.startsWith("https://") ? href : "#";
        return (
          <Link
            key={idx}
            href={safeHref}
            className="font-medium text-foreground underline decoration-border-strong underline-offset-2"
          >
            {linkMatch[1]}
          </Link>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const lines = text.split("\n");
  return (
    <div className="space-y-2 text-sm leading-relaxed text-foreground">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return null;
        if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
          const clean = line.replace(/^#{1,3}\s+/, "");
          return (
            <h3 key={idx} className="text-base font-semibold text-foreground">
              {renderInline(clean)}
            </h3>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-border-strong pl-3 text-sm text-muted-foreground"
            >
              {renderInline(line.slice(2))}
            </blockquote>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-text-secondary" />
              <span className="flex-1">{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function ChipRow({ chips }: { chips: Chip[] }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs">I understood this as</span>
      {chips.map((chip) => (
        <Badge key={`${chip.kind}-${chip.value}`} size="sm" variant="outline">
          {chip.label}
        </Badge>
      ))}
    </div>
  );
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

  const columns: DataTableColumn<RowItem>[] = React.useMemo(
    () =>
      block.columns.map((colName, colIdx) => {
        const sampleKind = block.rows[0]?.cells[colIdx]?.kind;
        const isMoney = sampleKind === "money";
        const isNumeric = isMoney || sampleKind === "quantity" || sampleKind === "count";
        return {
          id: `col-${colIdx}`,
          header: colName,
          align: isNumeric ? "right" : "left",
          sortable: true,
          sortType: isMoney ? "money" : isNumeric ? "number" : "text",
          sortAccessor: (row: RowItem) => row.cells[colIdx]?.value ?? "",
          ...(isMoney
            ? {
                totalAccessor: (row: RowItem) => row.cells[colIdx]?.value ?? "0",
              }
            : {}),
          cell: (row: RowItem) => {
            const cell = row.cells[colIdx];
            if (!cell) return "—";
            return factValue(cell);
          },
        };
      }),
    [block.columns, block.rows],
  );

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
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-foreground">{block.caption}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            aria-label={`Filter ${block.caption}`}
            placeholder="Filter rows…"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="h-7 w-36 text-xs"
          />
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

      <DataTable
        data={filteredRows}
        columns={columns}
        keyExtractor={(r) => r.id}
        density="compact"
        hasActiveFilters={filterText.trim().length > 0}
        onClearFilters={() => setFilterText("")}
        onRowClick={(row) => {
          if (row.href) router.push(row.href);
        }}
        totalUnfilteredCount={allRows.length}
      />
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
          id: `${block.caption}-${Date.now()}`,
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
                  className="h-full rounded-full bg-primary transition-all"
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

function Block({ block }: { block: InsightBlock }) {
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
      <ReportCard
        title={block.title}
        summary={block.summary}
        totals={block.totals}
        link={block.link}
      />
    );
  }
  if (block.kind === "figures") {
    return (
      <div className="rounded-xl border border-border bg-surface-subdued p-4">
        <p className="mb-2 text-xs font-semibold text-text-secondary">{block.caption}</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {block.facts.map((entry) => (
            <div key={entry.key} className="flex items-baseline justify-between gap-3">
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
  messageId,
  onRetry,
}: {
  envelope: AnswerEnvelope;
  traces: ToolTrace[];
  question: string | null;
  messageId?: string;
  onRetry?: (question: string) => void;
}) {
  const [sentiment, setSentiment] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);
  const [draftDiscarded, setDraftDiscarded] = useState(false);
  const [noteStatus, setNoteStatus] = useState<"idle" | "saved" | "dismissed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(envelope.skeleton);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleFeedback = async (value: "up" | "down") => {
    setSentiment(value);
    if (!question) return;
    await recordAiFeedbackAction({
      messageId: messageId ?? null,
      question,
      sentiment: value,
      toolTrace: traces,
    });
  };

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

  return (
    <div className="flex flex-col gap-3.5 w-full text-foreground pb-2" data-testid="assistant-answer-card">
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
          text={envelope.skeleton}
          thought={envelope.thought}
          thoughtElapsedSeconds={1}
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
          <Block block={block} key={`${block.kind}-${index}`} />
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
                A draft entry has been prepared for your review. Nothing has been posted to your books yet.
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
              .map((source) => `${source.report} (${source.from} to ${source.to})`)
              .join("; ")}
          </p>
        )}

        {traces.length > 0 && (
          <Collapsible>
            <CollapsibleTrigger
              render={
                <Button size="xs" variant="ghost" className="h-7 text-xs text-muted-foreground hover:text-foreground">
                  <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                  How I worked this out ({traces.length} {traces.length === 1 ? "step" : "steps"})
                </Button>
              }
            />
            <CollapsiblePanel>
              <div className="mt-2 rounded-lg border border-border bg-surface-subdued p-3">
                <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  {traces.map((trace) => (
                    <li key={trace.id} className="flex flex-wrap items-center gap-2">
                      <CheckIcon className="size-3.5 text-success shrink-0" aria-hidden="true" />
                      <span className="font-medium text-foreground">
                        {TOOL_LABELS[trace.tool] ?? trace.tool}
                      </span>
                      {typeof trace.elapsedMs === "number" && (
                        <span className="tabular-nums text-muted-foreground">
                          ({trace.elapsedMs} ms)
                        </span>
                      )}
                      {trace.input && Object.keys(trace.input).length > 0 && (
                        <code className="rounded-lg bg-card px-1.5 py-0.5 tabular-nums text-xs text-muted-foreground">
                          {JSON.stringify(trace.input)}
                        </code>
                      )}
                      {trace.status !== "ok" && trace.error && (
                        <span className="text-destructive font-medium">({trace.error})</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        )}

        {envelope.chips && envelope.chips.length > 0 && onRetry && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 pb-1">
            <span className="text-[11px] font-medium text-muted-foreground">Try asking:</span>
            {envelope.chips.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onRetry(chip.label || chip.value)}
                className="rounded-full border border-border bg-surface-secondary/60 hover:bg-surface-secondary px-2.5 py-1 text-xs text-foreground font-medium transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          <Button
            aria-label="Copy this answer"
            onClick={copy}
            size="icon-xs"
            variant="ghost"
            className="size-7"
          >
            {copied ? <CheckIcon aria-hidden="true" className="size-3.5" /> : <CopyIcon aria-hidden="true" className="size-3.5" />}
          </Button>
          <Button
            aria-label="This answer helped"
            aria-pressed={sentiment === "up"}
            onClick={() => handleFeedback("up")}
            size="icon-xs"
            variant="ghost"
            className={`size-7 ${sentiment === "up" ? "text-primary" : "text-muted-foreground"}`}
          >
            <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            aria-label="This answer did not help"
            aria-pressed={sentiment === "down"}
            onClick={() => handleFeedback("down")}
            size="icon-xs"
            variant="ghost"
            className={`size-7 ${sentiment === "down" ? "text-destructive" : "text-muted-foreground"}`}
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </Button>
          {onRetry && question && (
            <Button onClick={() => onRetry(question)} size="xs" variant="ghost" className="h-7 text-xs">
              <RefreshCwIcon aria-hidden="true" className="size-3.5 mr-1" />
              Try again
            </Button>
          )}
        </div>
    </div>
  );
}
