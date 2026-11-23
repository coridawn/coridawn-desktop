"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  SparklesIcon,
  BellIcon,
  HelpCircleIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface PageHeaderProps {
  /** Section icon component */
  icon?: React.ComponentType<{ className?: string }>;
  /** Accent colour class for the icon, e.g. text-chart-1 */
  iconColor?: string;
  /** Background colour class for the soft icon container, e.g. bg-chart-1/10 */
  iconBg?: string;
  /** Page title */
  title: string;
  /** One-line plain English description */
  description?: string;
  /** Breadcrumbs or context pill */
  breadcrumbs?: React.ReactNode;
  /** Single primary CTA button (marked data-primary-cta) */
  primaryAction?: React.ReactNode;
  /** Secondary action buttons */
  secondaryActions?: React.ReactNode;
  /** Underline tabs or saved views strip */
  tabs?: React.ReactNode;
  /** Search bar trigger or search input */
  onSearchClick?: () => void;
  /** Sparkle / Ask AI button handler */
  onAskAiClick?: () => void;
  /** Notifications button handler */
  onNotificationsClick?: () => void;
  /** Help button handler */
  onHelpClick?: () => void;
  className?: string;
}

export function PageHeader({
  icon: Icon,
  iconColor = "text-primary",
  iconBg = "bg-primary/10",
  title,
  description,
  breadcrumbs,
  primaryAction,
  secondaryActions,
  tabs,
  onSearchClick,
  onAskAiClick,
  onNotificationsClick,
  onHelpClick,
  className,
}: PageHeaderProps): React.ReactElement {
  return (
    <header
      data-slot="page-header"
      className={cn(
        "sticky top-0 z-10 flex flex-col gap-4 border-b border-border bg-surface/95 px-6 pt-5 pb-4 backdrop-blur-xs max-sm:px-4",
        className,
      )}
    >
      {breadcrumbs && (
        <div className="text-meta text-muted-foreground">{breadcrumbs}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {Icon && (
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-md border border-border/50",
                iconBg,
                iconColor,
              )}
            >
              <Icon className="size-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-title text-foreground truncate">{title}</h1>
            {description && (
              <p className="text-meta text-muted-foreground truncate">
                {description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
          {/* Quick utility actions */}
          <div className="flex items-center gap-1 text-muted-foreground">
            {onSearchClick && (
              <Button
                size="icon"
                variant="tertiary"
                onClick={onSearchClick}
                title="Search (Ctrl+K)"
              >
                <SearchIcon className="size-4" />
              </Button>
            )}
            {onAskAiClick && (
              <Button
                size="sm"
                variant="secondary"
                onClick={onAskAiClick}
                className="text-ai hover:text-ai"
                title="Ask AI assistant"
              >
                <SparklesIcon className="size-4 text-ai" />
                <span className="max-sm:hidden">Ask AI</span>
              </Button>
            )}
            {onNotificationsClick && (
              <Button
                size="icon"
                variant="tertiary"
                onClick={onNotificationsClick}
                title="Notifications"
              >
                <BellIcon className="size-4" />
              </Button>
            )}
            {onHelpClick && (
              <Button
                size="icon"
                variant="tertiary"
                onClick={onHelpClick}
                title="Help & guides"
              >
                <HelpCircleIcon className="size-4" />
              </Button>
            )}
          </div>

          {(secondaryActions || primaryAction) && (
            <div className="flex flex-wrap items-center gap-2">
              {secondaryActions}
              {primaryAction}
            </div>
          )}
        </div>
      </div>

      {tabs && <div className="-mb-4 border-t border-border pt-2">{tabs}</div>}
    </header>
  );
}
