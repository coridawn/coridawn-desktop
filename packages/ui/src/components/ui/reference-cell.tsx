"use client";

import * as React from "react";
import { ArrowUpRightIcon } from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export type ReferenceCellVariant = "chip" | "inline";

export interface ReferenceCellProps {
  children: React.ReactNode;
  href?: string | null;
  label?: string;
  /** Visual style: preserved for backwards compatibility; both render as normal clean cell text with a hover jump button. */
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
 * Airtable/Monday-style linked-record reference cell shared by both `DataTable` and `DataGrid`.
 * Renders the value as normal cell text (so clicking focuses/edits cleanly) and reveals a
 * hover jump button to open the referenced record in its own table.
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
    return (
      <div
        data-slot="reference-cell"
        data-variant={variant}
        className={cn(
          "min-w-0 truncate text-sm text-foreground",
          className,
        )}
      >
        {children}
      </div>
    );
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

  return (
    <div
      data-slot="reference-cell"
      data-variant={variant}
      className={cn(
        "group/ref flex w-full min-w-0 items-center justify-between gap-1.5 text-sm text-foreground",
        className,
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <Tooltip>
        <TooltipTrigger
          render={
            <a
              href={href}
              aria-label={label}
              onMouseEnter={() => onPrefetch?.(href)}
              onFocus={() => onPrefetch?.(href)}
              onClick={handleClick}
              className={cn(
                "inline-flex size-7 shrink-0 items-center justify-center rounded-control text-muted-foreground transition-[opacity,color,background-color] duration-fast hover:bg-surface-hover hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                alwaysShowArrow
                  ? "opacity-80"
                  : "opacity-0 group-hover/cell:opacity-100 group-focus-within/cell:opacity-100 group-hover/ref:opacity-100",
              )}
            >
              <ArrowUpRightIcon className="size-4" aria-hidden="true" />
            </a>
          }
        />
        <TooltipPopup>{label}</TooltipPopup>
      </Tooltip>
    </div>
  );
}
