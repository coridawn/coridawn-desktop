"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface SectionHeadingProps {
  id?: string;
  title: string;
  description?: string;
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
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Whether to show a hairline divider above the section */
  divider?: boolean;
  className?: string;
}

/**
 * Section pattern per U1:
 * Headings/descriptions sit on the left (>= 1024px) or top, content sits on the right.
 * Separated by hairlines; NO extra container wrapper around the section.
 */
export function Section({
  id,
  title,
  description,
  action,
  children,
  divider = true,
  className,
}: SectionProps): React.ReactElement {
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
