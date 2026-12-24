"use client";

import * as React from "react";
import { ArrowUpRightIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface EntityReferenceCellProps {
  children: React.ReactNode;
  href: string | null | undefined;
  label?: string;
  alwaysShowArrow?: boolean;
  onNavigate?: (href: string, e: React.MouseEvent<HTMLAnchorElement>) => void;
  onPrefetch?: (href: string) => void;
  onPeek?: () => void;
}

export function EntityReferenceCell({
  children,
  href,
  label = "Open referenced record",
  alwaysShowArrow = false,
  onNavigate,
  onPrefetch,
  onPeek,
}: EntityReferenceCellProps): React.ReactElement {
  if (!href) {
    return <div className="min-w-0 truncate">{children}</div>;
  }

  return (
    <div className="flex min-w-0 w-full items-center justify-between gap-1.5">
      <div className="min-w-0 flex-1 truncate">{children}</div>
      <a
        href={href}
        aria-label={label}
        title={label}
        data-always-visible={alwaysShowArrow || undefined}
        onMouseEnter={() => onPrefetch?.(href)}
        onFocus={() => onPrefetch?.(href)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.shiftKey && onPeek) {
            e.preventDefault();
            onPeek();
            return;
          }
          // Let Cmd/Ctrl/Middle-click open a new tab natively
          if (e.metaKey || e.ctrlKey || e.altKey || e.button !== 0) return;
          if (onNavigate) {
            e.preventDefault();
            onNavigate(href, e);
          }
        }}
        className={cn(
          "cd-ref-jump inline-flex size-6 shrink-0 items-center justify-center rounded-control text-muted-foreground hover:bg-surface-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          !alwaysShowArrow &&
            "opacity-0 pointer-events-none group-hover/row:opacity-100 group-hover/row:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto",
        )}
      >
        <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}
