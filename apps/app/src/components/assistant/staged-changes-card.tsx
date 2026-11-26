"use client";

import * as React from "react";
import Link from "next/link";
import type {
  StagedWorkspaceChange,
  StagedWorkspaceEntityType,
} from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card } from "@indisoftpro/ui/components/ui/card";
import {
  CheckCircle2Icon,
  ExternalLinkIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";

const ENTITY_PLURAL: Record<StagedWorkspaceEntityType, string> = {
  stock_item: "Stock Items",
  stock_group: "Stock Groups",
  party: "Parties",
  draft_invoice: "Draft Vouchers",
};

export interface StagedChangesCardProps {
  changes: StagedWorkspaceChange[];
  onStartReview: (stagedId?: string) => void;
  onDiscardAll: () => void;
}

export function StagedChangesCard({
  changes,
  onStartReview,
  onDiscardAll,
}: StagedChangesCardProps) {
  if (changes.length === 0) return null;

  const readyOrReview = changes.filter(
    (c) => c.status === "ready" || c.status === "in_review",
  );
  const savedCount = changes.filter((c) => c.status === "saved").length;
  const allSaved = savedCount === changes.length && savedCount > 0;
  const inProgress = changes.some((c) => c.status === "in_review");
  const allDiscarded = changes.every((c) => c.status === "discarded");

  const counts = changes.reduce<Record<string, number>>((acc, item) => {
    const label = ENTITY_PLURAL[item.entityType];
    acc[label] = (acc[label] ?? 0) + 1;
    return acc;
  }, {});

  const statusBadge = allSaved ? (
    <Badge variant="success-light">Saved ✓</Badge>
  ) : allDiscarded ? (
    <Badge variant="outline">Discarded</Badge>
  ) : inProgress ? (
    <Badge variant="warning-light">Review in progress</Badge>
  ) : (
    <Badge variant="info-light">Ready to review</Badge>
  );

  return (
    <Card
      data-testid="copilot-staged-changes-card"
      className="gap-2.5 border-ai/30 bg-card p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <SparklesIcon className="size-4 shrink-0 text-ai" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground">
            Workspace changes ({changes.length})
          </span>
        </div>
        {statusBadge}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {Object.entries(counts).map(([label, n]) => (
          <Badge key={label} variant="secondary" className="tabular-nums text-xs">
            {label}: {n}
          </Badge>
        ))}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2">
        {changes.map((chg) => (
          <div
            key={chg.stagedId}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-foreground">{chg.label}</p>
              <p className="truncate text-muted-foreground">{chg.summary}</p>
            </div>
            {chg.status === "saved" ? (
              <div className="flex shrink-0 items-center gap-1">
                <CheckCircle2Icon
                  className="size-3.5 text-success"
                  aria-hidden="true"
                />
                {chg.savedHref && (
                  <Button
                    size="sm"
                    variant="tertiary"
                    render={<Link href={chg.savedHref} />}
                  >
                    <ExternalLinkIcon className="size-3" aria-hidden="true" />
                    <span>Open</span>
                  </Button>
                )}
              </div>
            ) : chg.status === "discarded" ? (
              <span className="shrink-0 text-muted-foreground">Discarded</span>
            ) : null}
          </div>
        ))}
      </div>

      {readyOrReview.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onDiscardAll}
          >
            Discard
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            data-testid="copilot-start-review-btn"
            onClick={() => onStartReview(readyOrReview[0]?.stagedId)}
          >
            {readyOrReview.length > 1 ? "Review all changes" : "Start review"}
          </Button>
        </div>
      )}
    </Card>
  );
}
