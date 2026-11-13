"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";

export interface RailCardProps {
  id: string;
  title: string;
  status?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  className?: string;
  headerAction?: React.ReactNode;
}

/**
 * RailCard — Shopify Polaris-inspired collapsible settings card for the studio rail.
 * Features 12px rounded borders, hairline dividers, distinct 56px setting rows,
 * and zero text clipping or overlapping.
 */
export function RailCard({
  id,
  title,
  status,
  icon: Icon,
  isOpen,
  onToggle,
  children,
  className,
  headerAction,
}: RailCardProps) {
  return (
    <div
      id={`rail-card-${id}`}
      data-slot="rail-card"
      data-state={isOpen ? "open" : "collapsed"}
      className={cn(
        "rounded-xl border border-border/70 bg-card text-card-foreground shadow-xs transition-colors",
        className,
      )}
    >
      <div className="flex items-center justify-between p-1 select-none">
        <Button
          type="button"
          variant="ghost"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls={`rail-card-content-${id}`}
          className="group flex h-auto flex-1 items-center justify-between px-3 py-2 text-left font-normal hover:bg-muted/40 rounded-lg"
        >
          <div className="flex items-center gap-2">
            {Icon && (
              <Icon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
            )}
            <span className="text-xs font-semibold tracking-tight text-foreground">
              {title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {status && (
              <span className="text-[11px] text-muted-foreground group-hover:text-foreground/80 transition-colors">
                {status}
              </span>
            )}
            <ChevronDownIcon
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                isOpen && "rotate-180",
              )}
            />
          </div>
        </Button>
        {headerAction && <div className="mr-2">{headerAction}</div>}
      </div>

      <div
        id={`rail-card-content-${id}`}
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          isOpen ? "grid-rows-[1fr] border-t border-border/50" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="px-4 py-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

export interface SettingRowProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  control: React.ReactNode;
  className?: string;
}

/**
 * SettingRow — 56px high setting row with label left, control right,
 * hairline dividers, and zero text collision.
 */
export function SettingRow({
  label,
  description,
  control,
  className,
}: SettingRowProps) {
  return (
    <div
      className={cn(
        "flex min-h-[52px] items-center justify-between gap-3 py-2 border-b border-border/40 last:border-b-0",
        className,
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0 pr-2">
        <span className="text-xs font-medium text-foreground leading-tight truncate">
          {label}
        </span>
        {description && (
          <span className="text-[11px] text-muted-foreground leading-tight truncate">
            {description}
          </span>
        )}
      </div>
      <div className="shrink-0 flex items-center justify-end">{control}</div>
    </div>
  );
}
