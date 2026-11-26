"use client";

import * as React from "react";
import { ArrowLeftIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface FormPageProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Polaris v2 operational record/master form container with constrained max-width
 * and zero horizontal overflow on mobile viewports.
 */
export function FormPage({
  children,
  className,
}: FormPageProps): React.ReactElement {
  return (
    <div
      data-slot="form-page"
      className={cn(
        "mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 py-5 sm:px-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface FormPageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  backAction?: React.ReactNode;
  onBackClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  badge?: React.ReactNode;
  metadata?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function FormPageHeader({
  title,
  subtitle,
  backHref,
  backLabel = "Back",
  backAction,
  onBackClick,
  badge,
  metadata,
  actions,
  className,
}: FormPageHeaderProps): React.ReactElement {
  return (
    <header
      data-slot="form-page-header"
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {backAction ? (
          backAction
        ) : backHref ? (
          <a
            href={backHref}
            onClick={onBackClick}
            aria-label={backLabel}
            className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </a>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground break-words">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle ? (
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          ) : null}
          {metadata ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {metadata}
            </div>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </header>
  );
}

export interface FormPageGridProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * 2-column Polaris form grid (8 cols primary content + 4 cols sticky right rail),
 * collapsing cleanly to 1 stacked column below lg (`1024px`).
 */
export function FormPageGrid({
  children,
  className,
}: FormPageGridProps): React.ReactElement {
  return (
    <div
      data-slot="form-page-grid"
      className={cn("grid grid-cols-1 gap-6 lg:grid-cols-12", className)}
    >
      {children}
    </div>
  );
}

export function FormPageMain({
  children,
  className,
}: FormPageGridProps): React.ReactElement {
  return (
    <div
      data-slot="form-page-main"
      className={cn("flex min-w-0 flex-col gap-6 lg:col-span-8", className)}
    >
      {children}
    </div>
  );
}

export function FormPageAside({
  children,
  className,
}: FormPageGridProps): React.ReactElement {
  return (
    <aside
      data-slot="form-page-aside"
      className={cn(
        "flex min-w-0 flex-col gap-6 lg:col-span-4 lg:sticky lg:top-16 lg:self-start",
        className,
      )}
    >
      {children}
    </aside>
  );
}
