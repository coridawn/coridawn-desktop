"use client";

import * as React from "react";
import Link from "next/link";
import { ModuleBadgeIcon, type ModuleBadgeId } from "@coridawn/ui";
import { Button } from "@coridawn/ui/components/ui/button";
import { ChevronLeftIcon } from "@coridawn/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  PageTopBarLeft,
  PageTopBarRight,
  TopBarPrevNextStepper,
  useOptionalPageTopBar,
  type TopBarPrevNextStepperProps,
} from "@coridawn/ui/components/ui/page-top-bar";
import { cn } from "@coridawn/ui/lib/utils";
import { APP_MODULE_BY_ID, resolveActiveAppModule } from "@/config/app-modules";
import { useCompanyPathname } from "@/lib/company-urls";
import { StarToggle, type StarToggleProps } from "./star-toggle";

const MODULE_HUB_ROUTES = new Set([
  "/vouchers",
  "/sales",
  "/sales/invoices",
  "/purchases",
  "/purchases/bills",
  "/parties",
  "/items",
  "/banking",
  "/gst",
  "/reports",
  "/analytics",
  "/accounting/cost-centres",
  "/automation",
  "/accounting/fixed-assets",
  "/manufacturing",
  "/capture/inbox",
  "/import",
]);

export type SceneHeaderVariant = "index" | "analytics" | "form" | "detail";

export interface SceneHeaderProps {
  /** Header layout archetype (defaults to "index") */
  variant?: SceneHeaderVariant;
  module?: ModuleBadgeId;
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
  module,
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
  const rawPathname = useCompanyPathname();
  const cleanPathname =
    (rawPathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  const resolvedModule = module ?? resolveActiveAppModule(cleanPathname);
  const useModuleBadge =
    module !== undefined ||
    (resolvedModule !== null &&
      (variant === "index" || variant === "analytics") &&
      (MODULE_HUB_ROUTES.has(cleanPathname) ||
        APP_MODULE_BY_ID.get(resolvedModule)?.overviewHref === cleanPathname));
  const resolvedIcon =
    useModuleBadge && resolvedModule ? (
      <ModuleBadgeIcon
        module={resolvedModule}
        variant="medallion"
        surface="none"
        size={variant === "analytics" ? "xs" : "sm"}
      />
    ) : (
      icon
    );
  const useTopBarActions =
    projectActionsToTopBar ??
    (variant === "analytics" || variant === "form");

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
        {resolvedIcon ? <span className="shrink-0">{resolvedIcon}</span> : null}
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
            {resolvedIcon ? (
              <span className="shrink-0">{resolvedIcon}</span>
            ) : null}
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
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon"
                variant="tertiary"
                render={
                  <Link
                    href={parentHref}
                    aria-label={
                      parentLabel ? `Back to ${parentLabel}` : "Go back"
                    }
                  />
                }
                className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-fill-secondary hover:text-foreground"
              >
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
            }
          />
          <TooltipPopup side="bottom">
            {parentLabel ? `Back to ${parentLabel}` : "Go back"}
          </TooltipPopup>
        </Tooltip>
        {resolvedIcon ? <span className="shrink-0">{resolvedIcon}</span> : null}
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-60 flex-1 flex-col gap-0.5 sm:min-w-72">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {variant === "index" && resolvedIcon ? (
              <span className="shrink-0">{resolvedIcon}</span>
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
