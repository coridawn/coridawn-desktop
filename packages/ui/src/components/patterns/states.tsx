"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Illustration,
  type IllustrationName,
  type IllustrationSize,
} from "@coridawn/ui/components/ui/illustration";
import {
  AlertTriangleIcon,
  LockIcon,
  RefreshCwIcon,
  CopyIcon,
  CheckIcon,
} from "@coridawn/ui/components/ui/icons";

export interface EmptyStateProps {
  /** The specific section icon (per U6/U9: never a warning triangle). Used directly or as fallback when illustration is missing. */
  icon?: React.ComponentType<{ className?: string }>;
  /** Optional spot illustration key from design/illustrations.manifest.json. */
  illustration?: IllustrationName;
  /** Size of the spot illustration. Defaults to "md". */
  illustrationSize?: IllustrationSize;
  title: string;
  description: string;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

/**
 * EmptyState per U9:
 * Spot illustration (falling back to the section's soft icon circle if ungenerated), one-line title, one-line help, ONE primary action, one secondary link.
 */
export function EmptyState({
  icon: Icon,
  illustration,
  illustrationSize = "md",
  title,
  description,
  primaryAction,
  secondaryAction,
  className,
}: EmptyStateProps): React.ReactElement {
  const iconFallback = Icon ? (
    <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-secondary text-muted-foreground mb-3 shrink-0">
      <Icon className="size-6" />
    </div>
  ) : null;

  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex w-full min-w-0 flex-col items-center justify-center p-6 sm:p-8 text-center",
        className,
      )}
    >
      {illustration ? (
        <Illustration
          name={illustration}
          size={illustrationSize}
          className="mb-3"
          fallback={iconFallback}
        />
      ) : (
        iconFallback
      )}
      <h3 className="w-full min-w-0 break-words text-section font-semibold text-foreground tracking-tight mb-1">
        {title}
      </h3>
      <p className="w-full min-w-0 break-words text-sm text-muted-foreground max-w-sm mb-5 leading-normal">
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
      <Illustration
        name="system-error"
        size="md"
        className="mb-3"
        fallback={
          <div className="flex size-12 items-center justify-center rounded-full bg-fill-critical-soft text-destructive mb-3 shrink-0">
            <AlertTriangleIcon className="size-6" />
          </div>
        }
      />
      <h3 className="text-section font-semibold text-foreground tracking-tight mb-1">
        {title}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-5 leading-normal">
        {description}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCwIcon />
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
                <CopyIcon />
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
      <Illustration
        name="system-forbidden"
        size="md"
        className="mb-3"
        fallback={
          <div className="flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning mb-3 shrink-0">
            <LockIcon className="size-6" />
          </div>
        }
      />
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
