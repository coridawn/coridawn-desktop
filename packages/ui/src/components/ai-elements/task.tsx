"use client";

import type { ComponentProps } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  ChevronDownIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export const TaskItemFile = ({
  children,
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    className={cn(
      "inline-flex items-center gap-1 rounded-badge border border-border bg-surface-secondary px-1.5 py-0.5 text-xs text-foreground",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export const TaskItem = ({
  children,
  className,
  ...props
}: ComponentProps<"div">) => (
  <div className={cn("text-xs text-muted-foreground", className)} {...props}>
    {children}
  </div>
);

export const Task = ({
  defaultOpen = false,
  className,
  ...props
}: ComponentProps<typeof Collapsible>) => (
  <Collapsible
    data-slot="ai-task"
    className={cn("w-full", className)}
    defaultOpen={defaultOpen}
    {...props}
  />
);

export type TaskTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  title: string;
};

export const TaskTrigger = ({
  children,
  className,
  title,
  ...props
}: TaskTriggerProps) => (
  <CollapsibleTrigger
    type="button"
    className={cn(
      "group flex w-fit cursor-pointer items-center gap-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground",
      className,
    )}
    {...props}
  >
    {children ?? (
      <>
        <SearchIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{title}</span>
        <ChevronDownIcon
          className="size-3.5 shrink-0 transition-transform duration-200 group-data-panel-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </>
    )}
  </CollapsibleTrigger>
);

export const TaskContent = ({
  children,
  className,
  ...props
}: ComponentProps<typeof CollapsibleContent>) => (
  <CollapsibleContent className={cn("outline-none", className)} {...props}>
    <div className="mt-1.5 flex flex-col gap-1.5 border-s-2 border-border ps-3">
      {children}
    </div>
  </CollapsibleContent>
);
