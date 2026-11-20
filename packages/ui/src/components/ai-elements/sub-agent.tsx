"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  CheckIcon,
  ChevronRightIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

export function SubAgent({
  agentName,
  roleLabel,
  task,
  findings = [],
  status = "done",
  defaultOpen = false,
  className,
}: {
  agentName: string;
  roleLabel?: string;
  task: string;
  findings?: string[];
  status?: "running" | "done" | "error";
  defaultOpen?: boolean;
  className?: string;
}) {
  return (
    <Collapsible
      data-slot="ai-sub-agent"
      defaultOpen={defaultOpen}
      className={cn("group flex flex-col gap-1", className)}
    >
      <CollapsibleTrigger
        type="button"
        className="inline-flex w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-control px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground"
      >
        <SparklesIcon
          className="size-3.5 shrink-0 text-ai"
          weight="fill"
          aria-hidden="true"
        />
        <span className="truncate font-medium text-foreground">
          {agentName}
        </span>
        {roleLabel && <Badge variant="ai-light">{roleLabel}</Badge>}
        <ChevronRightIcon
          className="size-3 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-90 motion-reduce:transition-none"
          aria-hidden="true"
        />
        {status === "running" ? (
          <Spinner className="size-3 shrink-0" aria-hidden="true" />
        ) : (
          <CheckIcon
            className="size-3.5 shrink-0 text-success"
            aria-hidden="true"
          />
        )}
      </CollapsibleTrigger>

      <CollapsibleContent className="outline-none">
        <div className="ms-2 mt-1 flex flex-col gap-1.5 border-s border-border ps-3 py-1 text-xs">
          <div className="text-muted-foreground">
            <span className="font-medium text-foreground">Task: </span>
            {task}
          </div>
          {findings.length > 0 && (
            <ul className="flex flex-col gap-1 text-foreground">
              {findings.map((f, i) => (
                <li key={i} className="tabular-nums">
                  • {f}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
