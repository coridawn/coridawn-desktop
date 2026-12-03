"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChevronLeftIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  PageTopBarLeft,
  PageTopBarRight,
  TopBarPrevNextStepper,
  useOptionalPageTopBar,
  useTopBarLink,
  type TopBarPrevNextStepperProps,
} from "@indisoftpro/ui/components/ui/page-top-bar";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface FormPageProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Polaris v2 centered form workspace container (`max-w-6xl`).
 */
export function FormPage({
  children,
  className,
}: FormPageProps): React.ReactElement {
  return (
    <div
      data-slot="form-page"
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-4 sm:px-6",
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
  parentIcon?: React.ReactNode;
  badge?: React.ReactNode;
  metadata?: React.ReactNode;
  /** Controls placed opposite the H1 title inside the page canvas (e.g. type toggle) */
  inlineActions?: React.ReactNode;
  /** Secondary actions projected to Top Bar Right */
  actions?: React.ReactNode;
  /** Primary header CTA (automatically hidden when floating ContextualSaveBar is active) */
  primaryAction?: React.ReactNode;
  /** Joined prev/next stepper projected into Top Bar Right */
  prevNext?: TopBarPrevNextStepperProps;
  /** Project back breadcrumb & actions into unified 52px Top Bar when inside AppFrame */
  projectToTopBar?: boolean;
  className?: string;
}

/**
 * FormPageHeader (Shopify Polaris Sept 2026 Create/Edit Form Archetype):
 * Projects the `<` back pill + parent label to Top Bar Left and page actions +
 * prev/next stepper to Top Bar Right, keeping only clean Title + Badge + quiet
 * inline metadata inside the page canvas.
 */
export function FormPageHeader({
  title,
  subtitle,
  backHref,
  backLabel = "Back",
  backAction,
  onBackClick,
  parentIcon,
  badge,
  metadata,
  inlineActions,
  actions,
  primaryAction,
  prevNext,
  projectToTopBar = true,
  className,
}: FormPageHeaderProps): React.ReactElement {
  const topBar = useOptionalPageTopBar();
  const LinkComp = useTopBarLink();
  const canProject = Boolean(projectToTopBar && topBar);
  const showPrimaryAction = !topBar?.isSaveBarActive;

  const backControl = backAction ? (
    <div className="flex min-w-0 items-center gap-1.5">
      {backAction}
      {parentIcon}
      {backLabel && backLabel !== "Back" ? (
        backHref ? (
          <LinkComp
            href={backHref}
            onClick={onBackClick}
            className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
          >
            {backLabel}
          </LinkComp>
        ) : (
          <span className="truncate text-label font-medium text-muted-foreground max-sm:hidden">
            {backLabel}
          </span>
        )
      ) : null}
    </div>
  ) : backHref ? (
    <div className="flex min-w-0 items-center gap-1.5">
      <Button
        size="icon"
        variant="tertiary"
        render={
          <LinkComp
            href={backHref}
            onClick={onBackClick}
            aria-label={backLabel}
          />
        }
        className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
      >
        <ChevronLeftIcon className="size-4" aria-hidden="true" />
      </Button>
      {parentIcon}
      <LinkComp
        href={backHref}
        onClick={onBackClick}
        className="truncate text-label font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
      >
        {backLabel}
      </LinkComp>
    </div>
  ) : null;

  const rightCluster =
    actions || (showPrimaryAction && primaryAction) || prevNext ? (
      <div className="flex flex-wrap items-center gap-1.5 md:flex-nowrap md:shrink-0 md:whitespace-nowrap">
        {actions}
        {showPrimaryAction ? primaryAction : null}
        {prevNext ? <TopBarPrevNextStepper {...prevNext} /> : null}
      </div>
    ) : null;

  return (
    <div
      data-slot="form-page-header"
      className={cn("flex flex-col gap-1.5", className)}
    >
      {canProject && backControl ? (
        <PageTopBarLeft>{backControl}</PageTopBarLeft>
      ) : null}
      {canProject && rightCluster ? (
        <PageTopBarRight renderFallback>{rightCluster}</PageTopBarRight>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {!canProject && backControl ? (
            <div className="shrink-0">{backControl}</div>
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-title font-semibold tracking-tight text-foreground">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle ? (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
            {metadata ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
                {metadata}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {inlineActions}
          {!canProject && rightCluster ? rightCluster : null}
        </div>
      </div>
    </div>
  );
}

export interface FormPageGridProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Asymmetric 8 + 4 desktop grid matching Shopify Product editor.
 * Collapses cleanly to 1 column under `lg`.
 */
export function FormPageGrid({
  children,
  className,
}: FormPageGridProps): React.ReactElement {
  return (
    <div
      data-slot="form-page-grid"
      className={cn("grid grid-cols-1 gap-5 lg:grid-cols-12", className)}
    >
      {children}
    </div>
  );
}

export interface FormPageMainProps {
  children: React.ReactNode;
  className?: string;
}

export function FormPageMain({
  children,
  className,
}: FormPageMainProps): React.ReactElement {
  return (
    <div
      data-slot="form-page-main"
      className={cn("flex min-w-0 flex-col gap-5 lg:col-span-8", className)}
    >
      {children}
    </div>
  );
}

export interface FormPageAsideProps {
  children: React.ReactNode;
  className?: string;
}

export function FormPageAside({
  children,
  className,
}: FormPageAsideProps): React.ReactElement {
  return (
    <aside
      data-slot="form-page-aside"
      className={cn(
        "flex min-w-0 flex-col gap-4 -mt-4 lg:col-span-4 lg:sticky lg:top-0 lg:self-start",
        className,
      )}
    >
      {children}
    </aside>
  );
}
