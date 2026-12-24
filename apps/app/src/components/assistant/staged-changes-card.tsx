"use client";

import * as React from "react";
import Link from "next/link";
import type {
  StagedWorkspaceChange,
  StagedWorkspaceEntityType,
} from "@coridawn/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  CheckCircle2Icon,
  ExternalLinkIcon,
  LandmarkIcon,
  ListTreeIcon,
  PackageIcon,
  ReceiptIcon,
  SparklesIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";

const ENTITY_META: Record<
  StagedWorkspaceEntityType,
  {
    plural: string;
    Icon: React.ComponentType<React.SVGAttributes<SVGElement>>;
  }
> = {
  stock_item: { plural: "Stock items", Icon: PackageIcon },
  stock_group: { plural: "Stock groups", Icon: ListTreeIcon },
  party: { plural: "Parties", Icon: UsersIcon },
  draft_invoice: { plural: "Draft vouchers", Icon: ReceiptIcon },
  ledger_allocation: { plural: "Ledger allocations", Icon: LandmarkIcon },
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

  const breakdown = changes.reduce<
    Partial<Record<StagedWorkspaceEntityType, number>>
  >((acc, item) => {
    acc[item.entityType] = (acc[item.entityType] ?? 0) + 1;
    return acc;
  }, {});

  const statusBadge = allSaved ? (
    <Badge variant="success-light">Published</Badge>
  ) : allDiscarded ? (
    <Badge variant="outline">Discarded</Badge>
  ) : inProgress ? (
    <Badge className="bg-badge-ai text-badge-ai-foreground border-badge-ai-border">
      Review in progress
    </Badge>
  ) : (
    <Badge className="bg-badge-ai text-badge-ai-foreground border-badge-ai-border">
      Ready to review
    </Badge>
  );

  return (
    <div
      data-testid="copilot-staged-changes-card"
      className="flex flex-col gap-2 rounded-xl bg-surface-secondary p-2.5"
    >
      <div className="flex flex-col gap-3 rounded-lg bg-card p-3 shadow-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <SparklesIcon
              className="size-4 shrink-0 text-ai"
              weight="fill"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold text-foreground">
              Books changes
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {statusBadge}
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {changes.length}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-border-subdued pt-2">
          {(
            Object.entries(breakdown) as Array<
              [StagedWorkspaceEntityType, number]
            >
          ).map(([entityType, count]) => {
            const meta = ENTITY_META[entityType];
            const EntityIcon = meta.Icon;
            return (
              <div
                key={entityType}
                className="flex items-center justify-between gap-2 text-xs text-foreground"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <EntityIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium">{meta.plural}</span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-muted-foreground">
                  {count}
                </span>
              </div>
            );
          })}
        </div>

        {changes.some((c) => c.status === "saved") && (
          <div className="flex flex-col gap-1.5 border-t border-border-subdued pt-2">
            {changes
              .filter((c) => c.status === "saved")
              .slice(0, 3)
              .map((chg) => (
                <div
                  key={chg.stagedId}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <CheckCircle2Icon
                      className="size-3.5 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-foreground">
                      {chg.label}
                    </span>
                  </div>
                  {chg.savedHref && (
                    <Button
                      type="button"
                      size="sm"
                      variant="tertiary"
                      render={<Link href={chg.savedHref} />}
                    >
                      <ExternalLinkIcon className="size-3" aria-hidden="true" />
                      <span>Open</span>
                    </Button>
                  )}
                </div>
              ))}
          </div>
        )}
      </div>

      {readyOrReview.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2 px-0.5 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            className="rounded-full text-muted-foreground hover:text-foreground"
            onClick={onDiscardAll}
          >
            Discard
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="rounded-full"
            data-testid="copilot-start-review-btn"
            onClick={() => onStartReview(readyOrReview[0]?.stagedId)}
          >
            {readyOrReview.length > 1 ? "Review all changes" : "Start review"}
          </Button>
        </div>
      )}
    </div>
  );
}
