"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface KanbanItem {
  id: string;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
}

export interface KanbanColumnDef {
  id: string;
  title: string;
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
          className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
        >
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {column.title}
            </span>
            <span className="text-xs tabular-nums text-muted-foreground">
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
                className="flex flex-col gap-1 rounded-md border border-border bg-surface p-2.5 text-left transition-colors hover:bg-muted/50"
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
