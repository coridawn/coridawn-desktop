"use client";

import React, { useState } from "react";
import type { Fact, InsightBlock } from "@coridawn/ai";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import { Input } from "@coridawn/ui/components/ui/input";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckIcon,
  EditIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import type { SavedReport, SavedReportBlock } from "@coridawn/services/ai";
import { InteractiveChartBlock, InteractiveTableBlock } from "./answer-card";

function FactValue({ fact }: { fact: Fact }) {
  if (fact.kind === "money") return <Money tabular value={fact.value} />;
  if (fact.kind === "quantity") return <Quantity tabular value={fact.value} />;
  return <span>{fact.value}</span>;
}

function Insight({ block }: { block: InsightBlock }) {
  if (block.kind === "chart") {
    return <InteractiveChartBlock block={block} />;
  }

  if (block.kind === "table") {
    return <InteractiveTableBlock block={block} />;
  }

  if (block.kind === "figures") {
    return (
      <div
        data-print-keep
        className="overflow-hidden rounded-2xl border border-border bg-card"
      >
        <p className="border-b border-border-subdued px-4 py-2.5 text-label font-semibold text-foreground">
          {block.caption}
        </p>
        <dl className="grid divide-x divide-y divide-border-subdued sm:grid-cols-2 lg:grid-cols-3">
          {block.facts.map((fact) => (
            <div className="flex flex-col gap-0.5 px-4 py-3" key={fact.key}>
              <dt className="text-caption font-medium text-muted-foreground">
                {fact.label}
              </dt>
              <dd className="text-heading-sm font-semibold tracking-tight tabular-nums text-foreground">
                <FactValue fact={fact} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return null;
}

function Block({ block }: { block: SavedReportBlock }) {
  switch (block.kind) {
    case "heading":
      return (
        <h2 className="font-semibold text-lg text-foreground mt-4">
          {block.text}
        </h2>
      );
    case "text":
      return (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {block.text}
        </p>
      );
    case "takeaways": {
      const lines = (block.text ?? "").split("\n").filter(Boolean);
      if (lines.length === 0) return null;
      return (
        <div className="my-2 flex flex-col gap-2 border-t border-border-subdued pt-4">
          <div className="flex items-center gap-1.5 text-label font-semibold text-foreground">
            <SparklesIcon className="size-4 text-ai" aria-hidden="true" />
            <span>Key takeaways</span>
          </div>
          <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm text-foreground/90">
            {lines.map((line) => (
              <li key={line} className="leading-snug">
                {line}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case "insight": {
      const output = block.output;
      if (!output) return null;
      const blocks = output.blocks ?? [];
      if (blocks.length === 0 && output.facts.length === 0) return null;
      return (
        <div className="flex flex-col gap-4 my-2">
          {blocks.map((entry, index) => (
            <Insight block={entry} key={`${entry.kind}-${index}`} />
          ))}
          {blocks.length === 0 && output.facts.length > 0 && (
            <Insight
              block={{
                kind: "figures",
                caption: block.tool ?? "Figures",
                facts: output.facts,
              }}
            />
          )}
        </div>
      );
    }
  }
}

export function ReportDocument({
  report,
  shared = false,
}: {
  report: SavedReport;
  shared?: boolean;
}) {
  const [title, setTitle] = useState(report.name);
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  return (
    <article
      data-print-root
      data-print-paper="a4-portrait"
      className="flex flex-col gap-5 max-w-5xl mx-auto w-full"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border/40 pb-4">
        <div className="min-w-0 flex-1">
          {isEditingTitle && !shared ? (
            <div className="flex items-center gap-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="text-xl font-semibold h-10 max-w-md"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") setIsEditingTitle(false);
                }}
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setIsEditingTitle(false)}
                aria-label="Save title"
              >
                <CheckIcon className="size-3.5" />
              </Button>
            </div>
          ) : (
            <div className="group flex items-center gap-2">
              <h1 className="font-semibold text-2xl tracking-tight text-foreground">
                {title}
              </h1>
              {!shared && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={() => setIsEditingTitle(true)}
                  aria-label="Edit title"
                  className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground transition-opacity"
                >
                  <EditIcon />
                </Button>
              )}
            </div>
          )}
          <p className="text-muted-foreground text-xs mt-1.5 flex items-center gap-2">
            <span>
              Period: {report.periodFrom} to {report.periodTo}
            </span>
            <span>·</span>
            <span>Last modified {report.updatedAt.slice(0, 10)}</span>
          </p>
        </div>
        {shared ? (
          <span className="rounded-full bg-surface-secondary px-3 py-1 text-muted-foreground text-xs font-medium border border-border">
            Read-only shared view
          </span>
        ) : null}
      </header>

      <div className="flex flex-col gap-4">
        {report.blocks.map((block) => (
          <Block block={block} key={block.id} />
        ))}
      </div>
    </article>
  );
}
