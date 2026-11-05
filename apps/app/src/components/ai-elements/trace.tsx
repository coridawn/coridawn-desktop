"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";

export function Trace({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="trace"
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  );
}

export function TraceCollapsible(
  props: React.ComponentProps<typeof Collapsible>,
) {
  return <Collapsible {...props} />;
}

export function TraceCollapsibleTrigger(
  props: React.ComponentProps<typeof CollapsibleTrigger>,
) {
  return <CollapsibleTrigger {...props} />;
}

export function TraceCollapsibleContent({
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePanel>) {
  return (
    <CollapsiblePanel
      className={cn("ms-2 border-s border-border ps-3", className)}
      {...props}
    />
  );
}

export function TraceLine({
  status,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  status?: "running" | "done" | "failed" | "error";
}) {
  return (
    <div
      data-slot="trace-line"
      data-status={status}
      className={cn(
        "flex min-w-0 items-center gap-2 text-xs text-muted-foreground",
        status === "running" && "text-foreground",
        status === "failed" && "text-destructive",
        status === "error" && "text-destructive",
        className,
      )}
      {...props}
    />
  );
}

export function TraceIcon({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-icon"
      className={cn("flex size-4 shrink-0 items-center justify-center", className)}
      {...props}
    />
  );
}

export function TraceTitle({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-title"
      className={cn("min-w-0 flex-1 font-medium text-foreground", className)}
      {...props}
    />
  );
}
