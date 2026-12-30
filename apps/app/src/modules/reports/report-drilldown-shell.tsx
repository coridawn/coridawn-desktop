"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  ArrowLeftIcon,
  ChevronRightIcon,
} from "@coridawn/ui/components/ui/icons";

export interface DrilldownCrumb {
  label: string;
  href?: string;
}

export interface ReportDrilldownShellProps {
  title: string;
  subtitle?: string;
  breadcrumbs: DrilldownCrumb[];
  /** URL stepped back to when pressing Esc or clicking Back */
  parentHref?: string;
  /** Optional toolbar actions (T-format toggle, Group/Ledger toggle, etc.) */
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** CSS selector for drillable rows to enable keyboard ↑/↓/Enter navigation */
  rowSelector?: string;
}

/**
 * Unified TallyPrime-inspired drill-down shell with interactive trail breadcrumbs
 * and keyboard navigation (ArrowUp / ArrowDown row focus, Enter to drill deeper,
 * Escape to step back one level).
 */
export function ReportDrilldownShell({
  title,
  subtitle,
  breadcrumbs,
  parentHref,
  actions,
  children,
  rowSelector = "[data-drill-href]",
}: ReportDrilldownShellProps) {
  const router = useRouter();
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "Escape" && parentHref) {
        e.preventDefault();
        router.push(parentHref);
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const root = containerRef.current;
        if (!root) return;
        const rows = Array.from(
          root.querySelectorAll<HTMLElement>(rowSelector),
        );
        if (rows.length === 0) return;
        const activeIdx = rows.indexOf(document.activeElement as HTMLElement);
        const nextIdx =
          e.key === "ArrowDown"
            ? activeIdx < rows.length - 1
              ? activeIdx + 1
              : 0
            : activeIdx > 0
              ? activeIdx - 1
              : rows.length - 1;
        e.preventDefault();
        rows[nextIdx]?.focus();
        return;
      }

      if (e.key === "Enter") {
        const el = document.activeElement as HTMLElement | null;
        const href = el?.getAttribute("data-drill-href");
        if (href) {
          e.preventDefault();
          router.push(href);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [parentHref, router, rowSelector]);

  return (
    <main
      ref={containerRef}
      className="flex w-full max-w-full flex-col gap-5 px-5 py-4"
    >
      {/* Trail Breadcrumb Bar */}
      <nav
        aria-label="Report drill-down trail"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-secondary px-3 py-2 text-xs"
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {parentHref && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              shape="control"
              className="h-7 px-2 me-1"
              render={<Link href={parentHref} />}
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              <span>Back</span>
            </Button>
          )}
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && (
                  <ChevronRightIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                {crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="rounded px-1.5 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={isLast ? "page" : undefined}
                    className={cn(
                      "px-1.5 py-0.5",
                      isLast
                        ? "font-semibold text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>
        <div className="hidden items-center gap-1.5 text-muted-foreground sm:flex">
          <Badge variant="secondary">↑↓ Navigate</Badge>
          <Badge variant="secondary">Enter Drill</Badge>
          <Badge variant="secondary">Esc Back</Badge>
        </div>
      </nav>

      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </header>

      {children}
    </main>
  );
}
