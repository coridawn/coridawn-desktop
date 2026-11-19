"use client";

import type { ComponentProps } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  BookOpenIcon,
  ChevronDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

export type SourcesProps = ComponentProps<typeof Collapsible>;

export const Sources = ({ className, ...props }: SourcesProps) => (
  <Collapsible
    data-slot="ai-sources"
    className={cn("text-xs text-muted-foreground", className)}
    {...props}
  />
);

export type SourcesTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  count: number;
};

export const SourcesTrigger = ({
  className,
  count,
  children,
  ...props
}: SourcesTriggerProps) => (
  <CollapsibleTrigger
    type="button"
    className={cn(
      "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary",
      className,
    )}
    {...props}
  >
    {children ?? (
      <>
        <BookOpenIcon className="size-3.5 text-primary" aria-hidden="true" />
        <span>{count === 1 ? "1 help doc" : `${count} help docs`}</span>
        <ChevronDownIcon
          className="size-3 text-muted-foreground"
          aria-hidden="true"
        />
      </>
    )}
  </CollapsibleTrigger>
);

export type SourcesContentProps = ComponentProps<typeof CollapsibleContent>;

export const SourcesContent = ({
  className,
  ...props
}: SourcesContentProps) => (
  <CollapsibleContent
    className={cn("mt-2 flex flex-wrap gap-1.5", className)}
    {...props}
  />
);

export type SourceProps = ComponentProps<"a">;

export const Source = ({
  href = "/",
  title,
  children,
  className,
  ...props
}: SourceProps) => {
  const isExternal = /^https?:\/\//i.test(href);
  return (
    <a
      href={href}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noopener noreferrer" : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-secondary px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-card",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          <BookOpenIcon className="size-3 text-primary" aria-hidden="true" />
          <span>{title}</span>
        </>
      )}
    </a>
  );
};
