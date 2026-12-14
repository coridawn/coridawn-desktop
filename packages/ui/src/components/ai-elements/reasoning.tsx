"use client";

import * as React from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  ChevronRightIcon,
  LightbulbIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { ScoutMatrixLoader, Shimmer } from "./shimmer";

export function Reasoning({
  isStreaming = false,
  defaultOpen = false,
  children,
  className,
}: {
  isStreaming?: boolean;
  defaultOpen?: boolean;
  children?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <Collapsible
      data-slot="ai-reasoning"
      open={open}
      onOpenChange={setOpen}
      className={cn("group flex flex-col gap-1", className)}
    >
      {children}
      {!children && isStreaming && (
        <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <ScoutMatrixLoader mode="thinking" size="sm" interactive={false} />
          <Shimmer>Thinking…</Shimmer>
        </div>
      )}
    </Collapsible>
  );
}

export function ReasoningTrigger({
  isStreaming = false,
  durationSec,
  className,
}: {
  isStreaming?: boolean;
  durationSec?: number;
  className?: string;
}) {
  return (
    <CollapsibleTrigger
      type="button"
      className={cn(
        "inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-control px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground",
        className,
      )}
    >
      {isStreaming ? (
        <ScoutMatrixLoader mode="thinking" size="sm" interactive={false} />
      ) : (
        <LightbulbIcon
          className="size-3.5 shrink-0 text-ai"
          aria-hidden="true"
        />
      )}
      {isStreaming ? (
        <Shimmer>Thinking…</Shimmer>
      ) : (
        <span className="font-medium">
          {typeof durationSec === "number" && durationSec > 0
            ? `Thought for ${durationSec}s`
            : "Thought"}
        </span>
      )}
      <ChevronRightIcon
        className="size-3 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-90 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
  );
}

export function ReasoningContent({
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
          "ms-1.5 mt-1 rounded-card border border-border/70 bg-surface-secondary/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap",
          className,
        )}
      >
        {children}
      </div>
    </CollapsibleContent>
  );
}
