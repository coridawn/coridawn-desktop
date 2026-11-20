"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface SecondarySidebarShellProps {
  ariaLabel: string;
  header: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** When true, plays enter transition on client navigation. False/omitted on initial render to prevent CLS. */
  entering?: boolean;
  /** Width token class ("w-nav-section" for 164px section sidebars, "w-nav-secondary" for 240px settings sidebar) */
  widthClassName?: string;
  className?: string;
}

export function SecondarySidebarShell({
  ariaLabel,
  header,
  children,
  footer,
  entering = false,
  widthClassName = "w-nav-secondary",
  className,
}: SecondarySidebarShellProps): React.ReactElement {
  return (
    <aside
      aria-label={ariaLabel}
      className={cn(
        "flex h-dvh shrink-0 flex-col border-l border-shell-border bg-shell-bg text-shell-text select-none print:hidden",
        widthClassName,
        entering &&
          "transition-[transform,opacity] duration-base ease-enter delay-60 motion-reduce:transition-none",
        className,
      )}
    >
      {/* Top Header Region */}
      <div className="flex shrink-0 flex-col gap-2.5 px-2.5 pt-3 pb-2">
        {header}
      </div>

      {/* Scrollable Navigation Items */}
      <nav
        aria-label={ariaLabel}
        className="shell-nav-scroll flex-1 overflow-y-auto px-2.5 py-1"
      >
        <div key={ariaLabel} className="secondary-nav-stagger">
          {children}
        </div>
      </nav>

      {/* Optional Pinned Bottom Region */}
      {footer && (
        <div className="shrink-0 border-t border-shell-border px-2 py-2">
          {footer}
        </div>
      )}
    </aside>
  );
}
