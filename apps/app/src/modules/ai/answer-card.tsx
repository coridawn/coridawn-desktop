"use client";

import { useState } from "react";
import Link from "next/link";
import type { AnswerEnvelope, Chip, Fact, InsightBlock } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  RefreshCwIcon,
  XIcon,
  CheckCircle2Icon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";

export type ToolTrace = {
  id: string;
  tool: string;
  status: "ok" | "failed" | "refused";
  error: string | null;
};

const TOOL_LABELS: Record<string, string> = {
  get_summary: "Checked sales, spending and what is owed",
  get_receivables: "Checked who owes money",
  get_payables: "Checked who you owe",
  get_sales: "Checked sales",
  get_expenses: "Checked spending",
  get_profit_and_loss: "Checked income and spending",
  get_balance_sheet: "Checked what the company owns and owes",
  get_ledger: "Read one account's history",
  get_stock_levels: "Checked stock in hand",
  get_low_stock: "Checked low stock",
  find_party: "Looked up a customer or supplier",
  find_item: "Looked up an item",
  list_overdue: "Checked bills past their due date",
  compare_periods: "Compared two periods",
  portfolio_summary: "Read every company you belong to",
  draft_entry: "Prepared a draft entry",
};

function factValue(fact: Fact) {
  if (fact.kind === "money") return <Money value={fact.value} tabular />;
  if (fact.kind === "quantity") return <Quantity value={fact.value} />;
  return <span className="font-medium text-foreground">{fact.value}</span>;
}

function ChipRow({ chips }: { chips: Chip[] }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs">
        I understood this as
      </span>
      {chips.map((chip) => (
        <Badge key={`${chip.kind}-${chip.value}`} size="sm" variant="outline">
          {chip.label}
        </Badge>
      ))}
    </div>
  );
}

function Block({ block }: { block: InsightBlock }) {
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
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-card">
      <Table>
        <TableHeader className="bg-surface-subdued">
          <TableRow>
            {block.columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {block.rows.map((row, index) => (
            <TableRow key={index}>
              {row.cells.map((cell) => (
                <TableCell key={cell.key}>{factValue(cell)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {block.caption}
      </p>
    </div>
  );
}

export function AnswerCard({
  envelope,
  traces,
  question,
  onRetry,
}: {
  envelope: AnswerEnvelope;
  traces: ToolTrace[];
  question: string | null;
  onRetry?: (question: string) => void;
}) {
  const [sentiment, setSentiment] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(envelope.skeleton);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex items-start gap-3">
      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-subdued border border-border text-foreground">
        <SparklesIcon className="size-3.5" aria-hidden="true" />
      </div>

      <article className="flex flex-1 flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-card">
        <ChipRow chips={envelope.chips} />
        <p className="text-foreground text-sm leading-relaxed">
          {envelope.skeleton}
        </p>
        {envelope.reason && envelope.outcome === "refused" && (
          <p className="text-muted-foreground text-xs">{envelope.reason}</p>
        )}
        {envelope.blocks.map((block, index) => (
          <Block block={block} key={`${block.kind}-${index}`} />
        ))}
        {envelope.draft && (
          <div className="rounded-xl border border-border bg-surface-subdued p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline" size="sm" className="bg-card">
                  Draft voucher
                </Badge>
                <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Ready for review
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                A draft voucher has been prepared for your review. No accounting
                rows have been posted.
              </p>
            </div>
            <Button
              render={<Link href={`/vouchers/${envelope.draft.voucherId}`} />}
              size="sm"
              primaryCta
              className="shrink-0"
            >
              Review and post
            </Button>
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
          <Collapsible>
            <CollapsibleTrigger
              render={
                <Button
                  size="xs"
                  variant="ghost"
                  className="h-7 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                  How I worked this out ({traces.length} steps)
                </Button>
              }
            />
            <CollapsiblePanel>
              <div className="mt-2 rounded-lg border border-border bg-surface-subdued p-3">
                <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  {traces.map((trace) => (
                    <li key={trace.id} className="flex items-center gap-2">
                      <span className="size-1.5 rounded-full bg-text-secondary" />
                      <span>{TOOL_LABELS[trace.tool] ?? trace.tool}</span>
                      {trace.status !== "ok" && trace.error && (
                        <span className="text-destructive font-medium">
                          ({trace.error})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        )}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          <Button
            aria-label="Copy this answer"
            onClick={copy}
            size="icon-xs"
            variant="ghost"
            className="size-7"
          >
            {copied ? (
              <CheckIcon aria-hidden="true" className="size-3.5" />
            ) : (
              <CopyIcon aria-hidden="true" className="size-3.5" />
            )}
          </Button>
          <Button
            aria-label="This answer helped"
            aria-pressed={sentiment === "up"}
            onClick={() => setSentiment("up")}
            size="icon-xs"
            variant="ghost"
            className={`size-7 ${sentiment === "up" ? "text-primary" : "text-muted-foreground"}`}
          >
            <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            aria-label="This answer did not help"
            aria-pressed={sentiment === "down"}
            onClick={() => setSentiment("down")}
            size="icon-xs"
            variant="ghost"
            className={`size-7 ${sentiment === "down" ? "text-destructive" : "text-muted-foreground"}`}
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </Button>
          {onRetry && question && (
            <Button
              onClick={() => onRetry(question)}
              size="xs"
              variant="ghost"
              className="h-7 text-xs"
            >
              <RefreshCwIcon aria-hidden="true" className="size-3.5 mr-1" />
              Try again
            </Button>
          )}
          <Badge className="ms-auto" size="sm" variant="outline">
            {envelope.mode === "rule"
              ? "On this device"
              : envelope.mode === "local"
                ? "Local model"
                : "Hosted"}
          </Badge>
        </div>
      </article>
    </div>
  );
}
