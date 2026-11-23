"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowUpIcon,
  CheckIcon,
  LoaderIcon,
  RefreshCwIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { cn } from "@indisoftpro/ui/lib/utils";
import { IndiInlineSparkle, IndiSparkleBadge } from "./indi-sparkle-badge";

const SUGGESTION_CHIPS = [
  "Sort by highest total",
  "Limit to top 10",
  "Group by month",
  "Explain this query",
];

export interface SqlDiffProposal {
  mode: "refine" | "write" | "explain" | "fix";
  originalSql: string;
  proposedSql?: string;
  explanation?: string;
  attempts: number;
}

interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const out: DiffLine[] = [];
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    const la = a[i];
    const lb = b[i];
    if (la === lb && la !== undefined) {
      out.push({ kind: "same", text: la });
    } else {
      if (la !== undefined) out.push({ kind: "removed", text: la });
      if (lb !== undefined) out.push({ kind: "added", text: lb });
    }
  }
  return out;
}

export interface IndiRefinerBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  loading?: boolean;
  proposal: SqlDiffProposal | null;
  history: string[];
  onSubmit: (
    instruction: string,
    mode?: "refine" | "write" | "explain" | "fix",
  ) => void;
  onAcceptProposal: () => void;
  onRejectProposal: () => void;
  onRetryProposal: () => void;
  onClearHistory: () => void;
}

export function IndiRefinerBar({
  inputRef,
  disabled = false,
  loading = false,
  proposal,
  history,
  onSubmit,
  onAcceptProposal,
  onRejectProposal,
  onRetryProposal,
  onClearHistory,
}: IndiRefinerBarProps) {
  const [instruction, setInstruction] = React.useState("");
  const [focused, setFocused] = React.useState(false);

  const handleSend = React.useCallback(
    (text?: string, mode?: "refine" | "write" | "explain" | "fix") => {
      const value = (text ?? instruction).trim();
      if (!value || loading || disabled) return;
      const inferredMode =
        mode ?? (/^explain\b/i.test(value) ? "explain" : "refine");
      onSubmit(value, inferredMode);
      if (!text) setInstruction("");
    },
    [disabled, instruction, loading, onSubmit],
  );

  const diffLines = React.useMemo(() => {
    if (!proposal?.proposedSql) return [];
    return computeLineDiff(proposal.originalSql, proposal.proposedSql);
  }, [proposal]);

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 bg-muted/20 px-3 py-2.5">
      {proposal && proposal.mode === "explain" && proposal.explanation && (
        <div
          data-testid="indi-explain-panel"
          className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 text-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium">
              <IndiInlineSparkle />
              <span>Indi explanation</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              aria-label="Close explanation"
              onClick={onRejectProposal}
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {proposal.explanation}
          </p>
        </div>
      )}

      {proposal && proposal.proposedSql && proposal.mode !== "explain" && (
        <div
          data-testid="indi-diff-banner"
          className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IndiInlineSparkle />
              <span className="text-xs font-medium">
                Indi suggested query update
              </span>
              <Badge variant="info-light">
                {proposal.attempts > 1
                  ? `Verified after ${proposal.attempts} checks`
                  : "Security-verified"}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="indi-diff-retry"
                disabled={loading}
                onClick={onRetryProposal}
              >
                <RefreshCwIcon className="size-3" aria-hidden="true" />
                Retry
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="indi-diff-reject"
                disabled={loading}
                onClick={onRejectProposal}
              >
                <XIcon className="size-3" aria-hidden="true" />
                Reject
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                data-testid="indi-diff-accept"
                disabled={loading}
                onClick={onAcceptProposal}
              >
                <CheckIcon className="size-3" aria-hidden="true" />
                Accept
              </Button>
            </div>
          </div>

          <div className="max-h-44 overflow-auto rounded-md border border-border/60 bg-muted/30 p-2 tabular-nums text-xs leading-relaxed">
            {diffLines.map((line, idx) => (
              <div
                key={idx}
                className={cn(
                  "whitespace-pre-wrap px-1.5 py-0.5",
                  line.kind === "added" && "bg-success/15 text-foreground",
                  line.kind === "removed" &&
                    "bg-destructive/15 text-muted-foreground line-through",
                )}
              >
                <span className="mr-2 select-none text-muted-foreground">
                  {line.kind === "added"
                    ? "+"
                    : line.kind === "removed"
                      ? "-"
                      : " "}
                </span>
                {line.text || " "}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <IndiSparkleBadge />

        <Input
          ref={inputRef}
          size="sm"
          data-testid="indi-refine-input"
          aria-label="Refine query with Indi"
          placeholder="Refine query (Ctrl+I)"
          disabled={disabled || loading}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 150);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          className="flex-1"
        />

        <Button
          type="button"
          size="icon"
          variant={instruction.trim() ? "primary" : "secondary"}
          data-testid="indi-refine-submit"
          aria-label="Send refinement to Indi"
          disabled={disabled || loading || !instruction.trim()}
          onClick={() => handleSend()}
          className="rounded-full"
        >
          {loading ? (
            <LoaderIcon className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowUpIcon className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>

      {(focused || history.length > 0) && !disabled && (
        <div className="flex flex-wrap items-center gap-1.5 pl-9">
          {focused &&
            SUGGESTION_CHIPS.map((chip) => (
              <Button
                key={chip}
                type="button"
                size="sm"
                variant="secondary"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSend(chip);
                }}
              >
                {chip}
              </Button>
            ))}
          {history.length > 0 && (
            <>
              <span className="text-xs text-muted-foreground">Recent:</span>
              {history.slice(0, 5).map((item, i) => (
                <Button
                  key={`${item}-${i}`}
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => setInstruction(item)}
                >
                  {item}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={onClearHistory}
              >
                Clear
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
