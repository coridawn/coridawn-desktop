"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  AlertTriangleIcon,
  LockIcon,
  RefreshCwIcon,
  CopyIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface EmptyStateProps {
  /** The specific section icon (per U6/U9: never a warning triangle) */
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

/**
 * EmptyState per U9:
 * Soft circle with the section's own icon, one-line title, one-line help, ONE primary action, one secondary link.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  className,
}: EmptyStateProps): React.ReactElement {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center p-8 sm:p-12 text-center",
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-tint text-muted-foreground mb-3 shrink-0">
        <Icon className="size-6" />
      </div>
      <h3 className="text-section font-semibold text-foreground tracking-tight mb-1">
        {title}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-5 leading-normal">
        {description}
      </p>
      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  description?: string;
  details?: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * ErrorState per U9:
 * What happened, what to do, Retry button, and Copy details button.
 */
export function ErrorState({
  title = "Something went wrong",
  description = "An error occurred while loading this data. Please try again.",
  details,
  onRetry,
  className,
}: ErrorStateProps): React.ReactElement {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    if (!details) return;
    navigator.clipboard.writeText(details);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      data-slot="error-state"
      className={cn(
        "flex flex-col items-center justify-center p-8 sm:p-12 text-center",
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-fill-critical-soft text-destructive mb-3 shrink-0">
        <AlertTriangleIcon className="size-6" />
      </div>
      <h3 className="text-section font-semibold text-foreground tracking-tight mb-1">
        {title}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-5 leading-normal">
        {description}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCwIcon className="size-4" />
            <span>Try again</span>
          </Button>
        )}
        {details && (
          <Button variant="tertiary" onClick={handleCopy}>
            {copied ? (
              <>
                <CheckIcon className="size-4 text-success" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <CopyIcon className="size-4" />
                <span>Copy details</span>
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

export interface ForbiddenStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * ForbiddenState per U9:
 * Designed permission restriction notice.
 */
export function ForbiddenState({
  title = "Access restricted",
  description = "You do not have permission to view this page. Contact your business owner or administrator for access.",
  action,
  className,
}: ForbiddenStateProps): React.ReactElement {
  return (
    <div
      data-slot="forbidden-state"
      className={cn(
        "flex flex-col items-center justify-center p-8 sm:p-12 text-center",
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning mb-3 shrink-0">
        <LockIcon className="size-6" />
      </div>
      <h3 className="text-section font-semibold text-foreground tracking-tight mb-1">
        {title}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-5 leading-normal">
        {description}
      </p>
      {action && (
        <div className="flex items-center justify-center">{action}</div>
      )}
    </div>
  );
}
