"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  CheckIcon,
  ChevronDownIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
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

export interface ReasoningStep {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
  elapsedMs?: number;
}

export function Reasoning({
  steps,
  defaultOpen = true,
  className,
}: {
  steps: ReasoningStep[];
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  if (steps.length === 0) return null;

  const runningCount = steps.filter((s) => s.status === "running").length;
  const doneCount = steps.filter((s) => s.status === "done").length;

  return (
    <Trace className={cn("text-xs", className)}>
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger
          className="inline-flex w-fit items-center gap-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground"
        >
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 transition-transform duration-200",
              open ? "rotate-0" : "-rotate-90",
            )}
          />
          <span>
            {runningCount > 0
              ? `Working through books (${doneCount}/${steps.length})`
              : `Completed ${steps.length} ${steps.length === 1 ? "step" : "steps"}`}
          </span>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-1.5 py-1.5">
            {steps.map((step) => (
              <TraceLine key={step.id} status={step.status}>
                <TraceIcon>
                  {step.status === "running" ? (
                    <Spinner className="size-3.5" aria-hidden="true" />
                  ) : step.status === "failed" ? (
                    <XIcon className="size-3.5 text-destructive" aria-hidden="true" />
                  ) : (
                    <CheckIcon className="size-3.5 text-success" aria-hidden="true" />
                  )}
                </TraceIcon>
                <TraceTitle className="truncate font-normal text-foreground">
                  {step.label}
                </TraceTitle>
                {typeof step.elapsedMs === "number" && (
                  <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                    {step.elapsedMs} ms
                  </span>
                )}
              </TraceLine>
            ))}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
