"use client";

import * as React from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { RefreshCwIcon } from "@indisoftpro/ui/components/ui/icons";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";

export function RouteSegmentLoading({ title }: { title?: string }) {
  return (
    <main
      aria-busy="true"
      aria-label={title ? `Loading ${title}` : "Loading page"}
      className="flex flex-col gap-6 px-6 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </main>
  );
}

export function RouteSegmentError({
  title,
  error,
  reset,
}: {
  title: string;
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex flex-col gap-6 px-6 py-4">
      <Alert variant="error" role="alert">
        <AlertTitle>{title} could not be loaded</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {error.message || "An unexpected error occurred while loading data."}
          </span>
          <Button type="button" size="sm" variant="secondary" onClick={reset}>
            <RefreshCwIcon aria-hidden="true" className="size-3.5" />
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    </main>
  );
}
