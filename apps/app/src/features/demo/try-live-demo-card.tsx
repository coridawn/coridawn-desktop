"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { DEMO_WORKSPACE_CATALOG, getToneBadgeVariant } from "./catalog";
import type { DemoWorkspaceItem } from "./types";

export interface TryLiveDemoCardProps {
  workspaces?: ReadonlyArray<DemoWorkspaceItem>;
  nextResetAtIso?: string;
  isLoading?: boolean;
  isLaunching?: boolean;
  error?: string | null;
  onLaunch: (workspace: DemoWorkspaceItem) => void;
  onRetry?: () => void;
}

/**
 * Zero-signup "Try Live Demo" launcher card presenting the 3 pre-seeded
 * 18-month Indian business sandboxes with hourly QStash reset disclosure.
 */
export function TryLiveDemoCard({
  workspaces = DEMO_WORKSPACE_CATALOG,
  nextResetAtIso,
  isLoading = false,
  isLaunching = false,
  error = null,
  onLaunch,
  onRetry,
}: TryLiveDemoCardProps) {
  const formattedReset = React.useMemo(() => {
    if (!nextResetAtIso) return "Resets every hour automatically";
    try {
      const time = new Date(nextResetAtIso).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      return `Next sandbox reset at ${time} IST`;
    } catch {
      return "Resets every hour automatically";
    }
  }, [nextResetAtIso]);

  return (
    <Card data-try-live-demo="">
      <CardHeader className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="info-light">
            <SparklesIcon className="mr-1 size-3.5" aria-hidden="true" />
            <span>Zero-signup sandbox</span>
          </Badge>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <ClockIcon className="size-3.5" aria-hidden="true" />
            {formattedReset}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <CardTitle>Try Live Demo</CardTitle>
          <CardDescription>
            Explore 18 months of balanced Indian GST, TDS, inventory, and AI
            draft entries across three realistic companies—no account required.
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {isLoading && (
          <div className="grid gap-3 md:grid-cols-3">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        )}

        {!isLoading && error && (
          <div className="flex flex-col items-start gap-2 bg-muted/50 p-4">
            <p className="text-sm font-medium text-destructive">{error}</p>
            {onRetry && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onRetry}
              >
                <RefreshCwIcon className="mr-1.5 size-3.5" aria-hidden="true" />
                Retry
              </Button>
            )}
          </div>
        )}

        {!isLoading && !error && workspaces.length === 0 && (
          <div className="flex flex-col items-start gap-2 bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">
              Demo sandboxes are currently unavailable.
            </p>
            {onRetry && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onRetry}
              >
                Reload sandboxes
              </Button>
            )}
          </div>
        )}

        {!isLoading && !error && workspaces.length > 0 && (
          <div className="grid gap-3 md:grid-cols-3">
            {workspaces.map((ws) => (
              <div
                key={ws.companyId}
                data-demo-company-option={ws.slug}
                className="flex flex-col justify-between gap-3 bg-muted/40 p-4 transition-colors hover:bg-muted/70"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={getToneBadgeVariant(ws.tone)}>
                      {ws.archetypeLabel}
                    </Badge>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      #{ws.shortcutDigit}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-sm font-semibold tracking-tight text-foreground">
                      {ws.legalName}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {ws.stateName} ({ws.stateCode}) · {ws.headlineMetric}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-1 pt-1">
                    {ws.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-1.5 text-xs text-foreground"
                      >
                        <CheckCircle2Icon
                          className="mt-0.5 size-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={isLaunching}
                  data-launch-demo={ws.slug}
                  onClick={() => onLaunch(ws)}
                  className="w-full justify-between"
                >
                  <span>
                    {isLaunching ? "Launching..." : `Open ${ws.shortName}`}
                  </span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
