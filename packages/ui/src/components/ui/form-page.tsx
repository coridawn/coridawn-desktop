"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import { ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";
import {
  PageTopBarLeft,
  TopBarPrevNextStepper,
  useOptionalPageTopBar,
  useTopBarLink,
  type TopBarPrevNextStepperProps,
} from "@coridawn/ui/components/ui/page-top-bar";
import { cn } from "@coridawn/ui/lib/utils";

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
        "flex w-full flex-col gap-5 pt-0 pb-8",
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
  /** Optional tab strip pinned cleanly inside the sticky header */
  tabs?: React.ReactNode;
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
  tabs,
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
        <ChevronLeftIcon aria-hidden="true" />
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
      className={cn(
        "sticky top-0 z-20 flex w-full flex-col gap-2 border-b border-border/60 bg-frame-bg px-4 py-3 sm:px-6 print:static print:border-b-0 print:px-0",
        className,
      )}
    >
      {canProject && backControl ? (
        <PageTopBarLeft>{backControl}</PageTopBarLeft>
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
          {rightCluster}
        </div>
      </div>

      {tabs ? <div className="pt-1">{tabs}</div> : null}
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
      className={cn("grid grid-cols-1 gap-5 px-4 sm:px-6 lg:grid-cols-12", className)}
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
      className={cn(
        "flex min-w-0 flex-col gap-5 lg:col-span-12 xl:col-span-8",
        className,
      )}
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
        "hidden min-w-0 flex-col gap-4 xl:col-span-4 xl:sticky xl:top-20 xl:flex xl:self-start",
        className,
      )}
    >
      {children}
    </aside>
  );
}
