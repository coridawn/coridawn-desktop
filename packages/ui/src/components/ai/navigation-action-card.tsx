"use client";

import * as React from "react";
import { Card } from "@indisoftpro/ui/components/ui/card";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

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
      className={cn("gap-3 p-3.5", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-sm text-foreground truncate">
              {title}
            </span>
            {moduleLabel && (
              <Badge variant="secondary" size="xs">
                {moduleLabel}
              </Badge>
            )}
          </div>
          {description && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>

        <Button
          type="button"
          size="xs"
          variant="primary"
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
