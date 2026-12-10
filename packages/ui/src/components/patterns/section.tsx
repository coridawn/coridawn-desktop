"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";

import { Surface, type SurfacePadding } from "./surface";

export interface SectionHeadingProps {
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeading({
  id,
  title,
  description,
  action,
  className,
}: SectionHeadingProps): React.ReactElement {
  return (
    <div className={cn("flex flex-col gap-1 sm:max-w-xs", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="text-section text-foreground">
          {title}
        </h2>
        {action && <div>{action}</div>}
      </div>
      {description && (
        <p className="text-meta text-muted-foreground">{description}</p>
      )}
    </div>
  );
}

export interface SectionProps {
  id?: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Whether to show a hairline divider above the section in split layout */
  divider?: boolean;
  /** Wrap content in a single <Surface> while keeping heading & actions on the canvas */
  surface?: boolean;
  surfacePadding?: SurfacePadding;
  /** Layout variant: `"split"` (settings) or `"canvas"` (Polaris detail section) */
  layout?: "split" | "canvas";
  className?: string;
}

/**
 * Section pattern:
 * - `"split"` (default): Left heading/description column on desktop, content on the right.
 * - `"canvas"` or `surface`: Title + action sit cleanly on the page canvas above a single `<Surface>`.
 */
export function Section({
  id,
  title,
  description,
  action,
  children,
  divider = true,
  surface = false,
  surfacePadding = "md",
  layout = surface ? "canvas" : "split",
  className,
}: SectionProps): React.ReactElement {
  if (layout === "canvas" || surface) {
    return (
      <section
        aria-labelledby={id}
        data-slot="section"
        data-section-layout="canvas"
        className={cn("flex flex-col gap-2.5", className)}
      >
        {(title || description || action) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              {title ? (
                <h2
                  id={id}
                  className="text-sm font-semibold tracking-tight text-foreground"
                >
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p className="text-xs text-muted-foreground">{description}</p>
              ) : null}
            </div>
            {action ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {action}
              </div>
            ) : null}
          </div>
        )}
        {surface ? (
          <Surface padding={surfacePadding}>{children}</Surface>
        ) : (
          <div className="min-w-0">{children}</div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-labelledby={id}
      data-slot="section"
      className={cn(
        "flex flex-col gap-6 py-6 lg:flex-row lg:items-start lg:gap-12",
        divider && "border-t border-border first:border-t-0 first:pt-0",
        className,
      )}
    >
      {(title || description) && (
        <SectionHeading
          id={id}
          title={title ?? ""}
          description={description}
          action={action}
        />
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}
