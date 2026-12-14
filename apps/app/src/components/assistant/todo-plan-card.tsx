"use client";

import * as React from "react";
import type { CopilotTodoPlanPayload } from "@coridawn/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  CheckCircle2Icon,
  ChevronRightIcon,
  ListTreeIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface TodoPlanCardProps {
  plan: CopilotTodoPlanPayload;
  disabled?: boolean;
  onQuickConfirm?: (promptValue: string) => void;
  className?: string;
}

const DEFAULT_CONFIRM_ACTIONS = [
  { label: "Sounds good!", promptValue: "Sounds good, proceed with this plan." },
  { label: "Adjust plan", promptValue: "I'd like to adjust this plan before proceeding." },
];

export function TodoPlanCard({
  plan,
  disabled = false,
  onQuickConfirm,
  className,
}: TodoPlanCardProps) {
  const [expanded, setExpanded] = React.useState(true);
  const doneCount = plan.items.filter((item) => item.status === "done").length;
  const totalCount = plan.items.length;
  const activeItem =
    plan.items.find((item) => item.status === "in_progress") ??
    plan.items.find((item) => item.status !== "done") ??
    plan.items[0];
  const confirmActions =
    plan.confirmActions && plan.confirmActions.length > 0
      ? plan.confirmActions
      : plan.awaitingConfirmation
        ? DEFAULT_CONFIRM_ACTIONS
        : [];

  return (
    <Card
      data-testid="copilot-todo-plan-card"
      className={cn(
        "shrink-0 gap-0 overflow-hidden p-0 transition-colors",
        className,
      )}
    >
      <Collapsible open={expanded} onOpenChange={setExpanded} className="group">
        {/* Slim Tokenized Accent Header Rim */}
        <div className="scout-plan-rim flex items-center justify-between gap-2 px-3 py-1.5 text-primary-foreground">
          <div className="flex min-w-0 items-center gap-2">
            <ListTreeIcon
              className="size-3.5 shrink-0 text-primary-foreground"
              aria-hidden="true"
            />
            <span className="truncate text-xs font-semibold tracking-tight text-primary-foreground">
              {plan.title || "To-dos"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-full bg-surface/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
              {doneCount}/{totalCount}
            </span>
            <CollapsibleTrigger
              type="button"
              aria-label={expanded ? "Collapse to-dos" : "Expand to-dos"}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-primary-foreground transition-colors hover:bg-surface/20"
            >
              <ChevronRightIcon
                className="size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-90 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </CollapsibleTrigger>
          </div>
        </div>

        {/* Compact Active Preview Row when collapsed */}
        {!expanded && activeItem && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className="relative flex size-3.5 shrink-0 items-center justify-center">
                <span className="size-3 rounded-full border-2 border-ai bg-ai-surface" />
                <span className="absolute size-1 rounded-full bg-ai animate-pulse motion-reduce:animate-none" />
              </span>
              <span className="truncate font-medium text-foreground">
                {activeItem.label}
              </span>
            </div>
            {activeItem.subtasks && activeItem.subtasks.length > 0 && (
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                ↳ {activeItem.subtasks.length}
              </span>
            )}
          </div>
        )}

        <CollapsibleContent className="outline-none">
          <div className="flex max-h-48 flex-col gap-2 overflow-y-auto px-3 py-2.5 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none">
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
                        <span className="relative flex size-3.5 shrink-0 items-center justify-center">
                          <span className="size-3.5 rounded-full border-2 border-ai bg-ai-surface" />
                          <span className="absolute size-1.5 rounded-full bg-ai animate-pulse motion-reduce:animate-none" />
                        </span>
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

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.subtasks && item.subtasks.length > 0 && (
                        <span className="text-xs tabular-nums text-muted-foreground">
                          ↳ {item.subtasks.length}
                        </span>
                      )}
                      {item.subagent && (
                        <Badge variant="outline" className="shrink-0">
                          {item.subagent}
                        </Badge>
                      )}
                    </div>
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

            {confirmActions.length > 0 && onQuickConfirm && (
              <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/60 pt-2">
                {confirmActions.map((act, idx) => (
                  <Button
                    key={act.label}
                    type="button"
                    size="sm"
                    variant={idx === 0 ? "primary" : "secondary"}
                    disabled={disabled}
                    data-testid={`copilot-todo-confirm-${idx}`}
                    onClick={() => onQuickConfirm(act.promptValue)}
                  >
                    {act.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
