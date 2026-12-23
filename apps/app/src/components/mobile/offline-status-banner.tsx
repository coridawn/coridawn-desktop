"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import type { UseOfflineOutboxResult } from "./offline-outbox";

export interface OfflineStatusBannerProps {
  outbox: Pick<
    UseOfflineOutboxResult,
    | "isOnline"
    | "pendingCount"
    | "failedCount"
    | "totalQueued"
    | "isSyncing"
    | "retryAll"
    | "clearSynced"
  >;
  className?: string;
}

export function OfflineStatusBanner({
  outbox,
  className,
}: OfflineStatusBannerProps) {
  const {
    isOnline,
    pendingCount,
    failedCount,
    totalQueued,
    isSyncing,
    retryAll,
  } = outbox;

  // Hide when online and nothing is queued
  if (isOnline && totalQueued === 0) {
    return null;
  }

  const isErrorState = failedCount > 0;
  const isOfflineState = !isOnline;

  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="offline-outbox-banner"
      data-offline={isOfflineState ? "true" : undefined}
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs text-foreground print:hidden",
        isErrorState
          ? "border-destructive/30 bg-destructive/10"
          : "border-warning/30 bg-warning/10",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {isErrorState || isOfflineState ? (
          <AlertTriangleIcon
            className={cn(
              "size-3.5 shrink-0",
              isErrorState ? "text-destructive" : "text-warning-foreground",
            )}
            aria-hidden="true"
          />
        ) : (
          <CheckCircle2Icon
            className="size-3.5 shrink-0 text-primary"
            aria-hidden="true"
          />
        )}
        <span className="truncate font-medium">
          {isOfflineState
            ? "You are offline — changes queue safely on this device"
            : isErrorState
              ? `${failedCount} queued item${failedCount === 1 ? "" : "s"} need retry`
              : isSyncing
                ? "Syncing offline outbox…"
                : `${pendingCount} item${pendingCount === 1 ? "" : "s"} waiting to sync`}
        </span>
        {totalQueued > 0 && (
          <Badge variant={isErrorState ? "destructive-light" : "warning-light"}>
            {totalQueued} queued
          </Badge>
        )}
      </div>

      {isOnline && (failedCount > 0 || pendingCount > 0) && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isSyncing}
          onClick={() => {
            void retryAll();
          }}
          className="gap-1"
        >
          <RefreshCwIcon
            className={cn("size-3.5", isSyncing && "animate-spin")}
            aria-hidden="true"
          />
          <span>{isSyncing ? "Syncing" : "Retry sync"}</span>
        </Button>
      )}
    </div>
  );
}
