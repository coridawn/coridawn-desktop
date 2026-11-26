"use client";

import * as React from "react";
import type { CopilotTodoPlanPayload } from "@indisoftpro/ai";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  ListTreeIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface TodoPlanCardProps {
  plan: CopilotTodoPlanPayload;
  className?: string;
}

export function TodoPlanCard({ plan, className }: TodoPlanCardProps) {
  const [expanded, setExpanded] = React.useState(true);
  const doneCount = plan.items.filter((item) => item.status === "done").length;
  const totalCount = plan.items.length;

  return (
    <div
      data-testid="copilot-todo-plan-card"
      className={cn(
        "shrink-0 overflow-hidden rounded-card border border-ai/25 bg-card shadow-sm transition-colors",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 bg-ai/10 px-3 py-2 border-b border-ai/15">
        <div className="flex min-w-0 items-center gap-2">
          <ListTreeIcon className="size-3.5 shrink-0 text-ai" aria-hidden="true" />
          <span className="truncate text-xs font-semibold text-foreground">
            {plan.title || "To-dos"}
          </span>
          <Badge variant="outline" className="tabular-nums text-xs">
            {doneCount} / {totalCount}
          </Badge>
        </div>

        <Button
          type="button"
          size="icon"
          variant="tertiary"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse to-dos" : "Expand to-dos"}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? (
            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          ) : (
            <ChevronRightIcon className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>

      {expanded && (
        <div className="flex flex-col gap-2 px-3 py-2.5 max-h-48 overflow-y-auto">
          {plan.items.map((item) => {
            const isDone = item.status === "done";
            const isRunning = item.status === "in_progress";
            const isBlocked = item.status === "blocked";

            return (
              <div key={item.id} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {isDone ? (
                      <CheckCircle2Icon
                        className="size-3.5 shrink-0 text-success"
                        aria-hidden="true"
                      />
                    ) : isRunning ? (
                      <Spinner
                        className="size-3.5 shrink-0 text-ai"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={cn(
                          "size-3 shrink-0 rounded-full border",
                          isBlocked
                            ? "border-destructive bg-destructive/10"
                            : "border-border bg-muted",
                        )}
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={cn(
                        "truncate text-xs",
                        isDone
                          ? "line-through text-muted-foreground"
                          : isRunning
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                      )}
                    >
                      {item.label}
                    </span>
                  </div>

                  {item.subagent && (
                    <Badge variant="secondary" className="shrink-0 text-xs">
                      {item.subagent}
                    </Badge>
                  )}
                </div>

                {item.subtasks && item.subtasks.length > 0 && (
                  <div className="ms-4 flex flex-col gap-1 border-s border-border ps-2.5">
                    {item.subtasks.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center gap-1.5 text-xs"
                      >
                        <span
                          className="text-muted-foreground"
                          aria-hidden="true"
                        >
                          ↳
                        </span>
                        <span
                          className={cn(
                            sub.status === "done"
                              ? "line-through text-muted-foreground"
                              : "text-foreground",
                          )}
                        >
                          {sub.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
