"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";
import {
  PageTopBarLeft,
  PageTopBarRight,
  TopBarPrevNextStepper,
  useOptionalPageTopBar,
  useTopBarLink,
  type TopBarPrevNextStepperProps,
} from "@coridawn/ui/components/ui/page-top-bar";

export type PageHeaderArchetype = "index" | "analytics" | "form" | "detail";

export interface PageHeaderProps {
  /** Header layout archetype matching Shopify Sept 2026 Admin UI */
  variant?: PageHeaderArchetype;
  /** Optional section icon component */
  icon?: React.ComponentType<{ className?: string }>;
  /** Accent colour class for the icon */
  iconColor?: string;
  /** Soft icon tint class when shown */
  iconBg?: string;
  /** Primary page heading */
  title: React.ReactNode;
  /** Concise inline meta/freshness text (or 1-line subtitle on index views) */
  description?: React.ReactNode;
  /** Optional status/type badge rendered inline beside the title */
  badge?: React.ReactNode;
  /** Structured header status chips (capped at 3 per SURFACES.md) */
  chips?: React.ReactNode[];
  /** Optional star/favorite toggle rendered beside title */
  starToggle?: React.ReactNode;
  /** Parent section link projected into Top Bar Left on form/detail archetypes */
  parentHref?: string;
  parentLabel?: string;
  breadcrumbs?: React.ReactNode;
  /** Primary page CTA pill (automatically yields on form views while floating Save bar is active) */
  primaryAction?: React.ReactNode;
  /** Secondary pill actions */
  secondaryActions?: React.ReactNode;
  /** Joined up/down prev-next stepper on detail/edit views */
  prevNext?: TopBarPrevNextStepperProps;
  /** Underline tabs or saved views strip below header */
  tabs?: React.ReactNode;
  /** Optional inline filter pill bar placed cleanly below header without divider rule */
  filterBar?: React.ReactNode;
  /** Project right actions to unified Top Bar Right slot (defaults true for analytics/form/detail) */
  projectActionsToTopBar?: boolean;
  className?: string;
}

/**
 * Canonical 4-archetype Polaris Sept 2026 PageHeader:
 * - `index`: crisp single-row H1 + badge/star + right pills + optional filter strip
 * - `analytics`: inline `icon + H1 + quiet freshness meta` in Top Bar Left + right pills + FilterPillBar
 * - `form`: `< Back + Parent` in Top Bar Left + floating SaveBar in Center + clean H1/badge in canvas
 * - `detail`: `< Back + Parent` in Top Bar Left + action cluster & prev/next stepper in Top Bar Right + clean H1/badges/meta in canvas
 */
export function PageHeader({
  variant = "index",
  icon: Icon,
  iconColor = "text-primary",
  title,
  description,
  badge,
  chips,
  starToggle,
  parentHref,
  parentLabel,
  breadcrumbs,
  primaryAction,
  secondaryActions,
  prevNext,
  tabs,
  filterBar,
  projectActionsToTopBar,
  className,
}: PageHeaderProps): React.ReactElement {
  const topBar = useOptionalPageTopBar();
  const LinkComp = useTopBarLink();
  const useTopBarActions =
    projectActionsToTopBar ??
    (variant === "analytics" || variant === "form" || variant === "detail");
  const showPrimaryAction = !(variant === "form" && topBar?.isSaveBarActive);

  const visibleChips = chips ? chips.slice(0, 3) : null;

  const rightCluster =
    secondaryActions || (showPrimaryAction && primaryAction) || prevNext ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {secondaryActions}
        {showPrimaryAction ? primaryAction : null}
        {prevNext ? <TopBarPrevNextStepper {...prevNext} /> : null}
      </div>
    ) : null;

  if (variant === "analytics") {
    const analyticsTopLeft = (
      <div className="flex min-w-0 items-center gap-2">
        {Icon ? <Icon className={cn("size-4 shrink-0", iconColor)} /> : null}
        <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {starToggle}
        {description ? (
          <span className="hidden truncate text-xs text-muted-foreground sm:inline">
            {description}
          </span>
        ) : null}
      </div>
    );

    return (
      <div
        data-slot="page-header"
        data-archetype="analytics"
        className={cn("flex flex-col gap-3", className)}
      >
        <PageTopBarLeft fallback={analyticsTopLeft}>
          {analyticsTopLeft}
        </PageTopBarLeft>
        {rightCluster ? (
          <PageTopBarRight renderFallback={!topBar}>
            {rightCluster}
          </PageTopBarRight>
        ) : null}
        {description ? (
          <p className="text-xs text-muted-foreground sm:hidden">
            {description}
          </p>
        ) : null}
        {filterBar}
        {tabs}
      </div>
    );
  }

  const backTopLeft =
    (variant === "form" || variant === "detail") && parentHref ? (
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          size="icon"
          variant="tertiary"
          render={
            <LinkComp
              href={parentHref}
              aria-label={parentLabel ? `Back to ${parentLabel}` : "Go back"}
            />
          }
          className="size-6 shrink-0 rounded-full shadow-border-inset text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
        >
          <ChevronLeftIcon className="size-5" aria-hidden="true" />
        </Button>
        {Icon ? <Icon className={cn("size-4 shrink-0", iconColor)} /> : null}
        {parentLabel ? (
          <LinkComp
            href={parentHref}
            className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
          >
            {parentLabel}
          </LinkComp>
        ) : null}
      </div>
    ) : null;

  return (
    <header
      data-slot="page-header"
      data-archetype={variant}
      className={cn("flex flex-col gap-3", className)}
    >
      {backTopLeft ? <PageTopBarLeft>{backTopLeft}</PageTopBarLeft> : null}
      {useTopBarActions && rightCluster ? (
        <PageTopBarRight renderFallback>{rightCluster}</PageTopBarRight>
      ) : null}

      {breadcrumbs ? (
        <div className="text-xs text-muted-foreground">{breadcrumbs}</div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {Icon && variant === "index" ? (
              <Icon className={cn("size-5 shrink-0", iconColor)} />
            ) : null}
            <h1 className="truncate text-title font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {visibleChips ? visibleChips : badge}
            {starToggle}
          </div>
          {description ? (
            <p className="text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>

        {!useTopBarActions && rightCluster ? (
          <div className="flex flex-wrap items-center gap-1.5 max-sm:w-full max-sm:justify-start">
            {rightCluster}
          </div>
        ) : null}
      </div>

      {filterBar}
      {tabs ? <div className="pt-1">{tabs}</div> : null}
    </header>
  );
}
