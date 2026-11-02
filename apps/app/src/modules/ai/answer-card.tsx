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
      <div className="rounded-md border bg-muted/30 p-3">
        <p className="mb-2 text-muted-foreground text-xs">{block.caption}</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {block.facts.map((entry) => (
            <div
              key={entry.key}
              className="flex items-baseline justify-between gap-3"
            >
              <dt className="text-muted-foreground text-xs">{entry.label}</dt>
              <dd className="text-sm">{factValue(entry)}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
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
      <p className="border-t px-3 py-1.5 text-muted-foreground text-xs">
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
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="flex flex-col gap-3 rounded-lg border bg-card p-4">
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
        <div>
          <Button
            render={<Link href={`/vouchers/${envelope.draft.voucherId}`} />}
            size="sm"
            variant="outline"
          >
            Review this draft
          </Button>
        </div>
      )}
      {envelope.sources.length > 0 && (
        <p className="text-muted-foreground text-xs">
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
              <Button size="xs" variant="ghost">
                <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                How I found this
              </Button>
            }
          />
          <CollapsiblePanel>
            <ul className="mt-2 flex flex-col gap-1 border-s ps-3">
              {traces.map((trace) => (
                <li className="text-muted-foreground text-xs" key={trace.id}>
                  {TOOL_LABELS[trace.tool] ?? trace.tool}
                  {trace.status !== "ok" && trace.error
                    ? ` — ${trace.error}`
                    : ""}
                </li>
              ))}
            </ul>
          </CollapsiblePanel>
        </Collapsible>
      )}
      <div className="flex flex-wrap items-center gap-1 border-t pt-2">
        <Button
          aria-label="Copy this answer"
          onClick={copy}
          size="icon-xs"
          variant="ghost"
        >
          {copied ? (
            <CheckIcon aria-hidden="true" />
          ) : (
            <CopyIcon aria-hidden="true" />
          )}
        </Button>
        <Button
          aria-label="This answer helped"
          aria-pressed={sentiment === "up"}
          onClick={() => setSentiment("up")}
          size="icon-xs"
          variant="ghost"
        >
          <CheckCircle2Icon aria-hidden="true" />
        </Button>
        <Button
          aria-label="This answer did not help"
          aria-pressed={sentiment === "down"}
          onClick={() => setSentiment("down")}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </Button>
        {onRetry && question && (
          <Button onClick={() => onRetry(question)} size="xs" variant="ghost">
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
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
  );
}
