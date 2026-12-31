"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

export interface KanbanItem {
  id: string;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
}

export interface KanbanColumnDef {
  id: string;
  title: string;
  dotClassName?: string;
  items: KanbanItem[];
}

export interface KanbanProps {
  columns: KanbanColumnDef[];
  onItemClick?: (item: KanbanItem, columnId: string) => void;
  className?: string;
}

export function Kanban({ columns, onItemClick, className }: KanbanProps) {
  return (
    <div
      data-slot="kanban"
      className={cn("grid grid-cols-1 gap-4 md:grid-cols-3", className)}
    >
      {columns.map((column) => (
        <div
          key={column.id}
          className="flex flex-col gap-2.5 rounded-xl bg-surface-secondary/70 p-3"
        >
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  column.dotClassName ?? "bg-muted-foreground/60",
                )}
              />
              <span className="truncate text-xs font-semibold text-foreground">
                {column.title}
              </span>
            </div>
            <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {column.items.length}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {column.items.map((item) => (
              <div
                key={item.id}
                role={onItemClick ? "button" : undefined}
                tabIndex={onItemClick ? 0 : undefined}
                onClick={() => onItemClick?.(item, column.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onItemClick?.(item, column.id);
                  }
                }}
                className="flex flex-col gap-1 rounded-xl bg-card p-3 text-left shadow-100 transition-[box-shadow,background-color] duration-fast ease-standard hover:shadow-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="text-sm font-medium text-foreground">
                  {item.title}
                </div>
                {item.subtitle ? (
                  <div className="text-xs text-muted-foreground">
                    {item.subtitle}
                  </div>
                ) : null}
                {item.meta ? (
                  <div className="pt-1 text-xs tabular-nums text-foreground">
                    {item.meta}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
