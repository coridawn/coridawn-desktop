"use client";

import * as React from "react";
import { ArrowUpRightIcon } from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export type ReferenceCellVariant = "chip" | "inline";

export interface ReferenceCellProps {
  children: React.ReactNode;
  href?: string | null;
  label?: string;
  /** Visual style: tinted pill chip (FK columns) or clean inline link (primary titles). */
  variant?: ReferenceCellVariant;
  /** Enable click-through redirect when `href` is present (default: true). */
  redirectEnabled?: boolean;
  /** True when the containing row already has its own primary click handler. */
  isRowClickable?: boolean;
  alwaysShowArrow?: boolean;
  onNavigate?: (href: string, e: React.MouseEvent<HTMLAnchorElement>) => void;
  onPrefetch?: (href: string) => void;
  onPeek?: () => void;
  className?: string;
}

/**
 * Airtable-style linked-record reference cell shared by both `DataTable` and `DataGrid`.
 * Stops row-click propagation so foreign-key chips jump directly to the referenced record.
 */
export function ReferenceCell({
  children,
  href,
  label = "Open referenced record",
  variant = "chip",
  redirectEnabled = true,
  isRowClickable: _isRowClickable,
  alwaysShowArrow = false,
  onNavigate,
  onPrefetch,
  onPeek,
  className,
}: ReferenceCellProps): React.ReactElement {
  const canRedirect = Boolean(redirectEnabled && href);

  if (!canRedirect || !href) {
    if (variant === "chip") {
      return (
        <span
          className={cn(
            "inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-border/80 bg-surface-secondary px-2 py-0.5 text-label text-foreground",
            className,
          )}
        >
          <span className="min-w-0 truncate">{children}</span>
        </span>
      );
    }
    return <div className={cn("min-w-0 truncate", className)}>{children}</div>;
  }

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.stopPropagation();
    if (e.shiftKey && onPeek) {
      e.preventDefault();
      onPeek();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.button !== 0) return;
    if (onNavigate) {
      e.preventDefault();
      onNavigate(href, e);
    }
  };

  if (variant === "chip") {
    return (
      <a
        href={href}
        aria-label={label}
        title={label}
        data-slot="reference-cell"
        data-variant="chip"
        onMouseEnter={() => onPrefetch?.(href)}
        onFocus={() => onPrefetch?.(href)}
        onClick={handleClick}
        className={cn(
          "group/ref inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-border/80 bg-surface-secondary px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-badge-info-border hover:bg-badge-info/45 hover:text-badge-info-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <span className="min-w-0 truncate">{children}</span>
        <ArrowUpRightIcon
          className={cn(
            "size-3 shrink-0 transition-opacity motion-reduce:transition-none",
            alwaysShowArrow
              ? "opacity-80"
              : "opacity-0 group-hover/ref:opacity-80 group-focus-visible/ref:opacity-80",
          )}
          aria-hidden="true"
        />
      </a>
    );
  }

  return (
    <div
      data-slot="reference-cell"
      data-variant="inline"
      className={cn(
        "group/ref flex min-w-0 w-full items-center justify-between gap-1.5",
        className,
      )}
    >
      <a
        href={href}
        title={label}
        onMouseEnter={() => onPrefetch?.(href)}
        onFocus={() => onPrefetch?.(href)}
        onClick={handleClick}
        className="inline-flex max-w-full min-w-0 items-center gap-1 font-medium text-foreground underline-offset-2 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 truncate">{children}</span>
        <ArrowUpRightIcon
          className={cn(
            "size-3 shrink-0 text-muted-foreground transition-opacity motion-reduce:transition-none",
            alwaysShowArrow
              ? "opacity-80"
              : "opacity-0 group-hover/ref:opacity-80 group-focus-visible/ref:opacity-80",
          )}
          aria-hidden="true"
        />
      </a>
    </div>
  );
}
