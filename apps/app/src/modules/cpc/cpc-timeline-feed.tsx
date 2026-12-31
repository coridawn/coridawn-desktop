"use client";

import * as React from "react";
import Link from "next/link";
import type {
  CpcTimelineCategory,
  CpcTimelineEventDto,
} from "@coridawn/services/cpc";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  ActivityIcon,
  FileTextIcon,
  HistoryIcon,
  RepeatIcon,
  ScaleIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Timeline,
  type TimelineEntry,
} from "@coridawn/ui/components/ui/timeline";
import { formatDate } from "@coridawn/i18n";

export const TIMELINE_CATEGORY_FILTERS: Array<{
  key: CpcTimelineCategory | "all";
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "transaction", label: "Transactions" },
  { key: "allocation", label: "Allocations" },
  { key: "governance", label: "Governance" },
  { key: "budget", label: "Budgets" },
  { key: "intelligence", label: "Intelligence" },
];

function badgeVariantForEvent(
  ev: CpcTimelineEventDto,
):
  | "success-light"
  | "warning-light"
  | "info-light"
  | "destructive-light"
  | "secondary" {
  if (
    ev.eventType === "VOUCHER_REVERSED" ||
    ev.eventType === "ALLOCATION_CYCLE_REVERSED" ||
    ev.eventType === "INTERNAL_ORDER_SETTLEMENT_REVERSED"
  ) {
    return "warning-light";
  }
  if (ev.eventType === "BUDGET_THRESHOLD_TRIGGERED") {
    return "destructive-light";
  }
  if (
    ev.eventType === "AI_SUGGESTION_ACCEPTED" ||
    ev.eventType === "RULE_CREATED_OR_PROMOTED"
  ) {
    return "info-light";
  }
  if (ev.pnlImpactStatus === "INCLUDED_PNL") {
    return "success-light";
  }
  return "secondary";
}

function iconForCategory(category: CpcTimelineCategory) {
  switch (category) {
    case "transaction":
      return <FileTextIcon className="size-3.5" aria-hidden="true" />;
    case "allocation":
      return <RepeatIcon className="size-3.5" aria-hidden="true" />;
    case "governance":
      return <SlidersIcon className="size-3.5" aria-hidden="true" />;
    case "budget":
      return <ScaleIcon className="size-3.5" aria-hidden="true" />;
    case "intelligence":
      return <SparklesIcon className="size-3.5" aria-hidden="true" />;
    default:
      return <ActivityIcon className="size-3.5" aria-hidden="true" />;
  }
}

interface CpcTimelineFeedProps {
  events: CpcTimelineEventDto[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  category?: CpcTimelineCategory | "all";
  onCategoryChange?: (cat: CpcTimelineCategory | "all") => void;
  search?: string;
  onSearchChange?: (val: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onInspectVoucherChain?: (voucherId: string, voucherNumber: string) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  showControls?: boolean;
  showCausalOrderTag?: boolean;
}

export function CpcTimelineFeed({
  events,
  loading = false,
  error = null,
  onRetry,
  category = "all",
  onCategoryChange,
  search,
  onSearchChange,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onInspectVoucherChain,
  emptyTitle = "No controlling events yet",
  emptyDescription = "Postings, reclassifications, allocation cycles, and master changes will appear here in causal order.",
  showControls = true,
  showCausalOrderTag = false,
}: CpcTimelineFeedProps) {
  const timelineItems: TimelineEntry[] = React.useMemo(
    () =>
      events.map((ev, idx) => ({
        id: ev.id,
        icon: iconForCategory(ev.category),
        title: (
          <div className="flex flex-wrap items-center gap-1.5">
            {showCausalOrderTag && (
              <Badge variant="secondary" className="tabular-nums">
                #{idx + 1}
              </Badge>
            )}
            <span>{ev.title}</span>
            <Badge variant={badgeVariantForEvent(ev)}>{ev.badgeLabel}</Badge>
            {ev.pnlImpactStatus === "EXCLUDED_INVENTORY_RECLASS" && (
              <Badge variant="secondary">Excluded from P&amp;L</Badge>
            )}
            {ev.actorType === "ai" ? (
              <Badge variant="info-light">AI · {ev.actorName}</Badge>
            ) : ev.actorType === "system" ? (
              <Badge variant="secondary">System</Badge>
            ) : null}
          </div>
        ),
        timestamp: (
          <div className="flex items-center gap-2">
            {ev.amountFormatted && (
              <span className="font-medium text-foreground tabular-nums">
                {ev.amountFormatted}
              </span>
            )}
            <span>
              {ev.eventDate
                ? formatDate(ev.eventDate)
                : ev.eventAt.slice(0, 10)}
            </span>
          </div>
        ),
        description: (
          <div className="flex flex-col gap-1.5 pt-0.5">
            <p className="text-xs text-muted-foreground">{ev.summary}</p>
            {ev.diffSummary && (
              <p className="text-xs text-foreground">{ev.diffSummary}</p>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {ev.actorType === "user" && (
                <span className="text-xs text-muted-foreground">
                  By {ev.actorName}
                </span>
              )}
              {ev.links.slice(0, 3).map((lnk, lIdx) =>
                lnk.href ? (
                  <Button
                    key={`${ev.id}-lnk-${lIdx}`}
                    size="sm"
                    variant="secondary"
                    render={<Link href={lnk.href} />}
                  >
                    {lnk.label}
                  </Button>
                ) : (
                  <Badge key={`${ev.id}-lnk-${lIdx}`} variant="secondary">
                    {lnk.label}
                  </Badge>
                ),
              )}
              {onInspectVoucherChain && ev.voucherId && (
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() =>
                    onInspectVoucherChain(
                      ev.voucherId!,
                      ev.voucherNumber ?? ev.linkLabel,
                    )
                  }
                >
                  <HistoryIcon className="size-3" aria-hidden="true" />
                  Causal chain
                </Button>
              )}
            </div>
          </div>
        ),
      })),
    [events, onInspectVoucherChain, showCausalOrderTag],
  );

  return (
    <div className="flex flex-col gap-3">
      {showControls && (onCategoryChange || onSearchChange) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onCategoryChange && (
            <div className="flex flex-wrap items-center gap-1">
              {TIMELINE_CATEGORY_FILTERS.map((f) => (
                <Button
                  key={f.key}
                  type="button"
                  size="sm"
                  variant={category === f.key ? "secondary" : "tertiary"}
                  onClick={() => onCategoryChange(f.key)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          )}
          {onSearchChange && (
            <div className="relative w-full sm:w-56">
              <SearchIcon
                className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search voucher, centre, user…"
                className="pl-8"
              />
            </div>
          )}
        </div>
      )}

      {error && (
        <Alert variant="error">
          <AlertTitle>Could not load timeline</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          {onRetry && (
            <AlertAction>
              <Button size="sm" variant="secondary" onClick={onRetry}>
                Retry
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : events.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <Illustration name="audit-trail-empty" size="sm" />
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          <Timeline items={timelineItems} />
          {hasMore && onLoadMore && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={loadingMore}
                loading={loadingMore}
                onClick={onLoadMore}
              >
                Load more events
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
