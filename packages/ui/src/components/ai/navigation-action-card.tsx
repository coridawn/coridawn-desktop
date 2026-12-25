"use client";

import * as React from "react";
import { Card } from "@coridawn/ui/components/ui/card";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";

export interface NavigationActionCardProps {
  title: string;
  description?: string;
  actionLabel: string;
  href: string;
  moduleLabel?: string;
  onNavigate?: (href: string) => void;
  className?: string;
}

export function NavigationActionCard({
  title,
  description,
  actionLabel,
  href,
  moduleLabel,
  onNavigate,
  className,
}: NavigationActionCardProps) {
  return (
    <Card
      data-slot="navigation-action-card"
      data-testid="assistant-navigation-card"
      className={cn(
        "rounded-xl border border-border bg-card p-3.5 shadow-none",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-label font-semibold text-foreground">
              {title}
            </span>
            {moduleLabel && (
              <Badge variant="secondary" size="xs">
                {moduleLabel}
              </Badge>
            )}
          </div>
          {description && (
            <p className="text-caption leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          shape="control"
          variant="secondary"
          onClick={() => onNavigate?.(href)}
          className="shrink-0"
        >
          <span>{actionLabel}</span>
          {onNavigate ? (
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          ) : (
            <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>
    </Card>
  );
}
