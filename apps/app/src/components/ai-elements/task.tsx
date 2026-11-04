"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { CheckIcon, CircleDashedIcon, TriangleAlertIcon } from "@indisoftpro/ui/components/ui/icons";
import { GradientPlanCard, type GradientPlanCardProps } from "@/components/assistant/cards/gradient-plan-card";

export interface TaskProps extends GradientPlanCardProps {}

/**
 * Task / Plan card for Sidekick-grade multi-step execution.
 */
export function Task(props: TaskProps) {
  return <GradientPlanCard {...props} />;
}

export interface TaskItemProps extends React.HTMLAttributes<HTMLDivElement> {
  status?: "pending" | "running" | "completed" | "failed";
  children: React.ReactNode;
}

export function TaskItem({
  status = "pending",
  children,
  className,
  ...props
}: TaskItemProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
        status === "completed" && "text-muted-foreground line-through",
        status === "failed" && "text-destructive",
        status === "running" && "bg-muted/50 text-foreground font-semibold",
        className,
      )}
      {...props}
    >
      <TaskItemStatus status={status} />
      <span>{children}</span>
    </div>
  );
}

export function TaskItemStatus({
  status,
}: {
  status?: "pending" | "running" | "completed" | "failed";
}) {
  if (status === "completed") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full bg-emerald-600 text-white">
        <CheckIcon className="size-2.5 stroke-[3]" />
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full border-2 border-primary border-t-transparent animate-spin" />
    );
  }
  if (status === "failed") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full bg-destructive text-white">
        <TriangleAlertIcon className="size-2.5" />
      </span>
    );
  }
  return <CircleDashedIcon className="size-4 text-muted-foreground/60" />;
}
