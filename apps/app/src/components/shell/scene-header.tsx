"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import { ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";
import {
  PageTopBarLeft,
  PageTopBarRight,
  TopBarPrevNextStepper,
  useOptionalPageTopBar,
  type TopBarPrevNextStepperProps,
} from "@coridawn/ui/components/ui/page-top-bar";
import { cn } from "@coridawn/ui/lib/utils";
import { StarToggle, type StarToggleProps } from "./star-toggle";

export type SceneHeaderVariant = "index" | "analytics" | "form" | "detail";

export interface SceneHeaderProps {
  /** Header layout archetype (defaults to "index") */
  variant?: SceneHeaderVariant;
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  /** Structured header status chips (capped at 3 per SURFACES.md) */
  chips?: React.ReactNode[];
  actions?: React.ReactNode;
  parentHref?: string;
  parentLabel?: string;
  prevNext?: TopBarPrevNextStepperProps;
  filterBar?: React.ReactNode;
  starProps?: StarToggleProps;
  hideStarToggle?: boolean;
  /** Project right actions to the unified 52px Top Bar Right slot */
  projectActionsToTopBar?: boolean;
  className?: string;
}

export function SceneHeader({
  variant = "index",
  icon,
  title,
  description,
  badge,
  chips,
  actions,
  parentHref,
  parentLabel,
  prevNext,
  filterBar,
  starProps,
  hideStarToggle = false,
  projectActionsToTopBar,
  className,
}: SceneHeaderProps) {
  const topBar = useOptionalPageTopBar();
  const useTopBarActions =
    projectActionsToTopBar ??
    (variant === "analytics" || variant === "form" || variant === "detail");

  const star = hideStarToggle ? null : <StarToggle {...starProps} />;
  const visibleChips = chips ? chips.slice(0, 3) : null;
  const rightCluster =
    actions || prevNext ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {actions}
        {prevNext ? <TopBarPrevNextStepper {...prevNext} /> : null}
      </div>
    ) : null;

  if (variant === "analytics") {
    const analyticsTopLeft = (
      <div className="hidden min-w-0 items-center gap-2 sm:flex">
        {icon ? <span className="shrink-0">{icon}</span> : null}
        <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {badge}
        {star}
        {description ? (
          <span className="hidden truncate text-xs text-muted-foreground md:inline">
            {description}
          </span>
        ) : null}
      </div>
    );

    return (
      <div
        data-slot="scene-header"
        data-archetype="analytics"
        className={cn("flex flex-col gap-3 print:hidden", className)}
      >
        <PageTopBarLeft fallback={analyticsTopLeft}>
          {analyticsTopLeft}
        </PageTopBarLeft>
        {rightCluster ? (
          <PageTopBarRight renderFallback={!topBar}>
            {rightCluster}
          </PageTopBarRight>
        ) : null}
        <div className="flex flex-col gap-0.5 sm:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {icon ? <span className="shrink-0">{icon}</span> : null}
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {star}
            {visibleChips ? visibleChips : badge}
          </div>
          {description ? (
            <p className="text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {filterBar}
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
            <Link
              href={parentHref}
              aria-label={parentLabel ? `Back to ${parentLabel}` : "Go back"}
            />
          }
          className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        {icon ? <span className="shrink-0">{icon}</span> : null}
        {parentLabel ? (
          <Link
            href={parentHref}
            className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
          >
            {parentLabel}
          </Link>
        ) : null}
      </div>
    ) : null;

  return (
    <header
      data-slot="scene-header"
      data-archetype={variant}
      className={cn("flex flex-col gap-3", className)}
    >
      {backTopLeft ? <PageTopBarLeft>{backTopLeft}</PageTopBarLeft> : null}
      {useTopBarActions && rightCluster ? (
        <PageTopBarRight renderFallback>{rightCluster}</PageTopBarRight>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-60 flex-1 flex-col gap-0.5 sm:min-w-72">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {variant === "index" && icon ? (
              <span className="shrink-0">{icon}</span>
            ) : null}
            <h1 className="truncate text-title font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {star}
            {visibleChips ? visibleChips : badge}
          </div>
          {description ? (
            <p className="max-w-2xl text-xs text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>

        {!useTopBarActions && rightCluster ? (
          <div className="flex flex-wrap items-center justify-end gap-1.5 max-sm:w-full max-sm:justify-start print:hidden">
            {rightCluster}
          </div>
        ) : null}
      </div>

      {filterBar}
    </header>
  );
}
