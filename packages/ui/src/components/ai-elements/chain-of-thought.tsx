"use client";

import * as React from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  CheckCircleIcon,
  ChevronRightIcon,
  CircleIcon,
  ListTreeIcon,
} from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";

export function ChainOfThought({
  defaultOpen = true,
  children,
  className,
}: {
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Collapsible
      data-slot="ai-chain-of-thought"
      defaultOpen={defaultOpen}
      className={cn("group flex flex-col gap-1", className)}
    >
      {children}
    </Collapsible>
  );
}

export function ChainOfThoughtHeader({
  title = "Planning",
  completedCount,
  totalCount,
  className,
}: {
  title?: string;
  completedCount?: number;
  totalCount?: number;
  className?: string;
}) {
  return (
    <CollapsibleTrigger
      type="button"
      className={cn(
        "inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-control px-1 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground",
        className,
      )}
    >
      <ListTreeIcon className="size-3.5 shrink-0 text-ai" aria-hidden="true" />
      <span className="text-foreground">{title}</span>
      {typeof completedCount === "number" && typeof totalCount === "number" && (
        <span className="tabular-nums text-muted-foreground">
          ({completedCount}/{totalCount})
        </span>
      )}
      <ChevronRightIcon
        className="size-3 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-90 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
  );
}

export function ChainOfThoughtContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <CollapsibleContent className="outline-none">
      <div
        className={cn(
          "ms-2 mt-1 flex flex-col gap-2 border-s border-border ps-3 py-1 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          className,
        )}
      >
        {children}
      </div>
    </CollapsibleContent>
  );
}

export function ChainOfThoughtStep({
  label,
  detail,
  status = "done",
}: {
  label: string;
  detail?: string;
  status?: "done" | "in_progress" | "pending";
}) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center">
        {status === "done" ? (
          <CheckCircleIcon
            className="size-3.5 text-success"
            aria-hidden="true"
          />
        ) : status === "in_progress" ? (
          <Spinner className="size-3.5 text-ai" aria-hidden="true" />
        ) : (
          <CircleIcon
            className="size-3 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            "font-medium",
            status === "pending" ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {label}
        </span>
        {detail && (
          <span className="text-xs text-muted-foreground">{detail}</span>
        )}
      </div>
    </div>
  );
}
