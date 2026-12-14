"use client";

import * as React from "react";
import type { CopilotTodoPlanPayload } from "@coridawn/ai";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface TodoPlanCardProps {
  plan: CopilotTodoPlanPayload;
  disabled?: boolean;
  onQuickConfirm?: (promptValue: string) => void;
  className?: string;
}

const DEFAULT_CONFIRM_ACTIONS = [
  {
    label: "Sounds good!",
    promptValue: "Sounds good, proceed with this plan.",
  },
  {
    label: "Adjust plan",
    promptValue: "I'd like to adjust this plan before proceeding.",
  },
];

export function TodoPlanCard({
  plan,
  disabled = false,
  onQuickConfirm,
  className,
}: TodoPlanCardProps) {
  const [expanded, setExpanded] = React.useState(false);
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
  const allComplete = totalCount > 0 && doneCount === totalCount;

  const activeSubtask =
    activeItem?.subtasks?.find((subtask) => subtask.status !== "done") ??
    activeItem?.subtasks?.[0];
  const activeIndex = activeItem
    ? plan.items.findIndex((item) => item.id === activeItem.id)
    : -1;
  const nextItem =
    activeIndex >= 0
      ? plan.items.slice(activeIndex + 1).find((item) => item.status !== "done")
      : undefined;

  return (
    <div
      data-testid="copilot-todo-plan-card"
      className={cn("scout-todo-shell shrink-0", className)}
    >
      <div className="scout-todo-nebula" aria-hidden="true">
        <div className="scout-todo-fluid-stage">
          <span className="scout-todo-mesh scout-todo-mesh-1" />
          <span className="scout-todo-mesh scout-todo-mesh-2" />
          <span className="scout-todo-mesh scout-todo-mesh-3" />
          <span className="scout-todo-mesh scout-todo-mesh-4" />
          <span className="scout-todo-mesh scout-todo-mesh-5" />
        </div>
      </div>

      <Collapsible
        open={expanded}
        onOpenChange={setExpanded}
        className="relative z-10 group"
      >
        <CollapsibleTrigger
          type="button"
          aria-label={expanded ? "Collapse to-dos" : "Expand to-dos"}
          className="scout-todo-header flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left"
        >
          <span className="truncate text-sm font-semibold">
            {plan.title || "To-dos"}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="tabular-nums text-sm font-semibold">
              {doneCount} / {totalCount}
            </span>
            <ChevronDownIcon
              className="size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </span>
        </CollapsibleTrigger>

        <div className="scout-todo-sheet">
          {!expanded && activeItem && (
            <div
              className={cn(
                "flex flex-col gap-1.5 px-3.5",
                confirmActions.length > 0 && onQuickConfirm
                  ? "pt-3 pb-2"
                  : "py-3",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {allComplete ? (
                    <CheckCircle2Icon
                      className="size-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : activeItem.status === "in_progress" ? (
                    <span className="scout-todo-half-ring" aria-hidden="true" />
                  ) : (
                    <span
                      className="size-3.5 shrink-0 rounded-full bg-muted"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate text-sm font-medium text-foreground">
                    {allComplete ? "All tasks complete" : activeItem.label}
                  </span>
                </div>
                {activeItem.subtasks && activeItem.subtasks.length > 0 && (
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    ↳ {activeItem.subtasks.length}
                  </span>
                )}
              </div>

              {!allComplete && activeSubtask && (
                <div className="flex min-w-0 items-center gap-1.5 ps-4">
                  <span className="scout-todo-elbow" aria-hidden="true" />
                  <span className="truncate text-sm text-muted-foreground">
                    {activeSubtask.label}
                  </span>
                </div>
              )}

              {!allComplete && !activeSubtask && nextItem && (
                <div className="flex min-w-0 items-center gap-1.5 ps-4">
                  <span className="scout-todo-elbow" aria-hidden="true" />
                  <span className="truncate text-sm text-muted-foreground">
                    Next: {nextItem.label}
                  </span>
                </div>
              )}
            </div>
          )}

          <CollapsibleContent className="outline-none">
            <div className="flex max-h-64 flex-col gap-2 overflow-y-auto px-3.5 py-3 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none">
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
                            className="size-4 shrink-0 text-success"
                            aria-hidden="true"
                          />
                        ) : isRunning ? (
                          <span
                            className="scout-todo-half-ring"
                            aria-hidden="true"
                          />
                        ) : (
                          <span
                            className={cn(
                              "size-3.5 shrink-0 rounded-full",
                              isBlocked ? "bg-destructive/20" : "bg-muted",
                            )}
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={cn(
                            "truncate text-sm",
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
                        {item.subagent && (
                          <span className="text-xs text-muted-foreground">
                            {item.subagent}
                          </span>
                        )}
                        {item.subtasks && item.subtasks.length > 0 && (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            ↳ {item.subtasks.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {item.subtasks && item.subtasks.length > 0 && (
                      <div className="ms-5 flex flex-col gap-1">
                        {item.subtasks.map((subtask) => (
                          <div
                            key={subtask.id}
                            className="flex items-center gap-1.5 text-xs"
                          >
                            <span
                              className="scout-todo-elbow"
                              aria-hidden="true"
                            />
                            <span
                              className={cn(
                                subtask.status === "done"
                                  ? "line-through text-muted-foreground"
                                  : "text-foreground",
                              )}
                            >
                              {subtask.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CollapsibleContent>

          {confirmActions.length > 0 && onQuickConfirm && (
            <div className="flex flex-wrap items-center justify-end gap-1.5 px-3.5 pt-1 pb-3">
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
      </Collapsible>
    </div>
  );
}
